/**
 * JiruHub-compatible adapter for the existing Anime-Ap1 TioAnime API.
 *
 * JiruHub extensions expose latest/search/detail/watch. This adapter exposes
 * the same four operations to browser clients while keeping scraping on the
 * existing backend. It does not execute third-party embed code or bypass
 * provider access controls.
 */
export class TioAnimeProvider {
  constructor(baseUrl = "") {
    this.baseUrl = String(baseUrl).replace(/\/$/, "");
    this.id = "tioanime";
    this.name = "TioAnime";
    this.language = "es";
  }

  async request(path) {
    const response = await fetch(this.baseUrl + path, {
      headers: { Accept: "application/json" },
      credentials: "same-origin",
    });
    if (!response.ok) {
      throw new Error(`TioAnime API error (${response.status})`);
    }
    return response.json();
  }

  async latest(_page = 1) {
    const data = await this.request("/tioanime/latest");
    return this.list(data);
  }

  async search(keyword, page = 1) {
    const q = encodeURIComponent(String(keyword || "").trim());
    if (!q) return [];
    const data = await this.request(`/tioanime/search?q=${q}&page=${Math.max(1, Number(page) || 1)}`);
    return this.list(data);
  }

  async detail(idOrUrl) {
    const id = this.slug(idOrUrl);
    if (!id) throw new Error("Falta el identificador del anime");
    const data = await this.request(`/tioanime/info/${encodeURIComponent(id)}`);
    return {
      ...data,
      id,
      title: data.title || data.name || "Anime",
      episodes: Array.isArray(data.episodes) ? data.episodes : [],
      provider: this.id,
    };
  }

  async watch(idOrUrl, episode) {
    const id = this.slug(idOrUrl);
    const ep = Number(episode);
    if (!id || !Number.isFinite(ep) || ep < 1) {
      throw new Error("Anime o episodio no válido");
    }
    const data = await this.request(`/tioanime/servers/${encodeURIComponent(id)}/${ep}`);
    return {
      ...data,
      provider: this.id,
      episode: ep,
      sources: this.sources(data),
    };
  }

  list(data) {
    const items = Array.isArray(data) ? data
      : data?.results || data?.data || data?.animes || data?.items || [];
    return items.map((item) => ({
      ...item,
      id: item.id || item.slug || this.slug(item.url),
      title: item.title || item.name || item.anime || "Anime sin título",
      poster: item.poster || item.cover || item.image || item.thumbnail || item.img || "",
      provider: this.id,
      language: this.language,
    }));
  }

  sources(data) {
    const values = Array.isArray(data) ? data
      : data?.sources || data?.servers || data?.data || data?.results || [];
    return values.map((source, index) => ({
      id: String(source.id || source.name || index),
      name: source.name || source.server || `Servidor ${index + 1}`,
      url: source.url || source.src || source.link || "",
      type: source.type || (String(source.url || source.src || "").includes(".m3u8") ? "hls" : "embed"),
      headers: source.headers || {},
    })).filter((source) => source.url);
  }

  slug(value) {
    const text = String(value || "").trim();
    if (!text) return "";
    try {
      const url = new URL(text, "https://tioanime.com");
      const match = url.pathname.match(/\/anime\/([^/]+)/i) || url.pathname.match(/\/ver\/([^/]+)/i);
      if (match) return match[1];
    } catch {}
    return text.replace(/^\/+|\/+$/g, "").split("/").pop();
  }
}

export default TioAnimeProvider;
