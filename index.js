import { wreqFetch } from "./core/wreq.js";
import { getMedia }                from "./core/anilist.js";
import { mapAnimeIds }             from "./core/mapper.js";
import mkissaHandler               from "./providers/mkissa.js";
import reanimeHandler              from "./providers/reanime.js";
import anikotoHandler              from "./providers/anikoto.js";
import animeggHandler              from "./providers/animegg.js";
import animenosubHandler           from "./providers/animenosub.js";
import anizoneHandler              from "./providers/anizone.js";
import aniwavesHandler             from "./providers/aniwaves.js";
import senshiHandler               from "./providers/senshi.js";
import kaaHandler                  from "./providers/kickassanime.js";
import animedunyaHandler           from "./providers/animedunya.js";
import animeonsenHandler           from "./providers/animeonsen.js";
import anipmHandler                from "./providers/anipm.js";
import { searchTioAnime, latestTioAnime, getTioAnimeInfo, getTioAnimeServers } from "./providers/tioanime.js";
import { searchLatanime, latestLatanime, getLatanimeInfo, getLatanimeServers } from "./providers/latanime.js";
import { getEpisodesResponse, getFilteredEpisodesResponse } from "./core/episode-cache.js";
import { resolveProviders }         from "./core/episode-strategy.js";
import { getAsync, setAsync, isFresh, mapTTL, WATCH_TTL, _CACHE_ENABLED } from "./core/smartcache.js";

function json(data, status = 200) {
  return new Response(JSON.stringify(data, null, 2), {
    status,
    headers: {
      "Content-Type": "application/json",
      "Access-Control-Allow-Origin": "*",
      "Cache-Control": "public, max-age=300",
    },
  });
}

function rewriteRequest(request, newPath) {
  const u = new URL(request.url);
  u.pathname = newPath;
  return new Request(u.toString(), { method: request.method, headers: request.headers });
}

const watchInflight = new Map();
const SIGNED_STREAM_WATCH_TTL = 60_000;

async function cachedWatch(cacheKey, handlerFn, ttl = WATCH_TTL) {
  const entry = await getAsync(cacheKey);
  if (entry && isFresh(entry)) return json(entry.data);

  if (watchInflight.has(cacheKey)) {
    await watchInflight.get(cacheKey).catch(() => {});
    const warm = await getAsync(cacheKey);
    if (warm && isFresh(warm)) return json(warm.data);
    return handlerFn();
  }

  const promise = (async () => {
    const response = await handlerFn();
    if (response.status === 200) {
      try {
        const data = await response.clone().json();
        await setAsync(cacheKey, data, ttl);
      } catch {}
    }
    return response;
  })();

  watchInflight.set(cacheKey, promise);
  try   { return await promise; }
  finally { watchInflight.delete(cacheKey); }
}

