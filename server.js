const http = require("http");
const fs = require("fs");
const path = require("path");

const PORT = process.env.PORT || 5000;
let currentServerState = null;

function resolveStaticFile(urlPath) {
  const clean = (urlPath || "/").split("?")[0];

  if (clean === "/app.js") {
    const candidates = [
      path.join(__dirname, "app.js"),
      path.join(__dirname, "public", "app.js")
    ];
    for (const p of candidates) {
      if (fs.existsSync(p)) return p;
    }
    return null;
  }

  const htmlCandidates = [
    path.join(__dirname, "index.html"),
    path.join(__dirname, "public", "index.html")
  ];
  for (const p of htmlCandidates) {
    if (fs.existsSync(p)) return p;
  }

  return null;
}

const server = http.createServer((req, res) => {
  const url = req.url || "/";

  if (url === "/api/state" && req.method === "GET") {
    res.writeHead(200, { "Content-Type": "application/json; charset=utf-8" });
    return res.end(JSON.stringify({ ok: true, state: currentServerState }));
  }

  if (url === "/api/state" && req.method === "POST") {
    let body = "";
    req.on("data", (chunk) => {
      body += chunk.toString("utf8");
    });
    req.on("end", () => {
      try {
        const parsed = JSON.parse(body || "{}");
        if (parsed && parsed.state) {
          currentServerState = parsed.state;
        }
        res.writeHead(200, { "Content-Type": "application/json; charset=utf-8" });
        res.end(JSON.stringify({ ok: true }));
      } catch {
        res.writeHead(400, { "Content-Type": "application/json; charset=utf-8" });
        res.end(JSON.stringify({ ok: false }));
      }
    });
    return;
  }

  const filePath = resolveStaticFile(url);
  if (!filePath) {
    res.writeHead(404, { "Content-Type": "text/plain; charset=utf-8" });
    return res.end("Not found");
  }

  const ext = path.extname(filePath);
  const contentType = ext === ".js"
    ? "application/javascript; charset=utf-8"
    : "text/html; charset=utf-8";

  fs.readFile(filePath, "utf8", (err, content) => {
    if (err) {
      res.writeHead(500, { "Content-Type": "text/plain; charset=utf-8" });
      return res.end("Server error");
    }
    res.writeHead(200, { "Content-Type": contentType });
    res.end(content);
  });
});

server.listen(PORT, "0.0.0.0", () => {
  console.log(`Medad server running on 0.0.0.0:${PORT}`);
});
