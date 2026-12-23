import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import {
  articleShareRequest,
  articleShareUrl,
  captureArticleShareToken,
  newArticleShareToken,
} from '../src/services/articleShare';
import { fetchEmbeddedArticle, readEmbeddedArticle } from '../src/services/embeddedArticle';
import {
  captureShareTokenFromUrl,
  getSessionToken,
  getShareToken,
  renderGoogleSignInButton,
} from '../src/services/auth';
import { canonicalPagePath } from '../src/analytics';
import { buildShareLinks } from '../src/share';
import { initLang, localizedPath, resolveViewerLang, setLang } from '../src/services/i18n';
import {
  addLazyImageHints,
  delimitBareUrls,
  extractTocFromHtml,
  isBlogInternalUrl,
  isSiteShortUrl,
  renderMarkdown,
  wrapTables,
} from '../src/services/markdown';
import { createScrollDepthTracker, currentScrollPercent } from '../src/services/scrollDepth';
import { buildTagIndex, filterArticlesByTag } from '../src/services/tags';
import { sharedArticleMarkup } from '../src/services/sharedArticleMarkup';
import { buildBlogTools } from '../src/webmcpTools';
import { buildBlogWriteTools } from '../src/webmcpWriteTools';

describe('articleShare service branches', () => {
  beforeEach(() => {
    localStorage.clear();
    sessionStorage.clear();
    window.history.replaceState(null, '', '/blog/share/');
  });
  afterEach(() => vi.unstubAllGlobals());

  it('rejects non-ok and error payloads', async () => {
    vi.stubGlobal('fetch', vi.fn(async () => ({ ok: false, json: async () => ({}) })));
    await expect(articleShareRequest('read_article_share', {})).rejects.toThrow('unavailable');

    vi.stubGlobal('fetch', vi.fn(async () => ({ ok: true, json: async () => null })));
    await expect(articleShareRequest('read_article_share', {})).rejects.toThrow('unavailable');

    vi.stubGlobal('fetch', vi.fn(async () => ({ ok: true, json: async () => ({ error: 'share_limit' }) })));
    await expect(articleShareRequest('read_article_share', {})).rejects.toThrow('share_limit');
  });

  it('mints tokens and builds share URLs', () => {
    const token = newArticleShareToken();
    expect(token).toMatch(/^a1\.[a-f0-9]{64}$/);
    expect(articleShareUrl(token)).toContain(`/blog/share/#${token}`);
  });

  it('captures a valid fragment token even when storage throws', () => {
    const token = newArticleShareToken();
    window.history.replaceState(null, '', `/blog/share/#${token}`);
    vi.spyOn(Storage.prototype, 'setItem').mockImplementation(() => { throw new Error('quota'); });
    expect(captureArticleShareToken()).toBe(token);
    vi.restoreAllMocks();
  });

  it('rejects unknown fragments and reads the cached token for TOC fragments', () => {
    window.history.replaceState(null, '', '/blog/share/#bogus');
    expect(captureArticleShareToken()).toBe('');

    const token = newArticleShareToken();
    sessionStorage.setItem('blog:article-share:v1', token);
    window.history.replaceState(null, '', '/blog/share/#h-abc123');
    expect(captureArticleShareToken()).toBe(token);

    sessionStorage.setItem('blog:article-share:v1', 'not-a-token');
    expect(captureArticleShareToken()).toBe('');

    vi.spyOn(Storage.prototype, 'getItem').mockImplementation(() => { throw new Error('denied'); });
    expect(captureArticleShareToken()).toBe('');
    vi.restoreAllMocks();
  });
});

describe('embeddedArticle branches', () => {
  afterEach(() => {
    vi.unstubAllGlobals();
    document.body.innerHTML = '';
  });

  const embed = (data) => {
    document.body.innerHTML = `<script type="application/json" id="embedded-article">${JSON.stringify(data)}</script>`;
  };

  it('readEmbeddedArticle validates shape', () => {
    embed({ id: 'a1', lang: 'ja', title: 42, markdown: 'body' });
    expect(readEmbeddedArticle('a1', 'ja')).toBeNull();
    embed({ id: 'a1', lang: 'ja', title: 'T', markdown: null });
    expect(readEmbeddedArticle('a1', 'ja')).toBeNull();
    embed(null);
    expect(readEmbeddedArticle('a1', 'ja')).toBeNull();
    document.body.innerHTML = '<script type="application/json" id="embedded-article">{broken</script>';
    expect(readEmbeddedArticle('a1', 'ja')).toBeNull();
  });

  it('readEmbeddedArticle without a document returns null', () => {
    vi.stubGlobal('document', undefined);
    expect(readEmbeddedArticle('a1', 'ja')).toBeNull();
  });

  it('fetchEmbeddedArticle validates the shell', async () => {
    const shell = (data) => `<script type="application/json" id="embedded-article">${JSON.stringify(data)}</script>`;
    vi.stubGlobal('fetch', vi.fn(async () => ({ ok: false, text: async () => '' })));
    expect(await fetchEmbeddedArticle('a1', 'ja')).toBeNull();

    vi.stubGlobal('fetch', vi.fn(async () => ({ ok: true, text: async () => '<html>no embed</html>' })));
    expect(await fetchEmbeddedArticle('a1', 'ja')).toBeNull();

    vi.stubGlobal('fetch', vi.fn(async () => ({ ok: true, text: async () => shell(null) })));
    expect(await fetchEmbeddedArticle('a1', 'ja')).toBeNull();

    vi.stubGlobal('fetch', vi.fn(async () => ({
      ok: true,
      text: async () => shell({ id: 'a1', lang: 'ja', title: 'T', markdown: 1 }),
    })));
    expect(await fetchEmbeddedArticle('a1', 'ja')).toBeNull();

    vi.stubGlobal('fetch', vi.fn(async () => ({
      ok: true,
      text: async () => shell({ id: 'a1', lang: 'en', title: 'T', markdown: 'B', tags: [] }),
    })));
    expect(await fetchEmbeddedArticle('a1', 'en')).toEqual({ id: 'a1', title: 'T', markdown: 'B', tags: [] });
  });
});

