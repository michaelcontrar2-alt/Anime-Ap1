import "dotenv/config";
import http from "node:http";
import { readFileSync } from "node:fs";
import { gunzipSync } from "node:zlib";
import { fileURLToPath } from "node:url";
import { dirname, join } from "node:path";
import worker from "./index.js";

const PORT = Number(process.env.PORT) || 4000;
const BASE = process.env.BASE_PATH ?? "";
const API_VERSION = "2.3";
const __dir = dirname(fileURLToPath(import.meta.url));
const STATIC = {
  "/": { file: "docs/landing.html", mime: "text/html" },
  "/jiruplay": { file: "docs/jiruplay.html", mime: "text/html" },
  "/jiruplay/": { file: "docs/jiruplay.html", mime: "text/html" },
  "/docs": { file: "docs/index.html", mime: "text/html" },
  "/style.css": { file: "docs/style.css", mime: "text/css" },
  "/logo.svg": { file: "docs/logo.svg", mime: "image/svg+xml" },
};
function serveStatic(res, entry) {
  try {
    let body;
    if (entry.animeNova) {
      const encoded = [0,1,2,3,4,5,6].map(i => readFileSync(join(__dir, `docs/animenova/part${i}.txt`), "utf8")).join("");
      body = gunzipSync(Buffer.from(encoded, "base64")).toString("utf8").replaceAll("Lumivo", "AnimeNova");
    } else {
      body = readFileSync(join(__dir, entry.file), "utf8").replaceAll("{{API_VERSION}}", API_VERSION);
    }
    res.writeHead(200, { "Content-Type": entry.mime + "; charset=utf-8", "Cache-Control": "no-cache" });
    res.end(body);
  } catch (err) {
    console.error("Static file error:", err);
    res.writeHead(404);
    res.end("Not found");
  }
}
async function nodeToRequest(req) {
  const host = req.headers["host"] ?? `localhost:${PORT}`;
  const stripped = BASE && req.url.startsWith(BASE) ? req.url.slice(BASE.length) || "/" : req.url;
  const url = `http://${host}${stripped}`;
  const chunks = [];
  for await (const chunk of req) chunks.push(chunk);
  const body = chunks.length ? Buffer.concat(chunks) : null;
  return new Request(url, { method:req.method, headers:req.headers, body:body?.length ? body : undefined, duplex:"half" });
}
const server = http.createServer(async (req,res) => {
  console.log(`→ ${req.method} ${req.url}`);
  const pathname = req.url.split("?")[0];
  if (req.method === "GET" && pathname === "/") return serveStatic(res,{file:"",mime:"text/html",animeNova:true});
  const staticEntry = STATIC[pathname];
  if (req.method === "GET" && staticEntry) return serveStatic(res,staticEntry);
  try {
    const request = await nodeToRequest(req);
    const response = await worker.fetch(request,{API_VERSION});
    res.statusCode = response.status;
    for (const [k,v] of response.headers) res.setHeader(k,v);
    res.end(Buffer.from(await response.arrayBuffer()));
  } catch(err) {
    console.error("Unhandled error:",err);
    res.statusCode=500;res.setHeader("Content-Type","application/json");
    res.end(JSON.stringify({error:err.message}));
  }
});
server.listen(PORT,()=>console.log(`AnimeNova API → http://localhost:${PORT}`));
