// WebMCP tools for AI agents in the browser (read-only).
//
// They read the same public data the blog already shows: the titles
// list (ids, titles, tags) and single articles, through the app's own
// loaders. Nothing is written, and no new endpoint is used.
import { fetchArticle, fetchArticleTitles, fetchStaticTitles } from './services/api';
import { fetchEmbeddedArticle } from './services/embeddedArticle';
import { buildTagIndex, extractArticleTags, extractTagsMap, tagPath } from './services/tags';

export const WEBMCP_LANGS = ['ja', 'en', 'zh'];
const DEFAULT_LIMIT = 20;
const MAX_LIMIT = 100;
const DEFAULT_POST_CHARS = 8000;
const MAX_POST_CHARS = 20000;
// Article ids are Google Doc ids.
const ID_PATTERN = /^[A-Za-z0-9_-]{1,200}$/;

const langSchema = {
  type: 'string',
  enum: WEBMCP_LANGS,
  description: 'Language of the posts: ja (original), en or zh (translations). Defaults to the language of the page.',
};

function clampInt(value, def, min, max) {
  const n = Number.isFinite(value) ? Math.floor(value) : def;
  return Math.min(max, Math.max(min, n));
}

function errorMessage(error) {
  if (error && error.name === 'AuthRequiredError') return 'Sign-in required on this site.';
  return error && error.message ? error.message : String(error);
}

