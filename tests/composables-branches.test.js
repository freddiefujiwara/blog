import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { defineComponent, reactive } from 'vue';
import { flushPromises, mount } from '@vue/test-utils';
import * as api from '../src/services/api';
import * as embedded from '../src/services/embeddedArticle';
import { useArticleContent } from '../src/composables/useArticleContent';
import { useArticleList } from '../src/composables/useArticleList';
import { useBlog } from '../src/composables/useBlog';
import { saveCachedList } from '../src/services/listCache';
import { applyRouteLang } from '../src/services/i18n';

vi.mock('../src/services/api');
vi.mock('../src/services/embeddedArticle', () => ({
  readEmbeddedArticle: vi.fn(() => null),
  fetchEmbeddedArticle: vi.fn(async () => null),
}));

let mockRoute = reactive({ path: '/blog', params: {} });
vi.mock('vue-router', () => ({
  useRoute: () => mockRoute,
  useRouter: () => ({ replace: vi.fn() }),
}));

describe('useArticleContent branches', () => {
  beforeEach(() => {
    vi.clearAllMocks();
    embedded.readEmbeddedArticle.mockReturnValue(null);
    embedded.fetchEmbeddedArticle.mockResolvedValue(null);
    document.title = '元のタイトル';
  });

  it('adoptArticle without a title keeps document.title', () => {
    const c = useArticleContent();
    c.adoptArticle('ja', 'a1', { markdown: '本文' });
    expect(document.title).toBe('元のタイトル');
    expect(c.currentId.value).toBe('a1');
  });

  it('revalidateArticle: null, error, not-displaying, changed, same, pending, failure', async () => {
    const c = useArticleContent();
    const shown = { id: 'a1', title: '旧', markdown: '旧本文' };
    c.adoptArticle('ja', 'a1', shown);

    api.fetchArticle.mockResolvedValueOnce(null);
    c.revalidateArticle('a1', 'ja', shown);
    await flushPromises();
    expect(c.article.value.title).toBe('旧');

    api.fetchArticle.mockResolvedValueOnce({ error: 'nope' });
    c.revalidateArticle('a1', 'ja', shown);
    await flushPromises();

    api.fetchArticle.mockResolvedValueOnce({ id: 'a2', title: '別', markdown: '別本文' });
    c.revalidateArticle('a2', 'ja', shown);
    await flushPromises();
    expect(c.article.value.title).toBe('旧');

    api.fetchArticle.mockResolvedValueOnce({ id: 'a1', title: '新', markdown: '新本文' });
    c.revalidateArticle('a1', 'ja', shown);
    await flushPromises();
    expect(c.article.value.title).toBe('新');

    const current = c.article.value;
    api.fetchArticle.mockResolvedValueOnce({ ...current });
    c.revalidateArticle('a1', 'ja', current);
    await flushPromises();

    api.fetchArticle.mockResolvedValueOnce({ ...current, translationStatus: 'pending' });
    c.revalidateArticle('a1', 'ja', current);
    await flushPromises();

    api.fetchArticle.mockRejectedValueOnce(new Error('offline'));
    c.revalidateArticle('a1', 'ja', current);
    await flushPromises();
    expect(c.article.value.title).toBe('新');
  });

  it('getArticle uses the embedded body and revalidates', async () => {
    const c = useArticleContent();
    embedded.readEmbeddedArticle.mockReturnValue({ id: 'a1', title: '埋め込み', markdown: '本文' });
    api.fetchArticle.mockResolvedValue({ id: 'a1', title: '埋め込み', markdown: '本文' });
    await c.getArticle('a1', 'ja');
    await flushPromises();
    expect(c.article.value.title).toBe('埋め込み');
  });

  it('getArticle consumes a pending fetch, and falls through on its failure', async () => {
    const c = useArticleContent();
    embedded.fetchEmbeddedArticle
      .mockResolvedValueOnce({ id: 'a1', title: '先行', markdown: '本文' })
      .mockResolvedValue(null);
    c.startArticleFetch('a1', 'ja');
    await c.getArticle('a1', 'ja');
    expect(c.article.value.title).toBe('先行');

    const c2 = useArticleContent();
    embedded.fetchEmbeddedArticle.mockResolvedValue(null);
    api.fetchArticle
      .mockRejectedValueOnce(new Error('offline'))
      .mockResolvedValueOnce({ id: 'a2', title: '再取得', markdown: '本文' });
    c2.startArticleFetch('a2', 'ja');
    await c2.getArticle('a2', 'ja');
    expect(c2.article.value.title).toBe('再取得');
  });

  it('refreshDisplayedArticleFromCache swaps in the cached copy', () => {
    const c = useArticleContent();
    c.adoptArticle('ja', 'a1', { id: 'a1', title: 'キャッシュ', markdown: '本文' });
    c.adoptArticle('ja', 'a1', {
      id: 'a1', title: '表示中', markdown: '本文', translationStatus: 'pending',
    });
    c.refreshDisplayedArticleFromCache('ja');
    expect(c.article.value.title).toBe('キャッシュ');
    expect(document.title).toBe('キャッシュ');

    const c2 = useArticleContent();
    c2.adoptArticle('ja', 'a1', { id: 'a1', title: '', markdown: '本文' });
    c2.article.value = { id: 'a1', title: '表示中', markdown: '本文' };
    document.title = '表示中';
    c2.refreshDisplayedArticleFromCache('ja');
    expect(c2.article.value.title).toBe('');
    expect(document.title).toBe('表示中');
  });

  it('takeStartedArticle without a pending fetch is null', async () => {
    const c = useArticleContent();
    expect(await c.takeStartedArticle('a9', 'ja')).toBeNull();
  });
});

