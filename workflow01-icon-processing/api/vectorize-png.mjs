import { createRequire } from "node:module";

export const config = {
  api: {
    bodyParser: {
      sizeLimit: "24mb"
    }
  }
};

const require = createRequire(import.meta.url);
const potrace = require("potrace");

function setCors(res) {
  res.setHeader("Access-Control-Allow-Origin", "*");
  res.setHeader("Access-Control-Allow-Methods", "POST, OPTIONS");
  res.setHeader("Access-Control-Allow-Headers", "authorization, content-type");
}

function sendJson(res, status, payload) {
  setCors(res);
  res.statusCode = status;
  res.setHeader("content-type", "application/json");
  res.end(JSON.stringify(payload));
}

async function readJson(req) {
  if (req.body) return typeof req.body === "string" ? JSON.parse(req.body) : req.body;

  return await new Promise((resolve, reject) => {
    const chunks = [];
    req.on("data", (chunk) => chunks.push(chunk));
    req.on("end", () => {
      try {
        resolve(JSON.parse(Buffer.concat(chunks).toString("utf8")));
      } catch (error) {
        reject(error);
      }
    });
    req.on("error", reject);
  });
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

export default async function handler(req, res) {
  setCors(res);

  if (req.method === "OPTIONS") {
    res.statusCode = 204;
    res.end();
    return;
  }

  if (req.method !== "POST") {
    sendJson(res, 405, { error: { message: "Only POST is supported" } });
    return;
  }

  try {
    const body = await readJson(req);
    const rawBase64 = String(body.imageBase64 || body.dataUrl || "").replace(/^data:image\/\w+;base64,/, "");
    if (!rawBase64) {
      sendJson(res, 400, { error: { message: "Missing imageBase64" } });
      return;
    }

    const imageBuffer = Buffer.from(rawBase64, "base64");
    if (!imageBuffer.length) {
      sendJson(res, 400, { error: { message: "Empty imageBase64" } });
      return;
    }

    const svg = await tracePngToSvg(imageBuffer, body);
    sendJson(res, 200, {
      svg,
      mime_type: "image/svg+xml",
      filename: String(body.filename || "icon.svg").replace(/\.[^.]+$/, ".svg")
    });
  } catch (error) {
    sendJson(res, 500, { error: { message: error.message || String(error) } });
  }
}