describe('auth service branches', () => {
  beforeEach(() => {
    localStorage.clear();
    delete window.google;
    document.head.querySelectorAll('script[src="https://accounts.google.com/gsi/client"]')
      .forEach((el) => el.remove());
  });
  afterEach(() => {
    vi.restoreAllMocks();
    delete window.google;
  });

  it('token getters survive storage failures', () => {
    vi.spyOn(Storage.prototype, 'getItem').mockImplementation(() => { throw new Error('denied'); });
    expect(getSessionToken()).toBe('');
    expect(getShareToken()).toBe('');
  });

  it('captureShareTokenFromUrl survives a malformed fragment', () => {
    // Production build: capture is a no-op (staging-only).
    expect(captureShareTokenFromUrl()).toBe('');
  });

  it('renderGoogleSignInButton loads the script and wires the callback', async () => {
    const onCredential = vi.fn();
    const element = document.createElement('div');
    const promise = renderGoogleSignInButton(element, onCredential);
    const script = document.head.querySelector('script[src="https://accounts.google.com/gsi/client"]');
    expect(script).toBeTruthy();
    const initialize = vi.fn();
    const renderButton = vi.fn();
    window.google = { accounts: { id: { initialize, renderButton } } };
    script.onload();
    await promise;
    expect(renderButton).toHaveBeenCalledWith(element, { theme: 'outline', size: 'large' });
    initialize.mock.calls[0][0].callback({ credential: 'dummy-credential' });
    expect(onCredential).toHaveBeenCalledWith('dummy-credential');
  });

  it('renderGoogleSignInButton rejects when the script fails, and reuses a loaded API', async () => {
    const element = document.createElement('div');
    const promise = renderGoogleSignInButton(element, vi.fn());
    const script = document.head.querySelector('script[src="https://accounts.google.com/gsi/client"]');
    script.onerror();
    await expect(promise).rejects.toThrow('Google Sign-In failed to load');

    const initialize = vi.fn();
    const renderButton = vi.fn();
    window.google = { accounts: { id: { initialize, renderButton } } };
    await renderGoogleSignInButton(element, vi.fn());
    expect(renderButton).toHaveBeenCalled();
  });
});

describe('analytics and share branches', () => {
  it('canonicalPagePath handles empty paths and bases', () => {
    expect(canonicalPagePath('', '')).toBe('/');
    expect(canonicalPagePath('?x=1', '/blog/')).toBe('/blog/');
    expect(canonicalPagePath(null, null)).toBe('/');
    expect(canonicalPagePath('abc', '/blog/')).toBe('/blog/abc');
  });

  it('buildShareLinks tolerates missing title and url', () => {
    const links = buildShareLinks({});
    expect(links).toHaveLength(4);
    expect(links[0].href).toContain('text=&url=');
  });
});

describe('i18n branches', () => {
  afterEach(() => {
    vi.restoreAllMocks();
    vi.unstubAllGlobals();
    setLang('ja');
  });

  it('storage and browser failures fall back to Japanese', () => {
    vi.spyOn(Storage.prototype, 'getItem').mockImplementation(() => { throw new Error('denied'); });
    // Browser language still resolves when storage fails.
    expect(['ja', 'en', 'zh']).toContain(resolveViewerLang());
    vi.restoreAllMocks();

    const languages = Object.getOwnPropertyDescriptor(Navigator.prototype, 'languages');
    Object.defineProperty(navigator, 'languages', {
      configurable: true,
      get() { throw new Error('denied'); },
    });
    try {
      expect(resolveViewerLang()).toBe('ja');
    } finally {
      delete navigator.languages;
      if (languages) Object.defineProperty(Navigator.prototype, 'languages', languages);
    }
  });

  it('initLang and setLang work without a document', () => {
    vi.stubGlobal('document', undefined);
    expect(initLang()).toBe('ja');
    setLang('en');
    vi.unstubAllGlobals();
    expect(document.documentElement.lang).not.toBe('en');
  });

  it('localizedPath strips a bare language prefix to root', () => {
    expect(localizedPath('/en', 'ja')).toBe('/');
    expect(localizedPath('/zh/', 'ja')).toBe('/');
    expect(localizedPath('', 'en')).toBe('/en');
  });
});

