// Generate per-article HTML shells with article-specific OGP meta tags.
//
// The blog is an SPA: SNS crawlers do not run JavaScript, so they only ever
// see the site-wide OGP in index.html. For every article in the blog's
// article list this script writes <distDir>/<article-id>.html — a copy of
// the built index.html whose OGP meta (title / description / url / image)
// describes that article — plus a per-article OGP image rendered by
// ogp-png-gas. GitHub Pages serves <id>.html at the extensionless
// /blog/<id> URL, so no URL changes. The app itself boots from the shell
// exactly as before and the article body stays fully dynamic.
//
// The source is the article list API (the blog-gas /exec endpoint with no
// parameters): it returns every article id, newest first, plus the newest
// 10 articles with their markdown; the remaining articles are fetched one
// by one via?id=. Up to the newest MAX_ARTICLES articles get shells —
// including an article published today, as soon as it appears in the list
// (the backend list cache refreshes at most every 10 minutes). Articles
// beyond the cap simply get no shell and keep the site-wide OGP via the
// 404 fallback — no regression.
//
// Usage:
// node scripts/generate-article-shells.mjs <distDir> <apiUrl> <baseUrl> [--allow-empty]
// apiUrl is the plain /exec URL of blog-gas (no query string), e.g.
// https://script.google.com/macros/s/<id>/exec
// baseUrl is the published base of this build, e.g.
// https://freddiefujiwara.com/blog/ or.../blog/staging/
// A failed/empty article list aborts the deploy (unless --allow-empty) so
// a backend hiccup never wipes the shells that are already published.
//
// Translated shells: for each language in SHELL_LANGUAGES the script also
// writes <distDir>/<code>/<article-id>.html (published at
// <baseUrl><code>/<id>) with the translated title/description and a
// per-language OGP image <distDir>/ogp/<id>.<code>.png, fed by blog-gas's
// translated endpoints (?o=titles&lang=<code> for the titles, ?id=&lang=
// for the body the description is cut from). A language — or a single
// article in it — is skipped whenever its translation is missing, fails
// to load, or comes back identical to the Japanese text, so a backend
// without lang support (or with a half-filled translation cache) yields
// exactly the Japanese-only output this script has always produced, and
// Japanese content is never served labelled as another language. When at
// least one translated shell exists for an article, every shell of that
// article cross-links the existing ones with hreflang alternates
// (x-default points at the Japanese URL).

import { createHash} from 'node:crypto';
import { mkdir, readFile, writeFile} from 'node:fs/promises';
import { basename, join} from 'node:path';
import { pathToFileURL} from 'node:url';
export const OGP_IMAGE_API_URL =
'https://script.google.com/macros/s/AKfycbzbMAKxkzHlwN8SY7ygJA34xYESMNNdkGNt8vv1XMcZSksgHsUwOxCCdP-wgg6fv7M/exec';

const IMAGE_CONCURRENCY = 4;
const IMAGE_MANIFEST = 'render-manifest.json';
const PNG_SIGNATURE = Buffer.from('89504e470d0a1a0a', 'hex');
const sha256 = (value) => createHash('sha256').update(value).digest('hex');
const isPng = (bytes) => bytes.subarray(0, PNG_SIGNATURE.length).equals(PNG_SIGNATURE);

const readImageManifest = async (dir) => {
if (!dir) return {};
try {
const entries = JSON.parse(await readFile(join(dir, IMAGE_MANIFEST), 'utf8'));
return entries && typeof entries === 'object' && !Array.isArray(entries)? entries: {};
} catch {
return {};
}
};

// Languages that get translated shells next to the Japanese ones. `code`
// is the blog-gas lang parameter and the URL path segment, `htmlLang` the
// value for the shell's <html lang> attribute, `hreflang` the value used
// in the alternate links.
export const SHELL_LANGUAGES = [
{ code: 'en', htmlLang: 'en', hreflang: 'en'},
{ code: 'zh', htmlLang: 'zh-CN', hreflang: 'zh'}
];

