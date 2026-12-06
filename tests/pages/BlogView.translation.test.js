import { mount, flushPromises } from '@vue/test-utils';
import { createRouter, createMemoryHistory } from 'vue-router';
import { beforeEach, afterEach, describe, expect, it, vi } from 'vitest';
import BlogView from '../../src/pages/BlogView.vue';
import { applyRouteLang, resolveViewerLang, setLang } from '../../src/services/i18n';

const article = (id, lang) => ({ id, title: lang ? 'Latest translation' : '題名', markdown: lang ? 'New body' : '日本語の原文', tags: [] });
let wrapper;
let router;
let getArticle;

const mountArticle = async lang => {
  await router.push(`/${lang}/a`);
  wrapper = mount(BlogView, { global: { plugins: [router] } });
  await flushPromises();
};

describe('blog article translation status', () => {
  beforeEach(() => {
    localStorage.clear();
    setLang('en');
    getArticle = vi.fn(article);
    vi.stubGlobal('fetch', vi.fn(async url => {
      const params = new URL(url).searchParams;
      const id = params.get('id');
      return {
        ok: true,
        text: async () => '<rss/>',
        json: async () => id ? getArticle(id, params.get('lang')) : { ids: ['b', 'a'], titles: {} },
      };
    }));
    router = createRouter({
      history: createMemoryHistory('/blog/'),
      routes: [{ name: 'post', path: '/:lang(en|zh)?/:id', component: BlogView }],
    });
    router.beforeEach(to => {
      if (!to.params.lang && resolveViewerLang() !== 'ja') return `/${resolveViewerLang()}${to.path}`;
      applyRouteLang(to.params.lang);
    });
  });

  afterEach(() => {
    wrapper?.unmount();
    vi.unstubAllGlobals();
    setLang('ja');
    applyRouteLang('ja');
  });

  it('shows a pending message and lets readers navigate to the Japanese original', async () => {
    getArticle.mockImplementation((id, lang) => ({ ...article(id, null), ...(lang ? { translationStatus: 'pending' } : {}) }));
    await mountArticle('en');
    const banner = wrapper.get('[role="status"]');
    expect(banner.text()).toContain('Translation is not ready yet.');
    expect(wrapper.text()).not.toContain('日本語の原文');
    expect(banner.get('a').attributes('href')).toBe('/blog/a');
    await banner.get('a').trigger('click', { button: 0 });
    await flushPromises();
    expect(router.currentRoute.value.path).toBe('/a');
    expect(wrapper.text()).toContain('日本語の原文');
    expect(wrapper.find('.article-translation-status').exists()).toBe(false);
  });

  it('shows a previous translation with a notice and retries on the next visit', async () => {
    getArticle.mockImplementation((id, lang) => id === 'a'
      ? { ...article(id, lang), markdown: 'Previous body', translationStatus: 'stale' }
      : article(id, lang));
    await mountArticle('en');
    expect(wrapper.get('[role="status"]').text()).toContain('You are reading the previous version.');
    expect(wrapper.text()).toContain('Previous body');
    getArticle.mockImplementation(article);
    await router.push('/en/b');
    await flushPromises();
    await router.push('/en/a');
    await flushPromises();
    expect(wrapper.text()).toContain('New body');
    expect(wrapper.find('.article-translation-status').exists()).toBe(false);
  });

  it('uses the Chinese notice for a Chinese translation that is not ready', async () => {
    getArticle.mockImplementation((id) => ({ ...article(id, null), translationStatus: 'pending' }));
    await mountArticle('zh');
    expect(wrapper.get('[role="status"]').text()).toContain('译文尚未准备好。');
    expect(wrapper.text()).not.toContain('日本語の原文');
  });
});