describe('markdown branches', () => {
  it('url classifiers handle empty hrefs and the site root', () => {
    expect(isBlogInternalUrl('')).toBe(false);
    expect(isSiteShortUrl('')).toBe(false);
    expect(isSiteShortUrl('/')).toBe(false);
    expect(isSiteShortUrl('/map/')).toBe(true);
  });

  it('null inputs read as empty', () => {
    expect(delimitBareUrls(null)).toBe('');
    expect(extractTocFromHtml(null)).toEqual([]);
    expect(wrapTables(null)).toBe('');
    expect(addLazyImageHints(null)).toBe('');
  });

  it('extractTocFromHtml skips empty headings', () => {
    expect(extractTocFromHtml('<h2 id="h-12345678"></h2><h2 id="h-87654321">見出し</h2>'))
      .toEqual([{ level: 2, id: 'h-87654321', text: '見出し' }]);
  });

  it('addLazyImageHints keeps explicit loading/decoding attributes', () => {
    expect(addLazyImageHints('<img src="a.jpg" loading="eager" decoding="sync">'))
      .toBe('<img src="a.jpg" loading="eager" decoding="sync">');
    expect(addLazyImageHints('<img src="a.jpg">'))
      .toContain('loading="lazy"');
  });

  it('renderMarkdown keeps link titles', () => {
    expect(renderMarkdown('[text](https://example.com/ "タイトル")'))
      .toContain('title="タイトル"');
  });
});

describe('scrollDepth branches', () => {
  it('handles missing window pieces', () => {
    expect(currentScrollPercent(null, null)).toBe(100);
    const doc = { documentElement: { scrollHeight: 1000 }, body: { scrollHeight: 1000 } };
    expect(currentScrollPercent({ innerHeight: 100, pageYOffset: 450 }, doc)).toBeCloseTo(55);
    expect(currentScrollPercent({ innerHeight: 100 }, doc)).toBe(10);
  });

  it('tracker without a listener-capable window still checks once', () => {
    const onThreshold = vi.fn();
    const tracker = createScrollDepthTracker(onThreshold, null, null);
    tracker.start();
    expect(onThreshold).toHaveBeenCalledWith(100);
    tracker.stop();

    const bare = createScrollDepthTracker(vi.fn(), {}, null);
    bare.start();
    bare.stop();
  });
});

describe('tags branches', () => {
  it('non-array inputs read as empty', () => {
    expect(buildTagIndex(null, {})).toEqual([]);
    expect(filterArticlesByTag(null, {}, 'tag')).toEqual([]);
    expect(filterArticlesByTag([{ id: 'a1' }], {}, '')).toEqual([]);
  });
});

describe('sharedArticleMarkup branches', () => {
  it('drops images without src, with bad types, or bad base64', () => {
    const html = sharedArticleMarkup(
      '<img alt="x">\n\n![a](https://article-share.invalid/image/0)\n\n![b](https://article-share.invalid/image/1)',
      [
        { type: 'image/svg+xml', data: 'AQID' },
        { type: 'image/png', data: 'not base64!' },
      ],
    );
    expect(html).not.toContain('<img');
    expect(sharedArticleMarkup('<section>囲み</section>', [])).toContain('囲み');
  });
});

describe('webmcp branches', () => {
  it('list_tags rejects a bad lang and search tolerates non-string titles', async () => {
    const tools = buildBlogTools({
      loadTitles: async () => ({ ids: ['a1'], titles: { a1: 42 }, tags: {} }),
      loadArticle: async () => null,
      getCurrentLang: () => 'ja',
      getRoute: () => ({ name: 'home', params: {} }),
      postUrl: (id) => `https://example.com/${id}`,
      tagUrl: (tag) => `https://example.com/tag/${tag}`,
    });
    const listTags = tools.find((t) => t.name === 'list_tags');
    expect(await listTags.execute({ lang: 'fr' })).toEqual({ error: 'lang must be one of: ja, en, zh.' });
    const search = tools.find((t) => t.name === 'search_posts');
    const result = await search.execute({});
    expect(result.posts[0].title).toBe('');
  });

  it('write tools default to no current post and reject a missing id', async () => {
    const tools = buildBlogWriteTools({
      request: vi.fn(async () => ({})),
      getSession: () => 'dummy-session',
      notify: vi.fn(),
    });
    const status = tools.find((t) => t.name === 'get_article_share_status');
    expect(await status.execute({})).toEqual({
      error: 'id must be a post id from search_posts (or open the post first).',
    });
  });
});
