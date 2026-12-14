import { wreqFetch } from "../core/wreq.js";

const BASE = "https://tioanime.com";
const HEADERS = {
  "User-Agent": "Mozilla/5.0 (Windows NT 10.0; Win64; x64) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/149.0.0.0 Safari/537.36",
  Accept: "text/html,application/xhtml+xml,application/xml;q=0.9,*/*;q=0.8",
  Referer: BASE + "/",
};
const cache = new Map();
const TTL = 5 * 60 * 1000;

function getCache(key) {
  const item = cache.get(key);
  return item && Date.now() - item.time < TTL ? item.value : null;
}
function setCache(key, value) {
  cache.set(key, { time: Date.now(), value });
  return value;
}
function decode(value = "") {
  return String(value).replace(/&amp;/g, "&").replace(/&quot;/g, '"')
    .replace(/&#39;|&apos;/g, "'").replace(/&nbsp;/g, " ")
    .replace(/&aacute;/g, "á").replace(/&eacute;/g, "é")
    .replace(/&iacute;/g, "í").replace(/&oacute;/g, "ó")
    .replace(/&uacute;/g, "ú").replace(/&ntilde;/g, "ñ")
    .replace(/<[^>]*>/g, " ").replace(/\s+/g, " ").trim();
}
function absolute(value) {
  if (!value) return null;
  try { return new URL(value, BASE).href; } catch { return null; }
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
async function fetchHtml(url) {
  const response = await wreqFetch(url, {
    session: "tioanime", browser: "chrome_149", os: "windows",
    headers: HEADERS, redirect: "follow",
  });
  if (!response.ok) throw new Error("TioAnime HTTP " + response.status);
  return response.text();
}
function parseCards(source) {
  const result = [];
  const chunks = source.match(/<li\b[\s\S]*?<\/li>/gi) || [];
  for (const chunk of chunks) {
    const id = chunk.match(/href=["']\/anime\/([^"'#?]+)["']/i)?.[1];
    if (!id) continue;
    const title = decode(chunk.match(/<h3[^>]*class=["'][^"']*title[^"']*["'][^>]*>([\s\S]*?)<\/h3>/i)?.[1]
      || chunk.match(/alt=["']([^"']+)["']/i)?.[1] || "");
    const image = imageFrom(chunk);
    if (title) result.push({ id: id.replace(/\/$/, ""), title, poster: absolute(image) });
  }
  const seen = new Set();
  return result.filter(item => !seen.has(item.id) && seen.add(item.id));
}
function readArray(source, name) {
  const marker = new RegExp("(?:var|let|const)\\s+" + name + "\\s*=\\s*").exec(source);
  if (!marker) return null;
  const start = marker.index + marker[0].length;
  if (source[start] !== "[") return null;
  let depth = 0, quote = null, escaped = false;
  for (let i = start; i < source.length; i++) {
    const ch = source[i];
    if (quote) {
      if (escaped) escaped = false;
      else if (ch === "\\") escaped = true;
      else if (ch === quote) quote = null;
      continue;
    }
    if (ch === '"' || ch === "'" || ch === "`") { quote = ch; continue; }
    if (ch === "[") depth++;
    else if (ch === "]" && --depth === 0) {
      try { return JSON.parse(source.slice(start, i + 1)); } catch { return null; }
    }
  }
  return null;
}

export async function searchTioAnime(query) {
  const q = String(query || "").trim();
  if (q.length < 2) return [];
  const key = "search:" + q.toLowerCase();
  const cached = getCache(key);
  if (cached) return cached;
  const source = await fetchHtml(BASE + "/directorio?q=" + encodeURIComponent(q).replace(/%20/g, "+"));
  return setCache(key, parseCards(source).slice(0, 20));
}

export async function latestTioAnime() {
  const cached = getCache("latest");
  if (cached) return cached;
  const source = await fetchHtml(BASE + "/");
  const result = [];
  const chunks = source.match(/<li\b[\s\S]*?<\/li>/gi) || [];
  for (const chunk of chunks) {
    const href = chunk.match(/href=["']\/ver\/([^"'#?]+)["']/i)?.[1];
    if (!href) continue;
    const episode = Number(href.match(/-(\d+)$/)?.[1]);
    const id = href.replace(/-\d+$/, "");
    const title = decode(chunk.match(/<h3[^>]*>([\s\S]*?)<\/h3>/i)?.[1] || "");
    const image = imageFrom(chunk);
    if (id && episode) result.push({ id, title, episode, preview: absolute(image) });
  }
  return setCache("latest", result.slice(0, 30));
}

export async function getTioAnimeInfo(id) {
  const slug = String(id || "").replace(/^\/+|\/+$/g, "");
  if (!/^[\w-]+$/.test(slug)) throw new Error("Identificador TioAnime no válido");
  const key = "info:" + slug;
  const cached = getCache(key);
  if (cached) return cached;
  const source = await fetchHtml(BASE + "/anime/" + encodeURIComponent(slug));
  const title = decode(source.match(/<h1[^>]*class=["'][^"']*title[^"']*["'][^>]*>([\s\S]*?)<\/h1>/i)?.[1] || "");
  const synopsis = decode(source.match(/<p[^>]*class=["'][^"']*sinopsis[^"']*["'][^>]*>([\s\S]*?)<\/p>/i)?.[1] || "");
  const poster = absolute(source.match(/<aside[^>]*>[\s\S]*?<img[^>]+src=["']([^"']+)["']/i)?.[1]);
  const banner = absolute(source.match(/<figure[^>]*>[\s\S]*?<img[^>]+src=["']([^"']+)["']/i)?.[1]);
  const info = readArray(source, "anime_info") || [];
  const episodes = readArray(source, "episodes") || [];
  const dates = readArray(source, "episodes_details") || [];
  const genres = [...source.matchAll(/<p[^>]*class=["'][^"']*genres[^"']*["'][^>]*>[\s\S]*?<a[^>]*>([\s\S]*?)<\/a>/gi)].map(match => decode(match[1]));
  return setCache(key, {
    id: slug, title, synopsis, poster, banner, genres,
    malId: info[2] || null,
    episodes: episodes.map((number, index) => ({ id: slug, episode: Number(number), date: dates[index] || null })),
  });
}

export async function getTioAnimeServers(id, episode) {
  const slug = String(id || "").replace(/^\/+|\/+$/g, "");
  const ep = Number(episode);
  if (!/^[\w-]+$/.test(slug) || !Number.isInteger(ep) || ep < 1) throw new Error("Anime o episodio no válido");
  const key = "servers:" + slug + ":" + ep;
  const cached = getCache(key);
  if (cached) return cached;
  const source = await fetchHtml(BASE + "/ver/" + encodeURIComponent(slug) + "-" + ep);
  const rows = readArray(source, "videos") || [];
  const servers = rows.map(row => ({
    server: decode(row?.[0] || "TioAnime"),
    url: typeof row?.[1] === "string" ? row[1] : null,
  })).filter(item => item.url && /^https:\/\//i.test(item.url));
  return setCache(key, { id: slug, episode: ep, servers });
}