export default {
  async fetch(request, env) {
    const url  = new URL(request.url);
    const path = url.pathname;

    if (request.method === "OPTIONS") {
      return new Response(null, {
        status: 204,
        headers: {
          "Access-Control-Allow-Origin":  "*",
          "Access-Control-Allow-Methods": "GET, OPTIONS",
          "Access-Control-Allow-Headers": "*",
        },
      });
    }

    if (path === "/anilist/catalog") {
      try {
        const query = `query { Page(page:1,perPage:50) { media(type:ANIME, sort:[TRENDING_DESC,POPULARITY_DESC]) { id idMal title { romaji english native } synonyms coverImage { extraLarge large } bannerImage seasonYear format episodes averageScore genres description(asHtml:false) siteUrl } } }`;
        const upstream = await fetch("https://graphql.anilist.co", {
          method: "POST",
          headers: { "Content-Type": "application/json", "Accept": "application/json", "User-Agent": "AnimeNova/1.0" },
          body: JSON.stringify({ query }),
          signal: AbortSignal.timeout(12000),
        });
        if (!upstream.ok) throw new Error(`AniList HTTP ${upstream.status}`);
        const payload = await upstream.json();
        const media = payload?.data?.Page?.media;
        if (!Array.isArray(media)) throw new Error("AniList returned an invalid catalog");
        return json(media, 200);
      } catch (e) {
        return json({ error: "AniList catalog unavailable", detail: e.message }, 502);
      }
    }

    if (path === "/anilist/search") {\n      const term = (url.searchParams.get("q") || "").trim().slice(0, 100);\n      if (term.length < 2) return json([]);\n      try {\n        const query = \`query ($search: String) { Page(page:1,perPage:6) { media(search:$search,type:ANIME,sort:SEARCH_MATCH) { id title { romaji english native } synonyms coverImage { extraLarge large } bannerImage seasonYear averageScore genres description(asHtml:false) } } }\`;\n        const upstream = await fetch("https://graphql.anilist.co", {\n          method: "POST", headers: { "Content-Type": "application/json", "Accept": "application/json", "User-Agent": "AnimeNova/1.0" },\n          body: JSON.stringify({ query, variables: { search: term } }), signal: AbortSignal.timeout(10000),\n        });\n        if (!upstream.ok) throw new Error(\`AniList HTTP \${upstream.status}\`);\n        const payload = await upstream.json();\n        return json(payload?.data?.Page?.media || []);\n      } catch (e) { return json({ error: "AniList search unavailable", detail: e.message }, 502); }\n    }\n\n    if (path === "/image") {
      try {
        const raw = url.searchParams.get("url") || "";
        const target = new URL(raw);
        const host = target.hostname.toLowerCase();
        const allowed = host === "latanime.org" || host.endsWith(".latanime.org") ||
          host === "tioanime.com" || host.endsWith(".tioanime.com") ||
          host === "anilist.co" || host.endsWith(".anilist.co");
        if (!allowed || !/^https?:$/.test(target.protocol)) return new Response("Forbidden", { status: 403 });
        const upstream = await wreqFetch(target.href, {
          session: "anime-images", browser: "chrome_149", os: "windows",
          headers: { "User-Agent": "Mozilla/5.0 (Windows NT 10.0; Win64; x64) AppleWebKit/537.36 Chrome/149 Safari/537.36", "Referer": target.origin + "/" },
          redirect: "follow",
        });
        if (!upstream.ok) return new Response("Image unavailable", { status: 502 });
        const type = upstream.headers.get("content-type") || "";
        if (!type.toLowerCase().startsWith("image/")) return new Response("Not an image", { status: 415 });
        return new Response(await upstream.arrayBuffer(), {
          status: 200,
          headers: {
            "Content-Type": type,
            "Cache-Control": "public, max-age=86400, stale-while-revalidate=604800",
            "X-Content-Type-Options": "nosniff",
            "Access-Control-Allow-Origin": "*",
          },
        });
      } catch (error) {
        return new Response("Image proxy error: " + error.message, { status: 502 });
      }
    }

    if (path === "/tioanime/latest") {
      try { return json(await latestTioAnime()); }
      catch (e) { return json({ error: e.message }, 502); }
    }
    if (path === "/tioanime/search") {
      const q = url.searchParams.get("q") || "";
      try { return json(await searchTioAnime(q)); }
      catch (e) { return json({ error: e.message }, 502); }
    }
    let m = path.match(/^\/tioanime\/info\/([\w-]+)\/?$/);
    if (m) {
      try { return json(await getTioAnimeInfo(m[1])); }
      catch (e) { return json({ error: e.message }, 502); }
    }
    m = path.match(/^\/tioanime\/servers\/([\w-]+)\/(\d+)\/?$/);
    if (m) {
      try { return json(await getTioAnimeServers(m[1], m[2])); }
      catch (e) { return json({ error: e.message }, 502); }
    }

    if (path === "/latanime/latest") {
      try { return json(await latestLatanime(url.searchParams.get("page") || 1)); }
      catch (e) { return json({ error: e.message }, 502); }
    }
    if (path === "/latanime/search") {
      try { return json(await searchLatanime(url.searchParams.get("q") || "", url.searchParams.get("page") || 1)); }
      catch (e) { return json({ error: e.message }, 502); }
    }
    const latInfoRaw = path.startsWith("/latanime/info/") ? path.slice("/latanime/info/".length) : "";
    const latInfo = latInfoRaw.endsWith("/") ? latInfoRaw.slice(0, -1) : latInfoRaw;
    if (latInfo) {
      try { return json(await getLatanimeInfo(latInfo)); }
      catch (e) { return json({ error: e.message }, 502); }
    }
    const latEpisodeRaw = path.startsWith("/latanime/servers/") ? path.slice("/latanime/servers/".length) : "";
    const latEpisode = latEpisodeRaw.endsWith("/") ? latEpisodeRaw.slice(0, -1) : latEpisodeRaw;
    if (latEpisode) {
      try { return json(await getLatanimeServers(latEpisode)); }
      catch (e) { return json({ error: e.message }, 502); }
    }

    m = path.match(/^\/map\/(\d+)\/?$/);
    if (m) {
      const anilistId = m[1];
      const cacheKey  = `map:${anilistId}`;
      const entry     = await getAsync(cacheKey);
      if (entry && isFresh(entry)) return json(entry.data);

      try {
        const [data, media] = await Promise.all([
          mapAnimeIds(anilistId),
          getMedia(anilistId).catch(() => null),
        ]);
        await setAsync(cacheKey, data, mapTTL(media?.status ?? "RELEASING"));
        return json(data);
      } catch (e) {
        if (entry) return json(entry.data);
        return json({ error: e.message }, 500);
      }
    }

    m = path.match(/^\/episodes\/((?:[\w-]+\/)+)(\d+)\/?$/i);
    if (m) {
      const rawNames  = m[1].replace(/\/$/, "").split("/");
      const anilistId = m[2];
      const includeMap = url.searchParams.get("map") !== "false";
      const { resolved, unknown } = resolveProviders(rawNames);

      if (resolved.size === 0) {
        return json({ error: "No valid providers specified", unknown }, 400);
      }

      try {
        const data = await getFilteredEpisodesResponse(anilistId, resolved, includeMap);
        if (unknown.length) data._unknownProviders = unknown;
        return json(data);
      } catch (e) {
        return json({ error: e.message }, 500);
      }
    }

    m = path.match(/^\/episodes\/(\d+)\/?$/);
    if (m) {
      const anilistId = m[1];
      try {
        return json(await getEpisodesResponse(anilistId, env));
      } catch (e) {
        return json({ error: e.message }, 500);
      }
    }

    m = path.match(/^\/watch\/mkissa\/(\d+)\/(sub|dub)\/mkissa-(\d+)\/?$/);
    if (m) {
      const [, id, audio, ep] = m;
      return cachedWatch(
        `watch:mkissa:${id}:${audio}:${ep}`,
        () => mkissaHandler.fetch(request)
      );
    }

    if (path.match(/^\/captcha\/mkissa\/?$/)) {
      return mkissaHandler.fetch(request);
    }

    m = path.match(/^\/watch\/reanime\/(\d+)\/(sub|dub)\/reanime-(\d+)\/?$/);
    if (m) {
      const [, id, audio, ep] = m;
      return cachedWatch(
        `watch:reanime:${id}:${audio}:${ep}`,
        () => reanimeHandler.fetch(rewriteRequest(request, `/watch/${id}/${audio}/${ep}`))
      );
    }

    m = path.match(/^\/stream\/reanime\/(\d+)\/(sub|dub)\/(\d+)\/?$/);
    if (m) {
      const [, id, audio, ep] = m;
      return reanimeHandler.fetch(rewriteRequest(request, `/stream/${id}/${audio}/${ep}`));
    }

    m = path.match(/^\/watch\/anikoto\/(\d+)\/(sub|dub)\/anikoto-(\d+)\/?$/);
    if (m) {
      const [, id, audio, ep] = m;
      return cachedWatch(
        `watch:anikoto:${id}:${audio}:${ep}`,
        () => anikotoHandler.fetch(request),
        SIGNED_STREAM_WATCH_TTL
      );
    }

    m = path.match(/^\/watch\/animegg\/(\d+)\/(sub|dub)\/animegg-(\d+)\/?$/);
    if (m) {
      const [, id, audio, ep] = m;
      return cachedWatch(
        `watch:animegg:${id}:${audio}:${ep}`,
        () => animeggHandler.fetch(request)
      );
    }

    m = path.match(/^\/watch\/animenosub\/(\d+)\/(sub|dub)\/animenosub-(\d+)\/?$/);
    if (m) {
      const [, id, audio, ep] = m;
      return cachedWatch(
        `watch:animenosub:${id}:${audio}:${ep}`,
        () => animenosubHandler.fetch(request)
      );
    }

    m = path.match(/^\/watch\/anizone\/(\d+)\/(sub|dub)\/anizone-(\d+)\/?$/);
    if (m) {
      const [, id, audio, ep] = m;
      return cachedWatch(
        `watch:anizone:${id}:${audio}:${ep}`,
        () => anizoneHandler.fetch(request)
      );
    }

    m = path.match(/^\/watch\/aniwaves\/(\d+)\/(sub|dub)\/aniwaves-(\d+)\/?$/);
    if (m) {
      const [, id, audio, ep] = m;
      return cachedWatch(
        `watch:aniwaves:${id}:${audio}:${ep}`,
        () => aniwavesHandler.fetch(request)
      );
    }

    m = path.match(/^\/watch\/senshi\/(\d+)\/(sub|dub)\/senshi-(\d+)\/?$/);
    if (m) {
      const [, id, audio, ep] = m;
      return cachedWatch(
        `watch:senshi:${id}:${audio}:${ep}`,
        () => senshiHandler.fetch(request),
        SIGNED_STREAM_WATCH_TTL
      );
    }

    m = path.match(/^\/watch\/kaa\/(\d+)\/(sub|dub)\/kaa-(\d+)\/?$/);
    if (m) {
      const [, id, audio, ep] = m;
      return cachedWatch(
        `watch:kaa:${id}:${audio}:${ep}`,
        () => kaaHandler.fetch(request)
      );
    }

    m = path.match(/^\/watch\/animedunya\/(\d+)\/(sub|dub)\/animedunya-(\d+)\/?$/);
    if (m) {
      const [, id, audio, ep] = m;
      return cachedWatch(
        `watch:animedunya:${id}:${audio}:${ep}`,
        () => animedunyaHandler.fetch(request)
      );
    }

    m = path.match(/^\/watch\/animeonsen\/(\d+)\/(sub|dub)\/animeonsen-(\d+)\/?$/);
    if (m) {
      const [, id, audio, ep] = m;
      return cachedWatch(
        `watch:animeonsen:${id}:${audio}:${ep}`,
        () => animeonsenHandler.fetch(request)
      );
    }

    m = path.match(/^\/watch\/anipm\/(\d+)\/(sub|dub)\/anipm-(\d+)\/?$/);
    if (m) {
      const [, id, audio, ep] = m;
      return cachedWatch(
        `watch:anipm:${id}:${audio}:${ep}`,
        () => anipmHandler.fetch(request),
        SIGNED_STREAM_WATCH_TTL
      );
    }

    if (path.startsWith("/watch/")) return json({ error: "Not found" }, 404);

    return json({
      name: `Anivexa API ${env?.API_VERSION ?? "unknown"}`,
      cache: _CACHE_ENABLED,
      providers: [
        "mkissa",
        "reanime",
        "anikoto",
        "animegg",
        "animenosub",
        "anizone",
        "aniwaves",
        "senshi",
        "kaa",
        "animedunya",
        "animeonsen",
        "anipm",
        "tioanime",
        "latanime",
      ],
      routes: [
        "/tioanime/latest",
        "/tioanime/search?q=:query",
        "/tioanime/info/:slug",
        "/tioanime/servers/:slug/:episode",
        "/latanime/latest?page=:page",
        "/latanime/search?q=:query&page=:page",
        "/latanime/info/:slug",
        "/latanime/servers/:episodeSlug",
        "/map/:anilistId",
        "/episodes/:anilistId",
        "/episodes/:provider[/:provider...]/:anilistId?map=true|false",
        "/watch/mkissa/:id/sub|dub/mkissa-:ep",
        "/watch/reanime/:id/sub|dub/reanime-:ep",
        "/stream/reanime/:id/sub|dub/:ep",
        "/watch/anikoto/:id/sub|dub/anikoto-:ep",
        "/watch/animegg/:id/sub|dub/animegg-:ep",
        "/watch/animenosub/:id/sub|dub/animenosub-:ep",
        "/watch/anizone/:id/sub|dub/anizone-:ep",
        "/watch/aniwaves/:id/sub|dub/aniwaves-:ep",
        "/watch/senshi/:id/sub|dub/senshi-:ep",
        "/watch/kaa/:id/sub|dub/kaa-:ep",
        "/watch/animedunya/:id/sub|dub/animedunya-:ep",
        "/watch/animeonsen/:id/sub|dub/animeonsen-:ep",
        "/watch/anipm/:id/sub|dub/anipm-:ep",
      ],
    });
  },
};
