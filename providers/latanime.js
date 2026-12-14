import { wreqFetch } from "../core/wreq.js";

const BASE = "https://latanime.org";
const HEADERS = {
  "User-Agent": "Mozilla/5.0 (Windows NT 10.0; Win64; x64) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/149.0.0.0 Safari/537.36",
  "Accept": "text/html,application/xhtml+xml,application/xml;q=0.9,*/*;q=0.8",
  "Accept-Language": "es-ES,es;q=0.9,en;q=0.8",
  "Referer": BASE + "/",
};

const cache = new Map();
const TTL = 4 * 60 * 1000;

function cached(key) {
  const value = cache.get(key);
  return value && Date.now() - value.time < TTL ? value.value : null;
}
function save(key, value) {
  cache.set(key, { time: Date.now(), value });
  return value;
}
function clean(value = "") {
  return String(value)
    .replace(/<script\b[\s\S]*?<\/script>/gi, " ")
    .replace(/<style\b[\s\S]*?<\/style>/gi, " ")
    .replace(/<[^>]*>/g, " ")
    .replace(/&amp;/g, "&").replace(/&quot;/g, '"')
    .replace(/&#39;|&apos;/g, "'").replace(/&nbsp;/g, " ")
    .replace(/&#(\d+);/g, (_, n) => String.fromCharCode(Number(n)))
    .replace(/&aacute;/g, "á").replace(/&eacute;/g, "é")
    .replace(/&iacute;/g, "í").replace(/&oacute;/g, "ó")
    .replace(/&uacute;/g, "ú").replace(/&ntilde;/g, "ñ")
    .replace(/\s+/g, " ").trim();
}
function absolute(value) {
  try { return value ? new URL(value, BASE).href : null; } catch { return null; }
}
function imageFrom(markup = "") {
  const attrs = [];
  const re = /\b([a-z-]+)\s*=\s*(["'])(.*?)\2/gi;
  let match;
  while ((match = re.exec(markup))) attrs.push([match[1].toLowerCase(), match[3].trim()]);
  const preferred = ["data-src", "data-lazy-src", "data-original", "data-image", "data-lazy", "data-poster", "data-thumb", "data-srcset", "srcset", "src"];
  function valid(raw, isSet = false) {
    if (!raw) return null;
    const candidates = isSet ? raw.split(",").map(x => x.trim().split(/\s+/)[0]) : [raw.trim()];
    for (let value of candidates) {
      value = value.replace(/^['"]|['"]$/g, "").replace(/&amp;/g, "&").replace(/\\\//g, "/");
      if (!value || /^(data:|blob:|javascript:|about:)/i.test(value) || /^(#|\s*$)/.test(value)) continue;
      if (value.startsWith("http://") || value.startsWith("https://") || value.startsWith("//") || value.startsWith("/")) return value;
    }
    return null;
  }
  for (const name of preferred) {
    for (const [attr, value] of attrs) {
      if (attr !== name) continue;
      const found = valid(value, name.includes("srcset"));
      if (found) return found;
    }
  }
  const css = markup.match(/background-image\s*:\s*url\(([^)]+)\)/i)?.[1]?.replace(/["']/g, "");
  return valid(css) || null;
}
function safeSlug(value) {
  const slug = String(value || "").replace(/^\/+|\/+$/g, "");
  if (!/^[\w-]+$/.test(slug)) throw new Error("Identificador Latanime no válido");
  return slug;
}
async function fetchHtml(url) {
  const parsed = new URL(url);
  if (parsed.hostname !== "latanime.org" && !parsed.hostname.endsWith(".latanime.org")) {
    throw new Error("Dominio de fuente no permitido");
  }
  const response = await wreqFetch(url, {
    session: "latanime", browser: "chrome_149", os: "windows",
    headers: HEADERS, redirect: "follow",
  });
  if (!response.ok) throw new Error("Latanime HTTP " + response.status);
  return response.text();
}
function parseCards(html) {
  const out = [], seen = new Set();
  const anchors = [...html.matchAll(/<a\b([^>]*href=["']([^"'#?]*\/anime\/[^"'#?]+)["'][^>]*)>([\s\S]*?)<\/a>/gi)];
  for (const match of anchors) {
    const attrs = match[1] || "", href = match[2] || "", inner = match[3] || "";
    const id = (absolute(href) || "").match(/\/anime\/([\w-]+)/i)?.[1];
    if (!id || seen.has(id)) continue;
    const titleRaw = inner.match(/<h[1-6][^>]*>([\s\S]*?)<\/h[1-6]>/i)?.[1]
      || attrs.match(/(?:title|aria-label)=["']([^"']+)["']/i)?.[1]
      || inner.match(/alt=["']([^"']+)["']/i)?.[1]
      || inner.replace(/<img[^>]*>/gi, " ");
    const title = clean(titleRaw);
    if (!title) continue;
    const image = imageFrom(inner) || imageFrom(attrs);
    seen.add(id);
    out.push({ id, title, poster: absolute(image), source: "Latanime", audio: "dub" });
  }
  return out;
}

export async function latestLatanime(page = 1) {
  const p = Math.max(1, Number(page) || 1);
  const key = "latest:" + p;
  const old = cached(key);
  if (old) return old;
  const html = await fetchHtml(BASE + "/animes?categoria=latino&fecha=false&genero=false&letra=false&page=" + p); return save(key, parseCards(html));
}

export async function searchLatanime(query, page = 1) {
  const q = String(query || "").trim();
  if (q.length < 2) return [];
  const p = Math.max(1, Number(page) || 1);
  const key = "search:" + q.toLowerCase() + ":" + p;
  const old = cached(key);
  if (old) return old;
  let html = await fetchHtml(BASE + "/buscar?q=" + encodeURIComponent(q) + "&p=" + p); let rows = parseCards(html); if (!rows.length) { html = await fetchHtml(BASE + "/animes?categoria=latino&buscar=" + encodeURIComponent(q) + "&page=" + p); rows = parseCards(html); } return save(key, rows);
}

export async function getLatanimeInfo(id) {
  const slug = safeSlug(id);
  const key = "info:" + slug;
  const old = cached(key);
  if (old) return old;
  const html = await fetchHtml(BASE + "/anime/" + encodeURIComponent(slug));
  const title = clean(html.match(/<h1[^>]*>([\s\S]*?)<\/h1>/i)?.[1]
    || html.match(/property=["']og:title["'][^>]*content=["']([^"']+)/i)?.[1] || slug);
  const poster = absolute(html.match(/property=["']og:image["'][^>]*content=["']([^"']+)/i)?.[1]
    || html.match(/<img[^>]+(?:data-src|src)=["']([^"']+)["']/i)?.[1]);
  const synopsis = clean(html.match(/<p[^>]*class=["'][^"']*(?:my-2|sinopsis|description)[^"']*["'][^>]*>([\s\S]*?)<\/p>/i)?.[1] || "");
  const episodes = [], seen = new Set();
  const re = /<a\b[^>]*href=["']([^"']*\/ver\/[^"'#?]+)["'][^>]*>([\s\S]*?)<\/a>/gi;
  let m;
  while ((m = re.exec(html))) {
    const url = absolute(m[1]);
    const epId = url?.match(/\/ver\/([\w-]+)/i)?.[1];
    if (!epId || seen.has(epId)) continue;
    seen.add(epId);
    const label = clean(m[2]) || "Episodio " + (episodes.length + 1);
    const n = Number(label.match(/(\d+(?:\.\d+)?)/)?.[1]) || episodes.length + 1;
    episodes.push({ id: epId, episode: n, title: label, source: "Latanime", audio: "dub" });
  }
  episodes.reverse();
  return save(key, { id: slug, title, poster, synopsis, episodes, source: "Latanime", audio: "dub" });
}

export async function getLatanimeServers(id) {
  const slug = safeSlug(id);
  const key = "servers:" + slug;
  const old = cached(key);
  if (old) return old;
  const html = await fetchHtml(BASE + "/ver/" + encodeURIComponent(slug));
  const servers = [], seen = new Set();
  const re = /<a\b[^>]*\bdata-(?:player|video)=["']([^"']+)["'][^>]*>([\s\S]*?)<\/a>/gi;
  let m;
  while ((m = re.exec(html))) {
    const encoded = m[1].trim();
    let url = "";
    try {
      const decoded = Buffer.from(encoded, "base64").toString("utf8").trim();
      url = /^https?:\/\//i.test(decoded) ? decoded : absolute(decoded);
    } catch {}
    if (!url) url = absolute(encoded);
    if (!url || !/^https?:\/\//i.test(url) || seen.has(url)) continue;
    seen.add(url);
    servers.push({ name: "server" + (servers.length + 1), url, source: "Latanime", audio: "dub" });
  }
  if (!servers.length) {
    const iframe = html.match(/<iframe[^>]+src=["']([^"']+)["']/i)?.[1];
    const url = absolute(iframe);
    if (url && /^https?:\/\//i.test(url)) servers.push({ name: "server1", url, source: "Latanime", audio: "dub" });
  }
  return save(key, { id: slug, servers, source: "Latanime", audio: "dub" });
}