describe('useArticleList branches', () => {
  beforeEach(() => {
    vi.clearAllMocks();
    localStorage.clear();
  });

  it('getArticleList returns the primed cache without fetching', async () => {
    saveCachedList({ ids: ['a1', 'a2'], titles: { a1: '記事1' } }, 'ja');
    api.fetchArticleTitles.mockResolvedValue({ ids: ['a1', 'a2'], titles: { a1: '記事1' } });
    const list = useArticleList(vi.fn());
    expect(await list.getArticleList('ja')).toEqual(['a1', 'a2']);
    await flushPromises();
  });

  it('a second refresh while one is in flight is skipped', async () => {
    saveCachedList({ ids: ['a1'], titles: {} }, 'ja');
    saveCachedList({ ids: ['b1'], titles: {} }, 'en');
    let resolveTitles;
    api.fetchArticleTitles.mockImplementation(() => new Promise((resolve) => { resolveTitles = resolve; }));
    const onRefresh = vi.fn();
    const list = useArticleList(onRefresh);
    expect(list.primeListFromCache('ja')).toBe(true);
    expect(list.primeListFromCache('en')).toBe(true);
    resolveTitles({ ids: ['a1'], titles: {} });
    await flushPromises();
    expect(onRefresh).toHaveBeenCalledTimes(1);
  });
});

describe('useBlog branches', () => {
  const TestComponent = defineComponent({
    setup() { return { ...useBlog() }; },
    template: '<div></div>',
  });
  let wrapper;

  beforeEach(() => {
    vi.clearAllMocks();
    localStorage.clear();
    embedded.readEmbeddedArticle.mockReturnValue(null);
    embedded.fetchEmbeddedArticle.mockResolvedValue(null);
    mockRoute = reactive({ path: '/blog', params: {} });
    applyRouteLang(null);
    document.title = '';
  });

  afterEach(() => {
    wrapper?.unmount();
    wrapper = null;
    applyRouteLang(null);
  });

  it('deep link with an embedded body shows it before the list arrives', async () => {
    mockRoute.path = '/a1';
    mockRoute.params = { id: 'a1' };
    embedded.readEmbeddedArticle.mockReturnValue({ id: 'a1', title: '埋め込み記事', markdown: '本文' });
    api.fetchArticleTitles.mockResolvedValue({ ids: ['a1', 'a2'], titles: { a1: '埋め込み記事' } });
    api.fetchArticle.mockResolvedValue({ id: 'a1', title: '埋め込み記事', markdown: '本文' });
    wrapper = mount(TestComponent);
    await flushPromises();
    expect(wrapper.vm.article.title).toBe('埋め込み記事');
  });

  it('embedded and early articles survive a failed list fetch', async () => {
    mockRoute.path = '/a1';
    mockRoute.params = { id: 'a1' };
    embedded.readEmbeddedArticle.mockReturnValue({ id: 'a1', title: '埋め込み記事', markdown: '本文' });
    api.fetchArticleTitles.mockRejectedValue(new Error('offline'));
    api.fetchArticle.mockResolvedValue({ id: 'a1', title: '埋め込み記事', markdown: '本文' });
    wrapper = mount(TestComponent);
    await flushPromises();
    expect(wrapper.vm.article.title).toBe('埋め込み記事');
    wrapper.unmount();

    embedded.readEmbeddedArticle.mockReturnValue(null);
    api.fetchArticle.mockResolvedValue({ id: 'a1', title: '先行記事', markdown: '本文' });
    wrapper = mount(TestComponent);
    await flushPromises();
    expect(wrapper.vm.article.title).toBe('先行記事');
  });

  it('article without an id renders with the current id; no rAF still reports', async () => {
    const raf = window.requestAnimationFrame;
    Object.defineProperty(window, 'requestAnimationFrame', { value: undefined, configurable: true });
    try {
      api.fetchArticleTitles.mockResolvedValue({ ids: ['a1'], titles: { a1: '記事1' } });
      api.fetchArticle.mockResolvedValue({ title: '記事1', markdown: '本文 [x](#item-abc)' });
      wrapper = mount(TestComponent);
      await flushPromises();
      expect(wrapper.vm.article.title).toBe('記事1');
      expect(wrapper.vm.articleHtml).toContain('本文');
    } finally {
      Object.defineProperty(window, 'requestAnimationFrame', { value: raf, configurable: true });
    }
  });

  it('a list refresh for another language does not touch the displayed article', async () => {
    applyRouteLang('en');
    mockRoute.path = '/en';
    mockRoute.params = { lang: 'en' };
    saveCachedList({ ids: ['a1'], titles: { a1: 'Article 1' } }, 'en');
    let resolveTitles;
    api.fetchArticleTitles.mockImplementation(() => new Promise((resolve) => { resolveTitles = resolve; }));
    api.fetchArticle.mockResolvedValue({ id: 'a1', title: 'Article 1', markdown: 'Body' });
    wrapper = mount(TestComponent);
    await flushPromises();
    applyRouteLang(null);
    resolveTitles({ ids: ['a1'], titles: { a1: 'Article 1' } });
    await flushPromises();
    expect(wrapper.vm.article.title).toBe('Article 1');
  });
});
