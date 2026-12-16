import http from "node:http";
import next from "next";
import httpProxy from "http-proxy";

const port = Number(process.env.PORT || 3000);
const hostname = "0.0.0.0";
const dev = process.argv.includes("--dev");
const backendTarget = process.env.BACKEND_URL || "http://127.0.0.1:8000";

const app = next({ dev, hostname, port });
const handle = app.getRequestHandler();

const proxy = httpProxy.createProxyServer({
  target: backendTarget,
  ws: true,
  changeOrigin: true,
});

proxy.on("error", (err, _req, res) => {
  console.error("Proxy error:", err.message);
  if (res && typeof res.writeHead === "function" && !res.headersSent) {
    res.writeHead(502, { "Content-Type": "application/json" });
    res.end(JSON.stringify({ detail: "Backend временно недоступен" }));
  }
});

await app.prepare();

const server = http.createServer((req, res) => {
  const url = req.url || "/";
  if (url.startsWith("/api/") || url.startsWith("/uploads/")) {
    proxy.web(req, res);
    return;
  }
  handle(req, res);
});

server.on("upgrade", (req, socket, head) => {
  const url = req.url || "/";
  if (url.startsWith("/ws/")) {
    proxy.ws(req, socket, head);
    return;
  }
  socket.destroy();
});

server.listen(port, hostname, () => {
  console.log(`> AI Karaoke unified server ready on http://${hostname}:${port}`);
});
