import { marked } from 'marked';
import { DEFAULT_LANG, isSupportedLang, t } from './i18n.js';
import { buildArticleUrl, buildShareLinks } from '../share.js';
import { SHARE_ICON_PATHS } from '../shareIcons.js';

// marked strikes text wrapped in a single pair of tildes (~text~),
// not only the double-tilde form (~~text~~). Japanese articles use
// the wave dash (～…～) to wrap phrases and to write ranges, and the
// machine translation renders it as a half-width tilde, so translated
// articles ended up with struck-through passages the author never
// marked for deletion. Require the double-tilde form for <del> so a
// lone ~ stays the plain character it is in the source text.
marked.use({
  tokenizer: {
    del(src) {
      const match = /^~~(?=[^\s~])((?:\\[\s\S]|[^\\])*?(?:\\[\s\S]|[^\s~\\]))~~/.exec(src);
      if (!match) return undefined;
      return {
        type: 'del',
        raw: match[0],
        text: match[1],
        tokens: this.lexer.inlineTokens(match[1]),
      };
    },
  },
});

// Hashes a text into a short ASCII id (FNV-1a, 32-bit). The text
// itself is not used as the id: non-ASCII fragments do not scroll
// reliably in every browser (notably Safari/WebKit), so the id stays
// plain ASCII and the fragment URL is safe anywhere. The mapping is
// deterministic — the fragment for a text is always the same.
const fnv1aHex = (text) => {
  let hash = 0x811c9dc5;
  for (let i = 0; i < text.length; i += 1) {
    hash ^= text.charCodeAt(i);
    hash = Math.imul(hash, 0x01000193);
  }
  return (hash >>> 0).toString(16).padStart(8, '0');
};

export const hashHeadingText = (text) => `h-${fnv1aHex(text)}`;

// Anchored entries (see expandAnchorMarkers) receive an anchor id
// hashed from their title text, so one entry can be shared with a
// fragment URL: /blog/<articleId>#item-xxxxxxxx
export const hashItemText = (text) => `item-${fnv1aHex(text)}`;

// Renders an article's markdown to HTML. Headings receive the
// hashed id of their text, so another part of the same article (for
// example an overview list near the top) can link straight to a
// section with a fragment URL:
//   [障害1：…](#h-xxxxxxxx)
// Ids are unique within one article: the second and later headings
// with the same text gain a "-2", "-3", ... suffix.
// Link targets inside an article: destinations under /blog keep the
// reader circulating within the blog, so they stay in the same tab.
// Everything else (other apps on this site, external sites) opens in
// a new tab, so the article itself stays open. Fragment links jump
// within the page and non-web links (mailto: and friends) are left
// exactly as they are.
export const isBlogInternalUrl = (href) => {
  if (!href) return false;
  if (href === '/blog' || href.startsWith('/blog/')) return true;
  return /^https?:\/\/freddiefujiwara\.com\/blog(\/|$)/.test(href);
};

