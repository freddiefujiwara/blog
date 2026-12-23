import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { flushPromises, mount } from '@vue/test-utils';
import SharedArticle from '../../src/pages/SharedArticle.vue';
import { newArticleShareToken } from '../../src/services/articleShare';

describe('SharedArticle', () => {
  beforeEach(() => {
    localStorage.clear();
    sessionStorage.clear();
    Element.prototype.scrollIntoView = vi.fn();
  });
  afterEach(() => vi.unstubAllGlobals());

  const withToken = () => {
    const token = newArticleShareToken();
    window.history.replaceState(null, '', `/blog/share/#${token}`);
    return token;
  };

  it('renders a shared article without a TOC marker', async () => {
    withToken();
    vi.stubGlobal('fetch', vi.fn(async () => ({
      ok: true,
      json: async () => ({ title: '共有記事', markdown: '## 見出し\n\n本文です。', images: [] }),
    })));
    const wrapper = mount(SharedArticle, { attachTo: document.body });
    await flushPromises();
    expect(wrapper.find('h1').text()).toBe('共有記事');
    expect(wrapper.text()).toContain('本文です。');
    wrapper.unmount();
  });

  it('renders segments around the TOC marker and scrolls to the fragment', async () => {
    const token = withToken();
    sessionStorage.setItem('blog:article-share:v1', token);
    window.history.replaceState(null, '', '/blog/share/#h-12345678');
    vi.stubGlobal('fetch', vi.fn(async () => ({
      ok: true,
      json: async () => ({
        title: '共有記事',
        markdown: '前文。\n\n[[目次]]\n\n## 見出し {#h-12345678}\n\n本文です。',
        images: [],
      }),
    })));
    const wrapper = mount(SharedArticle, { attachTo: document.body });
    await flushPromises();
    expect(wrapper.text()).toContain('前文。');
    expect(wrapper.text()).toContain('本文です。');
    wrapper.unmount();
  });

  it('is unavailable without a token, on bad payloads, and on fetch failure', async () => {
    window.history.replaceState(null, '', '/blog/share/');
    let wrapper = mount(SharedArticle);
    await flushPromises();
    expect(wrapper.text()).toContain('この共有リンクは開けません。');
    wrapper.unmount();

    withToken();
    vi.stubGlobal('fetch', vi.fn(async () => ({
      ok: true,
      json: async () => ({ title: 42, markdown: 'x', images: [] }),
    })));
    wrapper = mount(SharedArticle);
    await flushPromises();
    expect(wrapper.text()).toContain('この共有リンクは開けません。');
    wrapper.unmount();

    withToken();
    vi.stubGlobal('fetch', vi.fn(async () => { throw new Error('offline'); }));
    wrapper = mount(SharedArticle);
    await flushPromises();
    expect(wrapper.text()).toContain('この共有リンクは開けません。');
    wrapper.unmount();
  });

  it('revalidates on a persisted pageshow only', async () => {
    withToken();
    const fetchMock = vi.fn(async () => ({
      ok: true,
      json: async () => ({ title: '共有記事', markdown: '本文。', images: [] }),
    }));
    vi.stubGlobal('fetch', fetchMock);
    const wrapper = mount(SharedArticle);
    await flushPromises();
    expect(fetchMock).toHaveBeenCalledTimes(1);

    window.dispatchEvent(new PageTransitionEvent('pageshow', { persisted: false }));
    await flushPromises();
    expect(fetchMock).toHaveBeenCalledTimes(1);

    window.dispatchEvent(new PageTransitionEvent('pageshow', { persisted: true }));
    await flushPromises();
    expect(fetchMock).toHaveBeenCalledTimes(2);
    wrapper.unmount();

    window.dispatchEvent(new PageTransitionEvent('pageshow', { persisted: true }));
    await flushPromises();
    expect(fetchMock).toHaveBeenCalledTimes(2);
  });
});
