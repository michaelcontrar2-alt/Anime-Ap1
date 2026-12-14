# JiruHub provider integration

This application already has a Node API for TioAnime. JiruHub extensions use a
four-operation contract: `latest(page)`, `search(keyword, page, filter)`,
`detail(url)`, and `watch(url)`.

The browser adapter in `docs/jiruhub-provider.js` exposes the same operations
and delegates requests to the existing API routes:

- `GET /tioanime/latest`
- `GET /tioanime/search?q=...`
- `GET /tioanime/info/:slug`
- `GET /tioanime/servers/:slug/:episode`

Example:

```js
import TioAnimeProvider from "./jiruhub-provider.js";

const tio = new TioAnimeProvider();
const catalog = await tio.latest();
const results = await tio.search("Shingeki no Kyojin");
const anime = await tio.detail(results[0].id);
const playback = await tio.watch(anime.id, 1);
console.log({ catalog, anime, playback });
```

## Playback notes

The adapter reports sources returned by the backend; it does not assume every
third-party embed is a direct HLS/MP4 stream. Use HLS.js only for HLS URLs and
an iframe only for embed URLs when the provider permits embedding. Do not
attempt to defeat DRM, authentication, paywalls, or provider access controls.

## JiruHub code and licensing

The upstream JiruHub repository is licensed under AGPL-3.0. Its TioAnime
extension declares MIT in its extension metadata. This integration uses the
documented provider contract and the existing Anime-Ap1 API routes rather than
copying the upstream extension implementation. If upstream source code is
copied or modified later, retain the applicable copyright/license notices and
comply with the corresponding license terms.
