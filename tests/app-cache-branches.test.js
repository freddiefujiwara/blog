import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { flushPromises, mount } from '@vue/test-utils';
import { createRouter, createMemoryHistory } from 'vue-router';
import App from '../src/App.vue';
import BlogView from '../src/pages/BlogView.vue';
import TagView from '../src/pages/TagView.vue';
import * as api from '../src/services/api';
import { applyRouteLang, setLang } from '../src/services/i18n';
import { saveCachedList } from '../src/services/listCache';

vi.mock('../src/services/api', async (importOriginal) => ({
  ...(await importOriginal()),
  fetchArticleTitles: vi.fn(),
  fetchArticle: vi.fn(async (id) => ({ id, title: `記事 ${id}`, markdown: '本文', tags: [] })),
  fetchStaticTitles: vi.fn(async () => null),
}));

describe('App cached-list branches (production)', () => {
  let wrapper;

  const mountApp = async () => {
    const router = createRouter({
      history: createMemoryHistory('/blog/'),
      routes: [
        { path: '/', component: BlogView },
        { path: '/tag/:tag', name: 'tag', component: TagView, props: true },
        { path: '/:id', name: 'post', component: BlogView, props: true },
      ],
    });
    await router.push('/');
    await router.isReady();
    wrapper = mount(App, { global: { plugins: [router] } });
    await flushPromises();
    return wrapper;
  };

  beforeEach(() => {
    vi.clearAllMocks();
    localStorage.clear();
    setLang('ja');
    applyRouteLang(null);
    vi.stubGlobal('fetch', vi.fn(async () => ({
      ok: true, text: async () => '<rss/>', json: async () => ({}),
    })));
  });

  afterEach(() => {
    wrapper?.unmount();
    wrapper = null;
    vi.unstubAllGlobals();
    applyRouteLang(null);
  });

  it('cached ids without titles keep search loading until the fetch lands', async () => {
    saveCachedList({ ids: ['a1'], titles: {} }, 'ja');
    let resolveTitles;
    api.fetchArticleTitles.mockImplementation(() => new Promise((resolve) => { resolveTitles = resolve; }));
    await mountApp();
    resolveTitles({ ids: [], titles: {}, tags: {} });
    await flushPromises();
    expect(wrapper.find('.hero-link').attributes('href')).toContain('a1');
  });

  it('fetch failure with primed articles keeps search ready; routeLang reloads titles', async () => {
    saveCachedList({ ids: ['a1'], titles: { a1: '記事 a1' } }, 'ja');
    api.fetchArticleTitles.mockRejectedValue(new Error('offline'));
    await mountApp();
    const input = wrapper.find('.title-search-input');
    await input.setValue('記事');
    expect(wrapper.find('.title-search-item').exists()).toBe(true);

    api.fetchArticleTitles.mockResolvedValue({ ids: ['b1'], titles: { b1: 'Article b1' }, tags: {} });
    applyRouteLang('en');
    await flushPromises();
    expect(api.fetchArticleTitles).toHaveBeenCalledWith('en');
  });
});
