import { describe, expect, it, vi, beforeEach } from 'vitest';

vi.mock('../src/services/api', () => ({
  fetchArticle: vi.fn(),
  fetchArticleTitles: vi.fn(),
  fetchStaticTitles: vi.fn(),
}));
vi.mock('../src/services/embeddedArticle', () => ({
  fetchEmbeddedArticle: vi.fn(),
}));

import { blogToolDeps, buildBlogTools } from '../src/webmcpTools';
import { fetchArticle, fetchArticleTitles, fetchStaticTitles } from '../src/services/api';
import { fetchEmbeddedArticle } from '../src/services/embeddedArticle';
import { AuthRequiredError } from '../src/services/auth';

const TITLES = {
  ids: ['p3', 'p2', 'p1'],
  titles: { p3: '中国語レッスン 第3回', p2: 'Vue Router tips', p1: '中国語レッスン 第1回' },
  tags: { p3: ['中国語'], p2: ['技術'], p1: ['中国語', '運営'] },
};

let route;
let currentLang;
function makeTools(overrides = {}) {
  const deps = {
    ...blogToolDeps({
      getCurrentLang: () => currentLang,
      getRoute: () => route,
      origin: 'https://freddiefujiwara.com',
      base: '/blog/',
    }),
    ...overrides,
  };
  return Object.fromEntries(buildBlogTools(deps).map((t) => [t.name, t]));
}

beforeEach(() => {
  vi.clearAllMocks();
  route = { name: 'home', params: {} };
  currentLang = 'ja';
  fetchStaticTitles.mockResolvedValue(TITLES);
  fetchArticleTitles.mockResolvedValue(TITLES);
  fetchEmbeddedArticle.mockResolvedValue(null);
  fetchArticle.mockImplementation(async (id) => ({ id, title: `Title ${id}`, markdown: `# ${id}\n\nbody`, tags: ['技術'] }));
});

