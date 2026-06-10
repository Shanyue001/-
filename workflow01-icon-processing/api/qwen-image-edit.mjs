export const config = {
  api: {
    bodyParser: {
      sizeLimit: "24mb"
    }
  }
};

const upstream = "https://dashscope.aliyuncs.com/api/v1/services/aigc/multimodal-generation/generation";

function setCors(res) {
  res.setHeader("Access-Control-Allow-Origin", "*");
  res.setHeader("Access-Control-Allow-Methods", "POST, OPTIONS");
  res.setHeader("Access-Control-Allow-Headers", "authorization, content-type");
}

function sendJson(res, status, payload, headers = {}) {
  setCors(res);
  Object.entries(headers).forEach(([key, value]) => {
    if (value) res.setHeader(key, value);
  });
  res.statusCode = status;
  res.setHeader("content-type", "application/json");
  res.end(JSON.stringify(payload));
}

function extractApiKey(req) {
  return String(req.headers.authorization || "").replace(/^Bearer\s+/i, "").trim();
}

function getBody(req) {
  if (req.body) return typeof req.body === "string" ? req.body : JSON.stringify(req.body);

  return new Promise((resolve, reject) => {
    const chunks = [];
    req.on("data", (chunk) => chunks.push(chunk));
    req.on("end", () => resolve(Buffer.concat(chunks).toString("utf8")));
    req.on("error", reject);
  });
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

  const apiKey = extractApiKey(req);
  if (!/^sk-[A-Za-z0-9_-]{20,}$/.test(apiKey)) {
    sendJson(res, 401, { error: { message: "Missing or invalid DashScope API Key" } });
    return;
  }

  try {
    const body = await getBody(req);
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
    sendJson(
      res,
      response.status,
      finalPayload || { error: { message: `HTTP ${response.status}` } },
      {
        "x-request-id": response.headers.get("x-request-id") || response.headers.get("x-acs-request-id") || ""
      }
    );
  } catch (error) {
    sendJson(res, 500, { error: { message: error.message || String(error) } });
  }
}
