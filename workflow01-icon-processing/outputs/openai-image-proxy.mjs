import http from "node:http";
import { createRequire } from "node:module";

const require = createRequire(import.meta.url);
const potrace = require("potrace");

const port = Number(process.env.PORT || 8789);
const upstream = "https://dashscope.aliyuncs.com/api/v1/services/aigc/multimodal-generation/generation";
let runtimeDashScopeApiKey = "";

function setCors(res) {
  res.setHeader("Access-Control-Allow-Origin", "*");
  res.setHeader("Access-Control-Allow-Methods", "POST, OPTIONS");
  res.setHeader("Access-Control-Allow-Headers", "authorization, content-type");
}

function readBody(req) {
  return new Promise((resolve, reject) => {
    const chunks = [];
    req.on("data", (chunk) => chunks.push(chunk));
    req.on("end", () => resolve(Buffer.concat(chunks)));
    req.on("error", reject);
  });
}

function parseJsonBody(buffer) {
  if (!buffer.length) return {};
  return JSON.parse(buffer.toString("utf8"));
}

function tracePngToSvg(buffer, options = {}) {
  const params = {
    threshold: Number.isFinite(Number(options.threshold)) ? Number(options.threshold) : 180,
    turdSize: Number.isFinite(Number(options.turdSize)) ? Number(options.turdSize) : 2,
    optTolerance: Number.isFinite(Number(options.optTolerance)) ? Number(options.optTolerance) : 0.2,
    blackOnWhite: true,
    color: typeof options.color === "string" && /^#[0-9a-f]{6}$/i.test(options.color) ? options.color : "#111827",
    background: "transparent"
  };

  return new Promise((resolve, reject) => {
    potrace.trace(buffer, params, (error, svg) => {
      if (error) reject(error);
      else resolve(normalizeSvg(svg));
    });
  });
}

function normalizeSvg(svg) {
  return String(svg || "")
    .replace("<svg ", '<svg preserveAspectRatio="xMidYMid meet" ')
    .replace(/<path /g, '<path vector-effect="non-scaling-stroke" ');
}

async function handleVectorize(req, res) {
  try {
    const body = parseJsonBody(await readBody(req));
    const rawBase64 = String(body.imageBase64 || body.dataUrl || "").replace(/^data:image\/\w+;base64,/, "");
    if (!rawBase64) {
      res.writeHead(400, { "content-type": "application/json" });
      res.end(JSON.stringify({ error: { message: "Missing imageBase64" } }));
      return;
    }

    const imageBuffer = Buffer.from(rawBase64, "base64");
    if (!imageBuffer.length) {
      res.writeHead(400, { "content-type": "application/json" });
      res.end(JSON.stringify({ error: { message: "Empty imageBase64" } }));
      return;
    }

    const svg = await tracePngToSvg(imageBuffer, body);
    res.writeHead(200, { "content-type": "application/json" });
    res.end(JSON.stringify({
      svg,
      mime_type: "image/svg+xml",
      filename: String(body.filename || "icon.svg").replace(/\.[^.]+$/, ".svg")
    }));
  } catch (error) {
    res.writeHead(500, { "content-type": "application/json" });
    res.end(JSON.stringify({ error: { message: error.message || String(error) } }));
  }
}

async function handleConfigureKey(req, res) {
  try {
    const body = parseJsonBody(await readBody(req));
    const apiKey = String(body.apiKey || "").trim();
    if (!/^sk-[A-Za-z0-9_-]{20,}$/.test(apiKey)) {
      res.writeHead(400, { "content-type": "application/json" });
      res.end(JSON.stringify({ error: { message: "Invalid DashScope API Key format" } }));
      return;
    }

    runtimeDashScopeApiKey = apiKey;
    res.writeHead(200, { "content-type": "application/json" });
    res.end(JSON.stringify({ ok: true, configured: true }));
  } catch (error) {
    res.writeHead(500, { "content-type": "application/json" });
    res.end(JSON.stringify({ error: { message: error.message || String(error) } }));
  }
}

function extractQwenImageUrl(payload) {
  const content = payload?.output?.choices?.[0]?.message?.content;
  if (Array.isArray(content)) {
    const imageItem = content.find((item) => item?.image || item?.url);
    if (imageItem) return imageItem.image || imageItem.url;
  }

  const result = payload?.output?.results?.[0];
  return result?.url || result?.image || "";
}

async function addBase64Image(payload) {
  const imageUrl = extractQwenImageUrl(payload);
  if (!imageUrl) return payload;

  const response = await fetch(imageUrl);
  if (!response.ok) return payload;

  const mimeType = response.headers.get("content-type") || "image/png";
  const bytes = Buffer.from(await response.arrayBuffer());
  payload.data = [
    {
      b64_json: bytes.toString("base64"),
      mime_type: mimeType,
      url: imageUrl
    }
  ];
  return payload;
}

const server = http.createServer(async (req, res) => {
  setCors(res);
  const url = new URL(req.url || "/", `http://${req.headers.host || "127.0.0.1"}`);

  if (req.method === "OPTIONS") {
    res.writeHead(204);
    res.end();
    return;
  }

  if (req.method === "GET" && url.pathname === "/health") {
    res.writeHead(200, { "content-type": "application/json" });
    res.end(JSON.stringify({
      ok: true,
      services: ["qwen-image-edit", "vectorize-png"],
      hasConfiguredApiKey: Boolean(process.env.DASHSCOPE_API_KEY || process.env.QWEN_API_KEY || runtimeDashScopeApiKey)
    }));
    return;
  }

  if (req.method !== "POST") {
    res.writeHead(405, { "content-type": "application/json" });
    res.end(JSON.stringify({ error: { message: "Only POST is supported" } }));
    return;
  }

  if (url.pathname === "/vectorize-png") {
    await handleVectorize(req, res);
    return;
  }

  if (url.pathname === "/configure-key") {
    await handleConfigureKey(req, res);
    return;
  }

  const apiKey = process.env.DASHSCOPE_API_KEY || process.env.QWEN_API_KEY || runtimeDashScopeApiKey || String(req.headers.authorization || "").replace(/^Bearer\s+/i, "");
  if (!apiKey) {
    res.writeHead(401, { "content-type": "application/json" });
    res.end(JSON.stringify({ error: { message: "Missing DASHSCOPE_API_KEY or Authorization header" } }));
    return;
  }

  try {
    const body = await readBody(req);
    const response = await fetch(upstream, {
      method: "POST",
      headers: {
        authorization: `Bearer ${apiKey}`,
        "content-type": req.headers["content-type"] || "application/json"
      },
      body
    });

    const payload = await response.json().catch(() => null);
    const finalPayload = response.ok && payload ? await addBase64Image(payload) : payload;
    res.writeHead(response.status, {
      "content-type": "application/json",
      "x-request-id": response.headers.get("x-request-id") || response.headers.get("x-acs-request-id") || ""
    });
    res.end(JSON.stringify(finalPayload || { error: { message: `HTTP ${response.status}` } }));
  } catch (error) {
    res.writeHead(500, { "content-type": "application/json" });
    res.end(JSON.stringify({ error: { message: error.message || String(error) } }));
  }
});

server.listen(port, "127.0.0.1", () => {
  console.log(`Qwen image proxy listening at http://localhost:${port}/qwen-image-edit`);
  console.log(`Potrace vectorizer listening at http://localhost:${port}/vectorize-png`);
  console.log(`Runtime API key configurator listening at http://localhost:${port}/configure-key`);
});
