export default function handler(req, res) {
  res.statusCode = 200;
  res.setHeader("content-type", "application/json");
  res.end(JSON.stringify({
    ok: true,
    services: ["qwen-image-edit", "vectorize-png"],
    authMode: "user-provided-dashscope-key"
  }));
}