// loadTitles(lang) -> { ids, titles, tags }  (newest first)
// loadArticle(id, lang) -> { title, markdown, tags }
// getCurrentLang() -> 'ja' | 'en' | 'zh'
// getRoute() -> { name, params }  (the current vue-router route)
// postUrl(id, lang) / tagUrl(tag, lang) -> absolute URLs
export function buildBlogTools({ loadTitles, loadArticle, getCurrentLang, getRoute, postUrl, tagUrl }) {
  const langOf = (input) => {
    if (input && input.lang !== undefined) return WEBMCP_LANGS.includes(input.lang) ? input.lang : null;
    const current = getCurrentLang();
    return WEBMCP_LANGS.includes(current) ? current : 'ja';
  };
  const badLang = { error: `lang must be one of: ${WEBMCP_LANGS.join(', ')}.` };

  async function readList(lang) {
    const data = await loadTitles(lang);
    const ids = Array.isArray(data?.ids) ? data.ids.filter((id) => typeof id === 'string') : [];
    const titles = data?.titles && typeof data.titles === 'object' ? data.titles : {};
    const tags = extractTagsMap(data);
    return ids.map((id) => ({
      id,
      title: typeof titles[id] === 'string' ? titles[id] : '',
      tags: tags[id] || [],
    }));
  }

  return [
    {
      name: 'search_posts',
      description:
        'Search blog posts by words in the title and/or by tag. Returns id, title, tags and URL, newest first.',
      inputSchema: {
        type: 'object',
        properties: {
          query: { type: 'string', description: 'Case-insensitive words to find in the title. Omit to list the newest posts.' },
          tag: { type: 'string', description: 'Only posts with this tag (exact name, as returned by list_tags).' },
          lang: langSchema,
          limit: { type: 'integer', minimum: 1, maximum: MAX_LIMIT, default: DEFAULT_LIMIT, description: 'How many posts to return.' },
        },
      },
      annotations: { readOnlyHint: true },
      async execute(input = {}) {
        const lang = langOf(input);
        if (!lang) return badLang;
        let posts;
        try {
          posts = await readList(lang);
        } catch (error) {
          return { error: `Could not load the post list: ${errorMessage(error)}` };
        }
        const words = typeof input.query === 'string'
          ? input.query.toLowerCase().split(/\s+/).filter(Boolean)
          : [];
        const tag = typeof input.tag === 'string' ? input.tag.trim() : '';
        const matches = posts
          .filter((p) => !tag || p.tags.includes(tag))
          .filter((p) => words.every((w) => p.title.toLowerCase().includes(w)));
        const limit = clampInt(input.limit, DEFAULT_LIMIT, 1, MAX_LIMIT);
        return {
          lang,
          total_matches: matches.length,
          posts: matches.slice(0, limit).map((p) => ({ ...p, url: postUrl(p.id, lang) })),
        };
      },
    },
    {
      name: 'get_post',
      description: 'Get one blog post by id: title, tags, URL and its Markdown text.',
      inputSchema: {
        type: 'object',
        properties: {
          id: { type: 'string', description: 'Post id from search_posts.' },
          lang: langSchema,
          max_chars: {
            type: 'integer', minimum: 500, maximum: MAX_POST_CHARS, default: DEFAULT_POST_CHARS,
            description: 'Cut the Markdown after this many characters.',
          },
        },
        required: ['id'],
      },
      annotations: { readOnlyHint: true, untrustedContentHint: true },
      async execute(input = {}) {
        const lang = langOf(input);
        if (!lang) return badLang;
        const id = typeof input.id === 'string' ? input.id.trim() : '';
        if (!ID_PATTERN.test(id)) return { error: 'id must be a post id from search_posts.' };
        let article;
        try {
          article = await loadArticle(id, lang);
        } catch (error) {
          return { error: `Could not load post "${id}": ${errorMessage(error)}` };
        }
        if (!article || typeof article.markdown !== 'string') return { error: `No post with id "${id}".` };
        const max = clampInt(input.max_chars, DEFAULT_POST_CHARS, 500, MAX_POST_CHARS);
        const truncated = article.markdown.length > max;
        return {
          id,
          lang,
          title: typeof article.title === 'string' ? article.title : '',
          tags: extractArticleTags(article),
          url: postUrl(id, lang),
          markdown: truncated ? `${article.markdown.slice(0, max)}…` : article.markdown,
          truncated,
          length: article.markdown.length,
        };
      },
    },
    {
      name: 'list_tags',
      description: 'List the tags used on the blog with how many posts carry each, most used first.',
      inputSchema: {
        type: 'object',
        properties: { lang: langSchema },
      },
      annotations: { readOnlyHint: true },
      async execute(input = {}) {
        const lang = langOf(input);
        if (!lang) return badLang;
        let posts;
        try {
          posts = await readList(lang);
        } catch (error) {
          return { error: `Could not load the post list: ${errorMessage(error)}` };
        }
        const map = Object.fromEntries(posts.map((p) => [p.id, p.tags]));
        return {
          lang,
          tags: buildTagIndex(posts, map).map(({ tag, count }) => ({ tag, count, url: tagUrl(tag, lang) })),
        };
      },
    },
    {
      name: 'get_current_page',
      description: 'Tell which page of the blog is open now: the home page, a post (with its id) or a tag page.',
      inputSchema: { type: 'object', properties: {} },
      annotations: { readOnlyHint: true },
      async execute() {
        const route = getRoute() || {};
        const params = route.params || {};
        const lang = langOf({});
        if (route.name === 'post' && typeof params.id === 'string') {
          return { page: 'post', lang, id: params.id, url: postUrl(params.id, lang) };
        }
        if (route.name === 'tag' && typeof params.tag === 'string') {
          return { page: 'tag', lang, tag: params.tag, url: tagUrl(params.tag, lang) };
        }
        return { page: 'home', lang, note: 'The home page shows the newest post; use search_posts to find it.' };
      },
    },
  ];
}

// The app's own loaders, in the same order the pages use them:
// the build-time titles file / article shell first, the API second.
export function blogToolDeps({ getCurrentLang, getRoute, origin, base }) {
  const root = `${origin}${base.endsWith('/') ? base : `${base}/`}`;
  return {
    getCurrentLang,
    getRoute,
    loadTitles: async (lang) => (await fetchStaticTitles(lang)) || fetchArticleTitles(lang),
    loadArticle: async (id, lang) => (await fetchEmbeddedArticle(id, lang)) || fetchArticle(id, lang),
    postUrl: (id, lang) => `${root}${lang === 'ja' ? '' : `${lang}/`}${encodeURIComponent(id)}`,
    tagUrl: (tag, lang) => `${root}${tagPath(tag, lang).slice(1)}`,
  };
}
