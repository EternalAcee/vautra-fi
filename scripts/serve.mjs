import http from "node:http";
import { readFile } from "node:fs/promises";
import { fileURLToPath } from "node:url";
import { resolve, extname } from "node:path";

const web = fileURLToPath(new URL("../web/", import.meta.url));
const types = {
  ".wasm": "application/wasm",
  ".zkey": "application/octet-stream",
  ".html": "text/html; charset=utf-8",
  ".js": "text/javascript; charset=utf-8",
  ".css": "text/css; charset=utf-8",
  ".png": "image/png",
};
const port = Number(process.env.PORT || 4173);

// Serve the public web directory only. Testnet keys and tools live outside it.
http
  .createServer(async (req, res) => {
    try {
      const path = decodeURIComponent(
        new URL(req.url, "http://localhost").pathname,
      );
      const file = resolve(
        web,
        "." + path + (path.endsWith("/") ? "index.html" : ""),
      );
      if (!file.startsWith(web) || !Object.hasOwn(types, extname(file)))
        throw Error();
      const data = await readFile(file);
      res.writeHead(200, {
        "Content-Type": types[extname(file)],
        "Cross-Origin-Opener-Policy": "same-origin-allow-popups",
        "Cross-Origin-Embedder-Policy": "require-corp",
        "Cache-Control": "no-cache",
        "X-Content-Type-Options": "nosniff",
      });
      res.end(data);
    } catch {
      res.writeHead(404).end("Not found");
    }
  })
  .listen(port, "127.0.0.1", () =>
    console.log("Vautra Fi running at http://127.0.0.1:" + port),
  );
