const http = require("http");
const fs = require("fs");
const path = require("path");

const PORT = process.env.PORT || 5000;
let serverState = null;

function findStaticFile(reqPath) {
  const clean = (reqPath || "/").split("?")[0];

  if (clean === "/app.js") {
    const jsPaths = [
      path.join(__dirname, "app.js"),
      path.join(__dirname, "public", "app.js")
    ];
    for (const p of jsPaths) {
      if (fs.existsSync(p)) return p;
    }
    return null;
  }

  const htmlPaths = [
    path.join(__dirname, "index.html"),
    path.join(__dirname, "public", "index.html")
  ];
  for (const p of htmlPaths) {
    if (fs.existsSync(p)) return p;
  }

  return null;
}

const server = http.createServer((req, res) => {
  const url = req.url || "/";

  if (url === "/api/state" && req.method === "GET") {
    res.writeHead(200, { "Content-Type": "application/json; charset=utf-8" });
    return res.end(JSON.stringify({ ok: true, state: serverState }));
  }

  if (url === "/api/state" && req.method === "POST") {
    let raw = "";
    req.on("data", (chunk) => {
      raw += chunk.toString("utf8");
    });
    req.on("end", () => {
      try {
        const parsed = JSON.parse(raw || "{}");
        if (parsed && parsed.state) {
          serverState = parsed.state;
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

  const filePath = findStaticFile(url);
  if (!filePath) {
    res.writeHead(404, { "Content-Type": "text/plain; charset=utf-8" });
    return res.end("Not found");
  }

  const isJs = path.extname(filePath) === ".js";
  fs.readFile(filePath, "utf8", (err, content) => {
    if (err) {
      res.writeHead(500, { "Content-Type": "text/plain; charset=utf-8" });
      return res.end("Server error");
    }
    res.writeHead(200, {
      "Content-Type": isJs
        ? "application/javascript; charset=utf-8"
        : "text/html; charset=utf-8"
    });
    res.end(content);
  });
});

server.listen(PORT, "0.0.0.0", () => {
  console.log(`Server running on 0.0.0.0:${PORT}`);
});
