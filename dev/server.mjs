// Local preview without the Vercel CLI:  node dev/server.mjs   → http://127.0.0.1:3000
// Serves the static files and runs the functions in /api like Vercel does.
// Instead of Vercel Blob it uses a local folder (dev/.blob), so no Vercel account is needed for testing.
// Admin password: the one from api/_password.js (or ADMIN_PASSWORD if set). Test the classic upload with
// $env:BLOB_READ_WRITE_TOKEN="x"; without it the presigned upload is used (Vercel default).
import { createServer } from "node:http";
import { createReadStream } from "node:fs";
import { readFile, stat } from "node:fs/promises";
import { extname, join, normalize, resolve } from "node:path";
import { fileURLToPath, pathToFileURL } from "node:url";

const ROOT = resolve(fileURLToPath(new URL("..", import.meta.url)));
const PORT = Number(process.env.PORT || 3000);
const BLOB_DIR = process.env.FAKE_BLOB_DIR || join(ROOT, "dev", ".blob");
process.env.FAKE_BLOB_DIR = BLOB_DIR;process.env.FAKE_BLOB_BASE = `http://127.0.0.1:${PORT}/dev/blob/`;
process.env.FAKE_BLOB_MODULE = pathToFileURL(join(ROOT, "dev", "fake-blob.mjs")).href;
const fake = await import(process.env.FAKE_BLOB_MODULE);

const TYPES = { ".html": "text/html; charset=utf-8", ".css": "text/css", ".js": "text/javascript", ".mjs": "text/javascript", ".png": "image/png", ".ico": "image/x-icon", ".woff2": "font/woff2", ".svg": "image/svg+xml", ".json": "application/json" };
const REWRITES = { "/download/latest": "/api/latest", "/download/chatbot/latest": "/api/latest?kind=chatbot", "/download": "/", "/chatbot": "/chatbot.html", "/admin": "/admin.html", "/assets/blob-client.js": "/dev/fake-blob-client.mjs" };

createServer(async (req, res) => {
  const url = new URL(req.url, "http://localhost");
  const target = REWRITES[url.pathname];
  if (target) {
    const t = new URL(target, "http://localhost");
    url.pathname = t.pathname;
    t.searchParams.forEach((v, k) => url.searchParams.set(k, v));
    req.url = url.pathname + url.search; // the handlers read ?kind= from req.url
  }
  const path = url.pathname;
  try {
    // --- functions ---
    if (/^\/api(\/[\w-]+)+$/.test(path) && !path.includes("/_")) {
      const mod = await import(pathToFileURL(join(ROOT, path + ".js")).href);
      return await mod.default(req, res);
    }
    // --- fake Blob: upload target + file delivery ---
    if (path === "/dev/blob-put" && req.method === "PUT") {
      const tok = fake.checkClientToken(req.headers["x-token"]);
      const pathname = url.searchParams.get("pathname");
      if (!tok || tok.pathname !== pathname) return res.writeHead(403).end("invalid token");
      const chunks = [];
      let size = 0;
      for await (const c of req) {
        size += c.length;
        if (size > tok.max) return res.writeHead(413).end("too large");
        chunks.push(c);
      }
      const r = await fake.put(pathname, Buffer.concat(chunks));
      res.writeHead(200, { "Content-Type": "application/json" });
      return res.end(JSON.stringify(r));
    }
    if (path.startsWith("/dev/blob/")) {
      const file = normalize(join(BLOB_DIR, decodeURIComponent(path.slice(10))));
      if (!file.startsWith(BLOB_DIR)) throw new Error("forbidden");
      const s = await stat(file);
      const headers = { "Content-Length": s.size, "Content-Type": extname(file) === ".json" ? "application/json" : "application/octet-stream" };
      if (url.searchParams.has("download")) headers["Content-Disposition"] = `attachment; filename="${file.split(/[\\/]/).pop()}"`;
      res.writeHead(200, headers);
      return createReadStream(file).pipe(res);
    }
    // --- static files ---
    const file = normalize(join(ROOT, path === "/" ? "index.html" : path));
    if (!file.startsWith(ROOT) || file.startsWith(join(ROOT, "api"))) throw new Error("forbidden");
    const body = await readFile(file);
    res.writeHead(200, { "Content-Type": TYPES[extname(file)] || "application/octet-stream" });
    res.end(body);
  } catch (err) {
    if (!res.headersSent) {
      res.writeHead(404, { "Content-Type": "text/plain" });
      res.end("Not found");
    }
  }
}).listen(PORT, "127.0.0.1", () => console.log(`Redline download site: http://127.0.0.1:${PORT}  (test storage: ${BLOB_DIR})`));
