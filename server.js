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
function patchAnimeNova(html) {
const css="\n/* AnimeNova stability patch */\nhtml,body{width:100%;max-width:100%;overflow-x:hidden}\nnav{min-width:0;max-width:100vw}\n.logo{white-space:nowrap;transition:opacity .28s,transform .28s}\n.sb{min-width:44px;flex:0 1 44px}\n.sb input{min-width:0;font-size:16px}\n.card{background-color:var(--s2);background-repeat:no-repeat}\n.ov{overflow-y:auto;overscroll-behavior:contain;align-items:center}\n.md{max-height:calc(100vh - 24px);max-height:calc(100dvh - 24px);min-width:0}\n.mb{min-width:0;overflow-wrap:anywhere}\n.pl-w{touch-action:pan-y}\n.pl-w.idle .tb{opacity:0;pointer-events:auto}\n.pl-w .tb{transition:opacity .28s}\n.embed-note{max-width:calc(100% - 24px)}\n@media(max-width:720px){\n nav{gap:8px;padding-left:12px;padding-right:12px}\n nav .links{display:none}\n nav .logo{font-size:1.08rem;gap:6px}\n nav .logo b{width:28px;height:28px}\n nav .sp{flex:1;min-width:0}\n nav .sb{width:42px;padding:8px 11px;flex:0 0 42px}\n nav .sb:focus-within,nav .sb.has{position:fixed;top:calc(8px + env(safe-area-inset-top,0px));right:118px;width:min(66vw,290px);z-index:30;background:var(--s1);box-shadow:0 8px 28px #0006}\n nav .ic{width:36px;height:36px;flex:0 0 36px}\n nav .av{width:34px;height:34px;flex:0 0 34px}\n .hero{min-height:76svh;min-height:76dvh;padding-bottom:8vh}\n .ov{padding:10px;align-items:flex-start}\n .md{width:100%;max-height:calc(100vh - 20px);max-height:calc(100dvh - 20px);margin:auto;border-radius:16px}\n .mh{padding:14px 16px}\n .mb{padding:16px;max-height:calc(100dvh - 115px);overflow:auto}\n .steps{padding:12px 16px 0}\n .eps{grid-template-columns:repeat(auto-fill,minmax(58px,1fr));gap:8px}\n .ep{padding:12px 0}\n .sv{padding:13px;min-width:0}\n .sv .n{min-width:0;overflow-wrap:anywhere}\n .sg{min-height:0}\n .stb{max-width:100%;overflow-x:auto}\n .sbd{min-width:0}\n .opt{gap:10px}\n .sbd select,.sbd input[type=text]{max-width:48vw}\n .pl-w .tb{padding-left:14px;padding-right:14px}\n .tb strong{font-size:1rem}\n .tb .ic{width:40px;height:40px}\n .skip,.nxt{right:12px;bottom:calc(88px + env(safe-area-inset-bottom,0px));padding:10px 14px}\n}\n@media(max-width:390px){\n nav{gap:5px}\n nav .logo{font-size:.96rem}\n nav .logo b{width:25px;height:25px}\n nav .sb:focus-within,nav .sb.has{right:108px;width:min(64vw,250px)}\n nav .ic{width:32px;height:32px;flex-basis:32px}\n nav .av{width:31px;height:31px;flex-basis:31px}\n .card{width:132px}\n}\n";
html=html.replace('</style>',css+'\n</style>');
const js="\n/* Runtime repairs: API normalization, image proxy, player UI and cosmetic ad filter */\n(function(){\n  var labels={tioanime:\"Subtitulado\",latanime:\"Doblaje latino\"};\n  function asList(v){\n    if(Array.isArray(v)) return v;\n    if(v&&Array.isArray(v.results)) return v.results;\n    if(v&&Array.isArray(v.data)) return v.data;\n    if(v&&Array.isArray(v.animes)) return v.animes;\n    if(v&&Array.isArray(v.items)) return v.items;\n    if(v&&Array.isArray(v.list)) return v.list;\n    return [];\n  }\n  function posterProxy(value){\n    try{\n      var u=new URL(value,location.origin),host=u.hostname.toLowerCase();\n      if(!/^https?:$/.test(u.protocol))return \"\";\n      var trusted=host===\"latanime.org\"||host.endsWith(\".latanime.org\")||host===\"tioanime.com\"||host.endsWith(\".tioanime.com\");\n      return trusted?\"/image?url=\"+encodeURIComponent(u.href):u.href;\n    }catch(e){return \"\"}\n  }\n  window.normalizeAnime=function(x,source){\n    x=x||{};\n    var title=x.title||x.name||x.anime||\"Anime sin título\";\n    var image=x.poster||x.preview||x.cover||x.image||x.thumbnail||x.img||x.banner||\"\";\n    return {t:String(title),g:source===\"latanime\"?\"Doblaje latino\":\"Subtitulado\",y:new Date().getFullYear(),r:8.5,e:Number(x.episode||x.episodesCount)||1,h:hueFor(String(title)),d:source===\"latanime\"?\"Disponible en doblaje latino.\":\"Disponible subtitulado.\",source:source,id:String(x.id||x.slug||x.url||\"\"),poster:posterProxy(image),episodes:[]};\n  };\n  function titleKey(value){
    return String(value||"").toLowerCase().normalize("NFD").replace(/[\\u0300-\\u036f]/g,"").replace(/\\b(latino|latina|doblaje|doblado|subtitulado|sub|dub|temporada|season)\\b/g," ").replace(/\\bs(\\d+)\\b/g,"$1").replace(/[^a-z0-9]+/g," ").trim().replace(/\\s+/g," ");
  }
  function findAniListMatch(anime,catalog){
    var source=titleKey(anime.t);if(!source)return null;
    var sourceTokens=source.split(" ").filter(Boolean),best=null,bestScore=0;
    catalog.forEach(function(m){
      var names=[m.title&&m.title.english,m.title&&m.title.romaji,m.title&&m.title.native].concat(Array.isArray(m.synonyms)?m.synonyms:[]).filter(Boolean);
      names.forEach(function(name){
        var key=titleKey(name);if(!key)return;
        var score=key===source?1:(key.includes(source)||source.includes(key)?0.88:0);
        if(!score){
          var tokens=key.split(" ").filter(Boolean),overlap=sourceTokens.filter(function(t){return tokens.includes(t)}).length;
          score=(2*overlap)/(sourceTokens.length+tokens.length);
        }
        if(score>bestScore){bestScore=score;best=m}
      });
    });
    return bestScore>=0.62?best:null;
  }
  window.loadAnimeNova=async function(){\n    $(\"#rows\").innerHTML='<p class=\"empty\">Cargando catálogo de AnimeNova…</p>';\n    var results=await Promise.allSettled([api(\"/latanime/latest\"),api(\"/tioanime/latest\")]),list=[];\n    if(results[0].status===\"fulfilled\")asList(results[0].value).forEach(function(x){list.push(normalizeAnime(x,\"latanime\"))});\n    if(results[1].status===\"fulfilled\")asList(results[1].value).forEach(function(x){list.push(normalizeAnime(x,\"tioanime\"))});\n    CAT=uniqueCatalog(list);
    try{
      var al=await api("/anilist/catalog");
      var catalog=asList(al);
      CAT.forEach(function(a){
        var m=findAniListMatch(a,catalog);if(!m)return;
        a.anilistId=m.id;a.anilistTitle=(m.title&& (m.title.english||m.title.romaji))||a.t;
        a.poster=posterProxy(m.coverImage&&(m.coverImage.extraLarge||m.coverImage.large))||a.poster;
        a.banner=posterProxy(m.bannerImage)||a.poster;
        a.y=m.seasonYear||a.y;a.r=m.averageScore?Math.round(m.averageScore)/10:a.r;
        a.genres=Array.isArray(m.genres)?m.genres:[];a.description=m.description||a.d;
      });
    }catch(alError){console.warn("AniList covers unavailable",alError)}
\n    ROWS=[[\"tendencias\",\"Tendencias ahora\",\"fire\",CAT.map(function(_,i){return i}).slice(0,12)],[\"nuevos\",\"Nuevos episodios\",\"star\",CAT.map(function(_,i){return i}).slice(0,18)],[\"catalogo\",\"Catálogo completo\",\"list\",CAT.map(function(_,i){return i})]];\n    catalogReady=true;hero();rows(currentQuery);\n    if(!CAT.length){var failed=results.every(function(x){return x.status===\"rejected\"});$(\"#rows\").innerHTML='<p class=\"empty\">'+(failed?'No se pudo conectar con las fuentes. Intenta recargar en unos segundos.':'No hay títulos disponibles en este momento.')+'</p>';}\n  };\n  window.searchAnimeNova=async function(q){\n    q=String(q||\"\").trim();if(q.length<2){currentQuery=\"\";return loadAnimeNova()}\n    var results=await Promise.allSettled([api(\"/latanime/search?q=\"+encodeURIComponent(q)),api(\"/tioanime/search?q=\"+encodeURIComponent(q))]),found=[];\n    if(results[0].status===\"fulfilled\")asList(results[0].value).forEach(function(x){found.push(normalizeAnime(x,\"latanime\"))});\n    if(results[1].status===\"fulfilled\")asList(results[1].value).forEach(function(x){found.push(normalizeAnime(x,\"tioanime\"))});\n    CAT=uniqueCatalog(found);ROWS=[[\"catalogo\",\"Resultados de búsqueda\",\"search\",CAT.map(function(_,i){return i})]];rows(q);\n  };\n  window.hero=function(){\n    var a=CAT[0];if(!a){$(\"#hc\").innerHTML='<span class=\"tag\">AnimeNova</span><h1>Tu anime, aquí</h1><p>El catálogo aparecerá cuando las fuentes estén disponibles.</p>';return}\n    $(\"#hbg\").style.setProperty(\"--h\",a.h);var bg=$(\"#hbg\").querySelector(\".bg\");\n    if(bg&&(a.banner||a.poster))bg.style.backgroundImage='linear-gradient(0deg,var(--bg) 0%,transparent 65%),linear-gradient(90deg,var(--bg),transparent 75%),url(\"'+(a.banner||a.poster)+'\")';\n    $(\"#hc\").innerHTML='<span class=\"tag\">'+ic(\"fire\")+' AnimeNova</span><h1>'+esc(a.t)+'</h1><div class=\"meta\"><span class=\"st\">'+ic(\"star\")+' '+a.r+'</span><span>'+a.y+'</span><span>'+esc(a.g)+'</span><span>'+(a.e||1)+'+ episodios</span></div><p>'+esc(a.d)+'</p><div class=\"btns\"><button class=\"b p\" data-play=\"0\">'+ic(\"play\")+' Reproducir</button><button class=\"b g\" data-info=\"0\">'+ic(\"info\")+' Más información</button></div>';\n  };\n  window.cardH=function(i,rk,sub){\n    var a=CAT[i];if(!a)return \"\";\n    var bg=a.poster?'background-image:linear-gradient(0deg,#000d,transparent 60%),url(\"'+a.poster+'\")':\"\";\n    return '<button class=\"card\" style=\"--h:'+a.h+';'+bg+';background-size:cover;background-position:center\" data-play=\"'+i+'\" aria-label=\"Ver '+esc(a.t)+'\"><span class=\"rt\">'+ic(\"star\")+a.r+'</span>'+(rk?'<span class=\"rk\">'+rk+'</span>':'')+'<span class=\"pl\">'+ic(\"play\")+'</span><span class=\"in\"><strong>'+esc(a.t)+'</strong><small>'+esc(sub||a.g+' · '+a.y)+'</small></span></button>';\n  };\n  var originalOpen=window.openM;\n  window.openM=async function(i){\n    var source=CAT[i]&&CAT[i].source;await originalOpen(i);\n    if(S&&S.a&&source){S.a.source=source;if(Array.isArray(S.a.episodes)&&S.a.episodes.length)stepEp();}\n  };\n  var originalStepPl=window.stepPl;\n  window.stepPl=function(){originalStepPl();setTimeout(function(){window.idle()},80)};\n  window.idle=function(){\n    var w=$(\"#pw\");if(!w)return;w.classList.remove(\"idle\");clearTimeout(P.idle);\n    P.idle=setTimeout(function(){if($(\"#pz\").classList.contains(\"on\"))w.classList.add(\"idle\")},2600);\n  };\n  document.addEventListener(\"click\",function(e){if(e.target.closest(\"#pw .tb\"))window.idle()},true);\n  var adEnabled=true;try{adEnabled=localStorage.getItem(\"an_ad_cleaner\")!==\"off\"}catch(e){}\n  var adSelectors=[\".adsbygoogle\",\"[id^='google_ads']\",\"[id*='ad-slot']\",\"[class*='ad-container']\",\"[class*='advertisement']\",\"iframe[src*='doubleclick.net']\",\"iframe[src*='googlesyndication.com']\"];\n  function cleanAds(root){\n    if(!adEnabled||!root||!root.querySelectorAll)return;\n    adSelectors.forEach(function(sel){try{root.querySelectorAll(sel).forEach(function(el){if(!el.closest(\"#pz\"))el.remove()})}catch(e){}});\n    root.querySelectorAll(\"script[src]\").forEach(function(el){try{var h=new URL(el.src,location.href).hostname;if(/(^|\\.)(doubleclick\\.net|googlesyndication\\.com|googleadservices\\.com|googletagservices\\.com)$/.test(h))el.remove()}catch(e){}});\n  }\n  var oldDrawSt=window.drawSt;\n  window.drawSt=function(){\n    oldDrawSt();\n    if(STAB===\"apariencia\")$(\"#sbd\").insertAdjacentHTML(\"beforeend\",'<div class=\"opt\"><div>Filtro visual de anuncios<small>Oculta espacios publicitarios dentro de AnimeNova; no controla anuncios dentro de reproductores externos.</small></div><button class=\"sw '+(adEnabled?'on':'')+'\" data-an-ad-toggle role=\"switch\" aria-checked=\"'+adEnabled+'\" aria-label=\"Filtro visual de anuncios\"></button></div>');\n  };\n  document.addEventListener(\"click\",function(e){\n    var b=e.target.closest(\"[data-an-ad-toggle]\");if(!b)return;\n    adEnabled=!adEnabled;try{localStorage.setItem(\"an_ad_cleaner\",adEnabled?\"on\":\"off\")}catch(e){}\n    b.classList.toggle(\"on\",adEnabled);b.setAttribute(\"aria-checked\",String(adEnabled));\n  },true);\n  // Popup filtering and iframe restrictions\n  try{window.open=function(){return null}}catch(e){}\n  document.addEventListener(\"click\",function(e){\n    var a=e.target.closest&&e.target.closest(\"a[target='_blank']\");\n    if(!a)return;\n    try{var h=new URL(a.href,location.href).hostname.toLowerCase();var bad=[\"popads.net\",\"popcash.net\",\"adsterra.com\",\"exoclick.com\",\"doubleclick.net\",\"googlesyndication.com\"];if(bad.some(function(d){return h===d||h.endsWith(\".\"+d)})){e.preventDefault();e.stopImmediatePropagation()}}catch(err){}\n  },true);\n  function hardenPlayerFrames(root){\n    if(!root||!root.querySelectorAll)return;\n    var frames=[];\n    if(root.matches&&root.matches(\"#pz iframe\"))frames.push(root);\n    var inside=root.id===\"pz\"||(root.closest&&root.closest(\"#pz\"));\n    root.querySelectorAll(inside?\"iframe\":\"#pz iframe\").forEach(function(f){frames.push(f)});\n    frames.forEach(function(f){f.setAttribute(\"sandbox\",\"allow-scripts allow-same-origin allow-forms allow-presentation allow-top-navigation-by-user-activation\")});\n  }\n  cleanAds(document);hardenPlayerFrames(document);\n  try{new MutationObserver(function(ms){ms.forEach(function(m){m.addedNodes.forEach(function(n){if(n.nodeType===1){cleanAds(n);hardenPlayerFrames(n)}})})}).observe(document.documentElement,{childList:true,subtree:true})}catch(e){}\n})();\n";
html=html.replace("load();try{var th=localStorage.getItem(\'lv_th\');",js+"\nload();try{var th=localStorage.getItem(\'lv_th\');");
return html;
}

function serveStatic(res, entry) {
  try {
    let body;
    if (entry.animeNova) {
      const encoded = [0,1,2,3,4,5,6].map(i => readFileSync(join(__dir, `docs/animenova/part${i}.txt`), "utf8")).join("");
      body = patchAnimeNova(gunzipSync(Buffer.from(encoded, "base64")).toString("utf8").replaceAll("Lumivo", "AnimeNova"));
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