// How many of the newest articles get shells. Raised from the old RSS
// feed limit (50) to keep headroom as the article count grows.
export const MAX_ARTICLES = 500;

// Bodies larger than this are not embedded in the shell and keep
// loading via the API. 200,000 chars fits the largest article
// today (the belongings list, ~127K chars / ~170KB), so every
// current article renders straight from its shell with no API
// round trip.
export const EMBED_MAX_MARKDOWN_CHARS = 200000;

export const embeddedArticleFor = (id, lang, title, markdown, tags) =>
typeof markdown === 'string' && markdown.length <= EMBED_MAX_MARKDOWN_CHARS
? { id, lang, title, markdown, tags: Array.isArray(tags) ? tags : [] }
: undefined;

export const decodeEntities = (s) =>
s
.replace(/&lt;/g, '<')
.replace(/&gt;/g, '>')
.replace(/&quot;/g, '"')
.replace(/&apos;/g, "'")
.replace(/&#39;/g, "'")
.replace(/&#(\d+);/g, (_, n) => String.fromCodePoint(Number(n)))
.replace(/&amp;/g, '&');

// Article titles start with their publication date ("2026-11-02..." or
// "2026-11-02"). The date adds little on a share card, so the OGP
// image is rendered without it. Only the image text is affected — the
// og:title metadata and the article itself keep the full title.
export const stripLeadingDate = (title) => title.replace(/^\d{4}-\d{2}-\d{2}\s*/, '');

// The OGP renderer (ogp-png-gas) draws at most three lines and silently
// clips longer text mid-word, with no ellipsis — a long English title
// came out ending
// "...The topic wa". Keep the render text inside what
// fits: roughly 66 Latin characters, or about 39 full-width characters
// (13 per line). Width is estimated per character (full-width = 1.7)
// and overlong titles are cut at a word boundary where possible, with
// an ellipsis marking the cut. Only the image text is affected.
const OGP_TITLE_MAX_WIDTH = 66;
const charWidth = (ch) => (/[\u1100-\u11ff\u2e80-\ua4cf\uac00-\ud7a3\uf900-\ufaff\ufe30-\ufe6f\uff00-\uff60]/.test(ch) ? 1.7 : 1);
export const ogpTitleText = (title) => {
const text = stripLeadingDate(title).trim();
let width = 0;
for (const ch of text) width += charWidth(ch);
if (width <= OGP_TITLE_MAX_WIDTH) return text;
let cut = '';
width = 0;
for (const ch of text) {
if (width + charWidth(ch) > OGP_TITLE_MAX_WIDTH - 1) break;
cut += ch;
width += charWidth(ch);
}
const lastSpace = cut.lastIndexOf(' ');
if (lastSpace > cut.length / 2) cut = cut.slice(0, lastSpace);
return cut.replace(/[\s、。,.]+$/, '') + '…';
};

export const articleIdFromLink = (link) => link.replace(/\/+$/, '').split('/').pop()?? '';

export const truncateDescription = (text, max = 120) => {
const flat = (text?? '').replace(/\s+/g, ' ').trim();
return flat.length > max? flat.slice(0, max): flat;
};

// Flattens markdown to plain text for og:description. Only formatting is
// removed here; the length cap is truncateDescription's job.
export const descriptionFromMarkdown = (markdown) =>
(markdown?? '')
.replace(/!\[[^\]]*\]\([^)]*\)/g, '')
.replace(/\[([^\]]*)\]\([^)]*\)/g, '$1')
.replace(/<[^>]*>/g, '')
.replace(/^#{1,6}\s*/gm, '')
.replace(/^>\s?/gm, '')
.replace(/\*\*/g, '')
.replace(/\*/g, '')
.replace(/`/g, '')
.replace(/\s+/g, ' ')
.trim();

export const escapeAttr = (s) =>
s.replace(/&/g, '&amp;').replace(/"/g, '&quot;').replace(/</g, '&lt;');

const replaceMeta = (html, attr, key, value) => {
const re = new RegExp(`(<meta ${attr}="${key}" content=")[^"]*(")`);
if (!re.test(html)) throw new Error(`template is missing <meta ${attr}="${key}">`);
return html.replace(re, `$1${escapeAttr(value)}$2`);
};

export const buildShellHtml = (
template,
{ title, description, url, imageUrl, lang, canonicalUrl, alternates, embeddedArticle}
) => {
let html = template;
const titleTag = /<title>[\s\S]*?<\/title>/;
if (!titleTag.test(html)) throw new Error('template is missing <title>');
html = html.replace(titleTag, `<title>${escapeAttr(title)}</title>`);
html = replaceMeta(html, 'property', 'og:title', title);
html = replaceMeta(html, 'property', 'og:description', description);
html = replaceMeta(html, 'property', 'og:type', 'article');
html = replaceMeta(html, 'property', 'og:url', url);
html = replaceMeta(html, 'property', 'og:image', imageUrl);
html = replaceMeta(html, 'name', 'twitter:image', imageUrl);
if (lang) {
const htmlTag = /<html lang="[^"]*"/;
if (!htmlTag.test(html)) throw new Error('template is missing <html lang>');
html = html.replace(htmlTag, `<html lang="${lang}"`);
}
const headLinks = [];
if (canonicalUrl) {
headLinks.push(`<link rel="canonical" href="${escapeAttr(canonicalUrl)}" />`);
}
for (const alt of alternates?? []) {
headLinks.push(
`<link rel="alternate" hreflang="${alt.hreflang}" href="${escapeAttr(alt.href)}" />`
);
}
if (embeddedArticle) {
// The article body rides in the shell so the SPA can render it
// immediately instead of waiting on the GAS API (2-15s). The
// front end revalidates in the background and swaps in a newer
// version when one exists. Escape '<' so a '</script>' inside
// the markdown cannot break out of the JSON block.
const json = JSON.stringify(embeddedArticle).replace(/</g, '\\u003c');
headLinks.push(`<script type="application/json" id="embedded-article">${json}</script>`);
}
if (headLinks.length > 0) {
if (!html.includes('</head>')) throw new Error('template is missing </head>');
html = html.replace('</head>', `${headLinks.join('\n')}\n</head>`);
}
return html;
};

// Ask ogp-png-gas for the export URL only (format=url), then fetch
// the PNG here. The GAS app therefore spends no UrlFetch quota on
// rendering; the default base64 response stays for other callers.
export const fetchOgpImage = async (title, fetchImpl = fetch) => {
const url = `${OGP_IMAGE_API_URL}?t=${encodeURIComponent(title)}&format=url`;
const res = await fetchImpl(url);
if (!res.ok) throw new Error(`OGP image fetch failed: HTTP ${res.status}`);
const data = await res.json();
if (!data.url) throw new Error('OGP image response has no url field');
const exportUrl = new URL(data.url);
if (exportUrl.protocol !== 'https:' || exportUrl.hostname !== 'docs.google.com') {
throw new Error('OGP image response url is not a Google Slides export URL');
}
const imageRes = await fetchImpl(exportUrl.href);
if (!imageRes.ok) throw new Error(`OGP image export fetch failed: HTTP ${imageRes.status}`);
return Buffer.from(await imageRes.arrayBuffer());
};

// Runs worker over items with a small concurrency cap.
const mapWithConcurrency = async (items, limit, worker) => {
const results = new Array(items.length);
let next = 0;
const runners = Array.from({ length: Math.min(limit, items.length)}, async () => {
while (next < items.length) {
const i = next++;
results[i] = await worker(items[i]);
}
});
await Promise.all(runners);
return results;
};

// Fetches the newest MAX_ARTICLES articles as {id, title, markdown} in
// list order. The list response carries the newest articles' markdown in
// article_cache; the rest are fetched individually. An article whose
// individual fetch fails (or comes back without title/markdown) is
// skipped rather than sinking the whole run.
export const fetchArticleItems = async (apiUrl, fetchImpl = fetch) => {
const res = await fetchImpl(apiUrl);
if (!res.ok) throw new Error(`Article list fetch failed: HTTP ${res.status}`);
const data = await res.json();
const ids = Array.isArray(data?.ids)? data.ids: [];
const cache = new Map(
(Array.isArray(data?.article_cache)? data.article_cache: [])
.filter((a) => a && a.id)
.map((a) => [a.id, a])
);
const sep = apiUrl.includes('?')? '&': '?';
const items = await mapWithConcurrency(ids.slice(0, MAX_ARTICLES), 4, async (id) => {
const cached = cache.get(id);
if (cached && cached.title && cached.markdown) {
return { id, title: cached.title, markdown: cached.markdown, tags: cached.tags};
}
try {
const r = await fetchImpl(`${apiUrl}${sep}id=${encodeURIComponent(id)}`);
if (!r.ok) return null;
const art = await r.json();
if (!art ||!art.title ||!art.markdown) return null;
return { id, title: art.title, markdown: art.markdown, tags: art.tags};
} catch {
return null;
}
});
return items.filter((item) => item!== null);
};

// Normalises a ?o=titles response into an id → title Map. The backend's
// titles field is a plain object keyed by article id; an array parallel
// to ids (or of {id, title}) is accepted too so a shape change on the
// backend degrades to "language unavailable" instead of garbage shells.
// Returns null when nothing usable is in the response.
export const translatedTitlesFromResponse = (data) => {
if (!data || typeof data!== 'object') return null;
const titles = data.titles;
if (!titles) return null;
const map = new Map();
if (Array.isArray(titles)) {
const ids = Array.isArray(data.ids)? data.ids: [];
titles.forEach((t, i) => {
if (typeof t === 'string' && ids[i]) map.set(ids[i], t);
else if (t && typeof t === 'object' && t.id && t.title) map.set(t.id, t.title);
});
} else if (typeof titles === 'object') {
for (const [id, t] of Object.entries(titles)) {
if (typeof t === 'string') map.set(id, t);
}
}
return map.size > 0? map: null;
};

// Translated titles for one language, or null when the backend does not
// serve them (endpoint missing, HTTP error, unexpected shape). Null is
// the normal state until blog-gas's lang support is deployed, and simply
// skips that language's shells for the whole run.
export const fetchTranslatedTitles = async (apiUrl, lang, fetchImpl = fetch) => {
const sep = apiUrl.includes('?')? '&': '?';
try {
const res = await fetchImpl(`${apiUrl}${sep}o=titles&lang=${lang}`);
if (!res.ok) return null;
return translatedTitlesFromResponse(await res.json());
} catch {
return null;
}
};

// One translated article ({title, markdown}) for the description source,
// or null on any failure or incomplete payload — the caller then skips
// that article's shell in this language.
export const fetchTranslatedArticle = async (apiUrl, id, lang, fetchImpl = fetch) => {
const sep = apiUrl.includes('?')? '&': '?';
try {
const res = await fetchImpl(
`${apiUrl}${sep}id=${encodeURIComponent(id)}&lang=${lang}`
);
if (!res.ok) return null;
const art = await res.json();
if (!art ||!art.title ||!art.markdown) return null;
return { title: art.title, markdown: art.markdown, tags: art.tags};
} catch {
return null;
}
};

// The titles payload as a static file next to the shells, so the
// first list load is same-origin instead of a GAS round trip.
// The front end still refreshes from the API in the background.
export const fetchTitlesPayload = async (apiUrl, lang, fetchImpl = fetch) => {
const sep = apiUrl.includes('?') ? '&' : '?';
try {
const res = await fetchImpl(`${apiUrl}${sep}o=titles${lang ? `&lang=${lang}` : ''}`);
if (!res.ok) return null;
const data = await res.json();
return Array.isArray(data?.ids) && data.ids.length ? data : null;
} catch {
return null;
}
};

export const generateArticleShells = async (
{ distDir, apiUrl, baseUrl, allowEmpty = false, previousOgpDir, rendererVersion = 'v1'},
{ fetchImpl = fetch, log = console.log} = {}
) => {
// Staging builds get no per-article shells: the staging site sits
// behind Google sign-in, and a shell is a static file whose title
// and description anyone with the URL could read. The staging SPA
// boots through the generic shell, like articles beyond the cap
// do, and skipping the fetch also keeps the build independent of
// the (now authenticated) staging backend.
if (baseUrl.includes('/staging/')) {
log('Staging build; per-article shells are skipped');
return { count: 0, fallbacks: 0};
}
const items = await fetchArticleItems(apiUrl, fetchImpl);
if (items.length === 0) {
if (!allowEmpty) {
throw new Error('Article list has no items; aborting so existing shells are kept');
}
log('Article list has no items; no shells generated (allow-empty)');
return { count: 0, fallbacks: 0};
}

const template = await readFile(join(distDir, 'index.html'), 'utf8');
for (const lang of [null, ...SHELL_LANGUAGES.map((l) => l.code)]) {
const payload = await fetchTitlesPayload(apiUrl, lang, fetchImpl);
if (payload) {
await writeFile(join(distDir, lang ? `titles.${lang}.json` : 'titles.json'), JSON.stringify(payload));
}
}
const ogpDir = join(distDir, 'ogp');
await mkdir(ogpDir, { recursive: true});

const previousImages = await readImageManifest(previousOgpDir);
const savedImages = new Map();
let reusedImages = 0;
const writeArticleImage = async (filename, title) => {
const renderText = ogpTitleText(title);
const renderKey = sha256(JSON.stringify([`${OGP_IMAGE_API_URL}?format=url`, rendererVersion, renderText]));
let png;
const previous = previousImages[filename];
if (previousOgpDir && basename(filename) === filename && previous?.renderKey === renderKey) {
try {
const bytes = await readFile(join(previousOgpDir, filename));
if (isPng(bytes) && sha256(bytes) === previous.pngHash) png = bytes;
} catch {
// Missing or unreadable cache entries are ordinary cache misses.
}
}
const reused = Boolean(png);
if (!png) png = await fetchOgpImage(renderText, fetchImpl);
await writeFile(join(ogpDir, filename), png);
if (reused) reusedImages++;
if (previousOgpDir && isPng(png)) {
savedImages.set(filename, { renderKey, pngHash: sha256(png)});
}
};

// Translated titles per language up front (one request each). A language
// whose titles cannot be loaded is skipped for the whole run — this is
// the expected state until blog-gas's lang support is deployed.
const langTitles = new Map();
for (const lang of SHELL_LANGUAGES) {
const titles = await fetchTranslatedTitles(apiUrl, lang.code, fetchImpl);
if (titles) {
langTitles.set(lang.code, titles);
} else {
log(`No translated titles for ${lang.code}; skipping its shells`);
}
}

let fallbacks = 0;
const langCounts = new Map(SHELL_LANGUAGES.map((lang) => [lang.code, 0]));
await mapWithConcurrency(items, IMAGE_CONCURRENCY, async (item) => {
let imageUrl = `${baseUrl}ogp/${item.id}.png`;
try {
await writeArticleImage(`${item.id}.png`, item.title);
} catch (err) {
// One bad image must not sink the whole deploy: fall back to the
// site-wide OGP image for this article.
fallbacks++;
log(`OGP image failed for ${item.id} (${err.message}); using fallback image`);
imageUrl = `${baseUrl}ogp.png`;
}

// Resolve this article's translated variants before writing any shell,
// so the hreflang alternates only ever point at shells that exist. A
// variant is dropped when its title is missing, its body fails to load,
// or either still equals the Japanese text (backend without lang
// support, or a not-yet-translated article).
const variants = [];
for (const lang of SHELL_LANGUAGES) {
const titles = langTitles.get(lang.code);
if (!titles) continue;
const translatedTitle = titles.get(item.id);
if (!translatedTitle || translatedTitle === item.title) continue;
const art = await fetchTranslatedArticle(apiUrl, item.id, lang.code, fetchImpl);
if (!art || art.markdown === item.markdown) continue;
let langImageUrl = `${baseUrl}ogp/${item.id}.${lang.code}.png`;
try {
await writeArticleImage(`${item.id}.${lang.code}.png`, translatedTitle);
} catch (err) {
fallbacks++;
log(
`OGP image failed for ${item.id} (${lang.code}) (${err.message}); using fallback image`
);
langImageUrl = `${baseUrl}ogp.png`;
}
variants.push({
lang,
title: translatedTitle,
markdown: art.markdown,
tags: art.tags,
imageUrl: langImageUrl
});
}

// With no translated variant the Japanese shell is byte-identical to
// the pre-i18n output; once a variant exists, all of the article's
// shells cross-link the existing languages (x-default → Japanese).
const jaUrl = `${baseUrl}${item.id}`;
const alternates =
variants.length > 0
? [
{ hreflang: 'ja', href: jaUrl},
...variants.map((v) => ({
hreflang: v.lang.hreflang,
href: `${baseUrl}${v.lang.code}/${item.id}`
})),
{ hreflang: 'x-default', href: jaUrl}
]
: undefined;

const html = buildShellHtml(template, {
title: item.title,
description: truncateDescription(descriptionFromMarkdown(item.markdown)),
url: jaUrl,
imageUrl,
alternates,
embeddedArticle: embeddedArticleFor(item.id, 'ja', item.title, item.markdown, item.tags)
});
await writeFile(join(distDir, `${item.id}.html`), html);

for (const v of variants) {
const url = `${baseUrl}${v.lang.code}/${item.id}`;
await mkdir(join(distDir, v.lang.code), { recursive: true});
const langHtml = buildShellHtml(template, {
title: v.title,
description: truncateDescription(descriptionFromMarkdown(v.markdown)),
url,
imageUrl: v.imageUrl,
lang: v.lang.htmlLang,
canonicalUrl: url,
alternates,
embeddedArticle: embeddedArticleFor(item.id, v.lang.code, v.title, v.markdown, v.tags)
});
await writeFile(join(distDir, v.lang.code, `${item.id}.html`), langHtml);
langCounts.set(v.lang.code, langCounts.get(v.lang.code) + 1);
}
});

if (previousOgpDir) {
const entries = Object.fromEntries([...savedImages.keys()].sort().map((key) => [key, savedImages.get(key)]));
await writeFile(join(ogpDir, IMAGE_MANIFEST), JSON.stringify(entries) + '\n');
log(`Reused ${reusedImages} article OGP images`);
}
log(`Generated ${items.length} article shells (${fallbacks} image fallbacks)`);
for (const lang of SHELL_LANGUAGES) {
if (langTitles.has(lang.code)) {
log(`Generated ${langCounts.get(lang.code)} ${lang.code} article shells`);
}
}
return { count: items.length, fallbacks};
};

const isMain = process.argv[1] && import.meta.url === pathToFileURL(process.argv[1]).href;
if (isMain) {
const args = process.argv.slice(2).filter((a) => a!== '--allow-empty');
const allowEmpty = process.argv.includes('--allow-empty');
const [distDir, apiUrl, baseUrl] = args;
if (!distDir ||!apiUrl ||!baseUrl) {
console.error(
'Usage: node scripts/generate-article-shells.mjs <distDir> <apiUrl> <baseUrl> [--allow-empty]'
);
process.exit(1);
}
generateArticleShells({
distDir,
apiUrl,
baseUrl,
allowEmpty,
previousOgpDir: process.env.BLOG_PREVIOUS_OGP_DIR,
rendererVersion: process.env.BLOG_OGP_RENDERER_VERSION || 'v1'
}).catch((err) => {
console.error(err.message);
process.exit(1);
});
}