describe('blog WebMCP tools', () => {
  it('has four read-only tools; only get_post is marked untrusted', () => {
    const list = buildBlogTools(blogToolDeps({ getCurrentLang: () => 'ja', getRoute: () => ({}), origin: 'x', base: '/' }));
    expect(list.map((t) => t.name)).toEqual(['search_posts', 'get_post', 'list_tags', 'get_current_page']);
    list.forEach((t) => {
      expect(t.annotations.readOnlyHint).toBe(true);
      expect(t.inputSchema.type).toBe('object');
    });
    expect(list.filter((t) => t.annotations.untrustedContentHint).map((t) => t.name)).toEqual(['get_post']);
  });

  it('search_posts lists the newest posts with URLs and filters by words and tag', async () => {
    const t = makeTools();
    const all = await t.search_posts.execute({});
    expect(all.lang).toBe('ja');
    expect(all.total_matches).toBe(3);
    expect(all.posts[0]).toEqual({ id: 'p3', title: '中国語レッスン 第3回', tags: ['中国語'], url: 'https://freddiefujiwara.com/blog/p3' });
    expect((await t.search_posts.execute({ query: 'vue ROUTER' })).posts.map((p) => p.id)).toEqual(['p2']);
    expect((await t.search_posts.execute({ query: 'レッスン', tag: '運営' })).posts.map((p) => p.id)).toEqual(['p1']);
    expect((await t.search_posts.execute({ limit: 1 })).posts).toHaveLength(1);
    expect((await t.search_posts.execute({ limit: 0 })).posts).toHaveLength(1);
    expect((await t.search_posts.execute()).total_matches).toBe(3);
    expect(fetchStaticTitles).toHaveBeenCalledWith('ja');
  });

  it('search_posts limit defaults to 20 and is capped at 100', async () => {
    const ids = Array.from({ length: 150 }, (_, i) => `id${i}`);
    fetchStaticTitles.mockResolvedValue({ ids, titles: Object.fromEntries(ids.map((id) => [id, `T ${id}`])) });
    const t = makeTools();
    expect((await t.search_posts.execute({})).posts).toHaveLength(20);
    expect((await t.search_posts.execute({ limit: 1000 })).posts).toHaveLength(100);
  });

  it('uses the page language by default, honours lang, and falls back to the API', async () => {
    currentLang = 'en';
    fetchStaticTitles.mockResolvedValue(null);
    const t = makeTools();
    const out = await t.search_posts.execute({});
    expect(out.lang).toBe('en');
    expect(fetchArticleTitles).toHaveBeenCalledWith('en');
    expect(out.posts[0].url).toBe('https://freddiefujiwara.com/blog/en/p3');
    expect((await t.search_posts.execute({ lang: 'zh' })).lang).toBe('zh');
    expect((await t.search_posts.execute({ lang: 'fr' })).error).toMatch(/lang must be/);
    currentLang = 'xx';
    expect((await t.list_tags.execute({})).lang).toBe('ja');
  });

  it('returns errors instead of throwing when the list cannot load', async () => {
    fetchStaticTitles.mockResolvedValue(null);
    fetchArticleTitles.mockRejectedValue(new AuthRequiredError());
    const t = makeTools();
    expect(await t.search_posts.execute({})).toEqual({ error: 'Could not load the post list: Sign-in required on this site.' });
    fetchArticleTitles.mockRejectedValue(new Error('offline'));
    expect((await t.list_tags.execute({})).error).toBe('Could not load the post list: offline');
    fetchArticleTitles.mockRejectedValue('boom');
    expect((await t.list_tags.execute({})).error).toMatch(/boom/);
    fetchArticleTitles.mockResolvedValue({ ids: 'bad' });
    expect((await t.search_posts.execute({})).posts).toEqual([]);
  });

  it('get_post prefers the article shell, then the API, and trims long Markdown', async () => {
    fetchEmbeddedArticle.mockResolvedValueOnce({ id: 'p3', title: 'Shell', markdown: 'x'.repeat(600), tags: ['中国語'] });
    const t = makeTools();
    const shell = await t.get_post.execute({ id: 'p3', max_chars: 500 });
    expect(shell).toMatchObject({ id: 'p3', lang: 'ja', title: 'Shell', tags: ['中国語'], url: 'https://freddiefujiwara.com/blog/p3', truncated: true, length: 600 });
    expect(shell.markdown).toHaveLength(501);
    expect(fetchArticle).not.toHaveBeenCalled();

    const api = await t.get_post.execute({ id: 'p2', lang: 'zh' });
    expect(fetchEmbeddedArticle).toHaveBeenLastCalledWith('p2', 'zh');
    expect(fetchArticle).toHaveBeenCalledWith('p2', 'zh');
    expect(api).toMatchObject({ title: 'Title p2', markdown: '# p2\n\nbody', truncated: false, url: 'https://freddiefujiwara.com/blog/zh/p2' });
  });

  it('get_post rejects bad ids and reports missing posts and load errors', async () => {
    const t = makeTools();
    expect((await t.get_post.execute({ id: '../x?o=rss' })).error).toMatch(/post id/);
    expect((await t.get_post.execute({})).error).toMatch(/post id/);
    expect((await t.get_post.execute({ id: 'p1', lang: 'de' })).error).toMatch(/lang/);
    fetchArticle.mockResolvedValueOnce({ error: 'not found' });
    expect((await t.get_post.execute({ id: 'nope' })).error).toBe('No post with id "nope".');
    fetchArticle.mockRejectedValueOnce(new Error('HTTP 500'));
    expect((await t.get_post.execute({ id: 'p1' })).error).toBe('Could not load post "p1": HTTP 500');
    fetchArticle.mockResolvedValueOnce({ markdown: 'hi', title: 7 });
    expect(await t.get_post.execute({ id: 'p1' })).toMatchObject({ title: '', tags: [], markdown: 'hi' });
  });

  it('list_tags counts posts per tag in the tag index order, with tag page URLs', async () => {
    const out = await makeTools().list_tags.execute({});
    expect(out.tags).toEqual([
      { tag: '中国語', count: 2, url: 'https://freddiefujiwara.com/blog/tag/%E4%B8%AD%E5%9B%BD%E8%AA%9E' },
      { tag: '運営', count: 1, url: 'https://freddiefujiwara.com/blog/tag/%E9%81%8B%E5%96%B6' },
      { tag: '技術', count: 1, url: 'https://freddiefujiwara.com/blog/tag/%E6%8A%80%E8%A1%93' },
    ]);
    currentLang = 'en';
    expect((await makeTools().list_tags.execute()).tags[0].url).toBe('https://freddiefujiwara.com/blog/en/tag/%E4%B8%AD%E5%9B%BD%E8%AA%9E');
  });

  it('get_current_page reports the open post, tag page or home', async () => {
    const t = makeTools();
    expect((await t.get_current_page.execute()).page).toBe('home');
    route = { name: 'post', params: { id: 'p2' } };
    expect(await t.get_current_page.execute()).toEqual({ page: 'post', lang: 'ja', id: 'p2', url: 'https://freddiefujiwara.com/blog/p2' });
    route = { name: 'tag', params: { tag: '技術' } };
    currentLang = 'zh';
    expect(await t.get_current_page.execute()).toEqual({ page: 'tag', lang: 'zh', tag: '技術', url: 'https://freddiefujiwara.com/blog/zh/tag/%E6%8A%80%E8%A1%93' });
    route = null;
    expect((await t.get_current_page.execute()).page).toBe('home');
  });

  it('blogToolDeps accepts a base without a trailing slash', () => {
    const deps = blogToolDeps({ getCurrentLang: () => 'ja', getRoute: () => ({}), origin: 'https://h', base: '/blog/staging' });
    expect(deps.postUrl('a b', 'ja')).toBe('https://h/blog/staging/a%20b');
  });
});