// Article bodies are written once, in Japanese, and their blog
// links name the Japanese URLs (/blog/<id>, or the absolute form).
// On a translated page those links would take the reader out of
// the translation: they are plain anchors, so following one is a
// full page load of a language-less URL, whose language is then
// re-resolved from the reader's stored preference and browser —
// a reader who arrived on a shared /blog/en/… link and never
// picked a language lands on the Japanese article. Rewriting the
// links into the language being read keeps the URL the source of
// truth, the same way the prev/next links already carry the
// prefix. Japanese rendering, already-prefixed links and every
// non-blog destination are left exactly as written.
const BLOG_ABSOLUTE_PATTERN = /^(https?:\/\/freddiefujiwara\.com)(\/blog)(\/[^?#]*)?([?#].*)?$/i;
const BLOG_PATH_PATTERN = /^(\/blog)(\/[^?#]*)?([?#].*)?$/;

export const localizeBlogHref = (href, lang) => {
  if (!href || !isSupportedLang(lang) || lang === DEFAULT_LANG) return href;
  const insertPrefix = (path) => {
    const rest = path.slice('/blog'.length);
    const firstSegment = rest.replace(/^\//, '').split('/')[0];
    if (firstSegment === 'en' || firstSegment === 'zh') return path;
    return `/blog/${lang}${rest}`;
  };
  const absolute = href.match(BLOG_ABSOLUTE_PATTERN);
  if (absolute) {
    const [, origin, blogSegment, rest = '', suffix = ''] = absolute;
    return origin + insertPrefix(blogSegment + rest) + suffix;
  }
  const relative = href.match(BLOG_PATH_PATTERN);
  if (relative) {
    const [, blogSegment, rest = '', suffix = ''] = relative;
    return insertPrefix(blogSegment + rest) + suffix;
  }
  return href;
};

// The site's own short URLs whose destinations live inside the site
// (docs/site-chrome.md section 8 on the top repository). Article links
// to them stay in the same tab, like /blog links: the stub page
// forwards internal arrivals immediately, so no guide page appears
// in between. Short URLs that point outside the site (instagram,
// room, ...) stay new-tab links.
const SITE_SHORT_URL_PATHS = [
  '/map',
  '/bucket-list',
  '/everything-i-own',
  '/music',
  '/chinese',
];

export const isSiteShortUrl = (href) => {
  if (!href) return false;
  let path = null;
  if (href.startsWith('/') && !href.startsWith('//')) {
    path = href;
  } else {
    const match = href.match(/^https?:\/\/freddiefujiwara\.com(\/[^?#]*)/i);
    if (match) path = match[1];
  }
  if (path === null) return false;
  return SITE_SHORT_URL_PATHS.includes(path.replace(/\/$/, '') || '/');
};

export const opensInNewTab = (href) => {
  if (!href || href.startsWith('#')) return false;
  if (isBlogInternalUrl(href) || isSiteShortUrl(href)) return false;
  return /^https?:\/\//i.test(href) || href.startsWith('/');
};

// Bare URLs written directly into the text are a hazard in Japanese
// articles: the parser's own autolink keeps consuming characters
// until it meets whitespace, so a URL placed right against Japanese
// text (no space after it) swallows the rest of the sentence into
// the link. Pin bare URLs down before parsing by wrapping them in
// <...>, which limits the link to the ASCII URL characters only.
// A URL that already has a delimiter is left untouched: Markdown
// link destinations (preceded by "("), link text inside "[...]",
// <...> autolinks, and HTML attribute values (preceded by a quote
// or "="). URLs inside code spans and fenced code blocks are also
// left exactly as written.
const BARE_URL_PATTERN = /https?:\/\/[A-Za-z0-9\-._~:/?#[\]@!$&*+,;=%]+/g;
const DELIMITED_PRECEDERS = new Set(['(', '[', '<', '"', "'", '=']);
// Segments that are never rewritten: code spans and fenced blocks
// (above), and finished link cards. A card arrives as raw HTML
// whose description text may itself contain a URL (the target
// page's own excerpt often ends with one); wrapping that URL would
// nest a second anchor inside the card's anchor, and the browser
// then splits the card apart, spilling the URL and the domain line
// out below it.
const CODE_SEGMENT_PATTERN = /(```[\s\S]*?(?:```|$)|`[^`\n]+`|<a class="link-card"[^>]*>[\s\S]*?<\/a>)/g;

const wrapBareUrls = (text) => text.replace(BARE_URL_PATTERN, (match, offset, source) => {
  const prev = offset > 0 ? source[offset - 1] : '';
  if (DELIMITED_PRECEDERS.has(prev)) return match;
  const url = match.replace(/[.,;:!?]+$/, '');
  return `<${url}>${match.slice(url.length)}`;
});

export const delimitBareUrls = (markdown) => String(markdown ?? '')
  .split(CODE_SEGMENT_PATTERN)
  .map((segment, index) => (index % 2 === 1 ? segment : wrapBareUrls(segment)))
  .join('');


// Strips markup from a rendered inline fragment and unescapes the
// entities marked emits, yielding the plain text a reader sees.
const toPlainText = (html) => String(html ?? '')
  .replace(/<[^>]*>/g, '')
  .replace(/&amp;/g, '&')
  .replace(/&lt;/g, '<')
  .replace(/&gt;/g, '>')
  .replace(/&quot;/g, '"')
  .replace(/&#39;/g, "'")
  .trim();

// Builds an article's table of contents from its rendered HTML.
// Reading the entries back out of the rendered markup guarantees the
// ids match the heading anchors exactly (including the "-2" suffixes
// renderMarkdown gives repeated headings), however the heading text
// was marked up. Only ## and ### sections are listed.
export const extractTocFromHtml = (html) => {
  const toc = [];
  const pattern = /<h([23]) id="(h-[0-9a-f]{8}(?:-\d+)?)">([\s\S]*?)<\/h\1>/g;
  let match;
  while ((match = pattern.exec(String(html ?? ''))) !== null) {
    const text = toPlainText(match[3]);
    if (text) {
      toc.push({ level: Number(match[1]), id: match[2], text });
    }
  }
  return toc;
};

// An author can choose where the table of contents appears by putting
// a paragraph that contains only this marker in the document (the
// full-width bracket variant is accepted too). Several markers may be
// used; the TOC box appears at each of them. Without a marker the
// TOC sits right under the title, as before. The marker paragraph is
// never shown to readers.
const TOC_MARKER_PATTERN = /<p>(?:\[\[目次\]\]|［［目次］］)<\/p>/;

// Splits the article HTML at every [[目次]] marker paragraph and
// returns the pieces in order, or null when the document carries no
// marker. The caller renders the (whole-article) table of contents
// between the pieces, so an article can show its TOC at several
// spots — for example at the top of every section of a long list.
export const splitHtmlAtTocMarkers = (html) => {
  const parts = String(html ?? '').split(new RegExp(TOC_MARKER_PATTERN.source, 'g'));
  return parts.length > 1 ? parts : null;
};

const escapeHtmlText = (text) => String(text)
  .replace(/&/g, '&amp;')
  .replace(/</g, '&lt;')
  .replace(/>/g, '&gt;');

// Wraps every table in a horizontally scrollable box. A table whose
// columns cannot shrink below the article width (long unbreakable
// cell text across several columns) otherwise widens the whole page
// on phones; inside the box the table scrolls sideways on its own,
// the same arrangement pre blocks already use. Runs on the rendered
// HTML, where a literal <table> only ever comes from a real table
// (inside code blocks it is escaped).
export const wrapTables = (html) => String(html ?? '')
  .replace(/<table(\s[^>]*)?>/g, '<div class="table-wrap"><table$1>')
  .replace(/<\/table>/g, '</table></div>');

// An author can make an entry shareable by putting a paragraph that
// contains only "[[アンカーリンク]]" after the entry (the full-width
// bracket variant is accepted too, like the [[目次]] marker). The
// marker binds to the most recent bold-only paragraph above it —
// the entry's title: the title is rewritten with an anchor id
// (hashed from its text, see hashItemText) and the marker itself is
// replaced by a small muted share icon row (X, Facebook, Threads,
// link copy — the reader app's card footer, a size smaller) whose
// destination is the entry's fragment URL, exactly where the old
// "この項目へのリンク" text line pointed. The share intents carry
// the canonical article URL plus the fragment and the entry title
// as the share text; without an article id (shared-article markup,
// tests) they fall back to the bare fragment. A heading or a
// successful binding clears the candidate title, and a marker with
// no title above it is dropped silently. Ids are unique within one
// article: repeated titles gain "-2", "-3", ... suffixes.
const ANCHOR_MARKER_PATTERN = /^(?:\[\[アンカーリンク\]\]|［［アンカーリンク］］)$/;
const BOLD_ONLY_PATTERN = /^\*\*([^*]+)\*\*$/;


const escapeHtmlAttr = (text) => escapeHtmlText(text).replace(/"/g, '&quot;');

// The per-item share row: icon-only, muted, smaller than the
// reader's card footer. The copy button carries the fragment URL
// in data-copy-url; ArticleContent's click delegation copies it
// and swaps in the check icon briefly. The old text label lives
// on as the group's aria-label.
const itemShareRow = (title, itemUrl) => {
  const icon = (key) =>
    `<svg viewBox="0 0 24 24" aria-hidden="true"><path d="${SHARE_ICON_PATHS[key]}"/></svg>`;
  const links = buildShareLinks({ title, url: itemUrl })
    .filter((link) => link.key !== 'line')
    .map((link) => {
      const label = escapeHtmlAttr(t('shareOn', { service: link.label }));
      return `<a class="item-share-btn" href="${escapeHtmlAttr(link.href)}" target="_blank" rel="noopener noreferrer" aria-label="${label}" title="${label}">${icon(link.key)}</a>`;
    })
    .join('');
  const copyLabel = escapeHtmlAttr(t('copyLink'));
  const copy = `<button type="button" class="item-share-btn item-share-copy" data-copy-url="${escapeHtmlAttr(itemUrl)}" aria-label="${copyLabel}" title="${escapeHtmlAttr(t('itemLink'))}">${icon('copy')}</button>`;
  return `<p class="item-share" role="group" aria-label="${escapeHtmlAttr(t('itemLink'))}">${links}${copy}</p>`;
};

export const expandAnchorMarkers = (markdown, { articleId = '', lang = DEFAULT_LANG } = {}) => {
  const blocks = String(markdown ?? '').split(/\n{2,}/);
  const seen = new Map();
  const out = [];
  let candidateIndex = -1;
  let candidateTitle = '';
  blocks.forEach((block) => {
    const trimmed = block.trim();
    if (/^#{1,6}(?:[ \t]|$)/.test(trimmed)) {
      candidateIndex = -1;
      candidateTitle = '';
      out.push(block);
      return;
    }
    const bold = trimmed.match(BOLD_ONLY_PATTERN);
    if (bold) {
      candidateIndex = out.length;
      candidateTitle = bold[1].trim();
      out.push(block);
      return;
    }
    if (ANCHOR_MARKER_PATTERN.test(trimmed)) {
      if (candidateIndex < 0) {
        out.push('');
        return;
      }
      const count = (seen.get(candidateTitle) ?? 0) + 1;
      seen.set(candidateTitle, count);
      const base = hashItemText(candidateTitle);
      const id = count === 1 ? base : `${base}-${count}`;
      out[candidateIndex] = `<p id="${id}"><strong>${escapeHtmlText(candidateTitle)}</strong></p>`;
      const itemUrl = articleId ? `${buildArticleUrl(articleId, lang)}#${id}` : `#${id}`;
      out.push(itemShareRow(candidateTitle, itemUrl));
      candidateIndex = -1;
      candidateTitle = '';
      return;
    }
    out.push(block);
  });
  return out.join('\n\n');
};

// Adds lazy-loading hints to every <img> in the rendered HTML.
// Image-heavy articles (the belongings list embeds 200+ product
// images) otherwise fire every request at once on page load.
// Images that already carry loading= or decoding= keep their
// explicit attributes.
export const addLazyImageHints = (html) =>
  String(html ?? '').replace(/<img\b[^>]*>/g, (tag) => {
    let out = tag;
    if (!/\bloading=/.test(out)) out = out.replace('<img', '<img loading="lazy"');
    if (!/\bdecoding=/.test(out)) out = out.replace('<img', '<img decoding="async"');
    return out;
  });

export const renderMarkdown = (markdown, lang = DEFAULT_LANG, options = {}) => {
  const seen = new Map();
  const renderer = new marked.Renderer();
  // marked v13+ のレンダラ API: メソッドはトークンオブジェクトを受け取り、
  // インラインの HTML は this.parser.parseInline(tokens) で得る。
  renderer.link = function ({ href, title, tokens }) {
    const text = this.parser.parseInline(tokens);
    const localized = localizeBlogHref(href, lang);
    const titleAttr = title ? ` title="${title}"` : '';
    const target = opensInNewTab(localized) ? ' target="_blank" rel="noopener noreferrer"' : '';
    return `<a href="${localized}"${titleAttr}${target}>${text}</a>`;
  };
  renderer.heading = function ({ tokens, depth }) {
    const text = this.parser.parseInline(tokens);
    const plain = toPlainText(text);
    const count = (seen.get(plain) ?? 0) + 1;
    seen.set(plain, count);
    const base = hashHeadingText(plain);
    const id = count === 1 ? base : `${base}-${count}`;
    return `<h${depth} id="${id}">${text}</h${depth}>\n`;
  };
  const html = marked.parse(expandAnchorMarkers(delimitBareUrls(markdown ?? ''), { ...options, lang }), { renderer });
  // Link cards arrive as finished HTML (see delimitBareUrls), so
  // the link renderer never sees their hrefs; a card pointing at
  // another article gets the same language prefix here.
  const localizedCards = html.replace(/<a class="link-card" href="([^"]+)"/g,
    (match, url) => `<a class="link-card" href="${localizeBlogHref(url, lang)}"`);
  return wrapTables(addLazyImageHints(localizedCards));
};
