import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { flushPromises, mount, RouterLinkStub } from '@vue/test-utils';
import { createRouter, createMemoryHistory } from 'vue-router';
import BlogView from '../src/pages/BlogView.vue';
import TagView from '../src/pages/TagView.vue';
import { saveCachedList } from '../src/services/listCache';
import { applyRouteLang, setLang } from '../src/services/i18n';

describe('BlogView RSS copy', () => {
  let wrapper;
  let rssText;
  let writeText;

  beforeEach(async () => {
    localStorage.clear();
    setLang('ja');
    applyRouteLang(null);
    rssText = '<rss>本文</rss>';
    writeText = vi.fn(async () => {});
    vi.stubGlobal('navigator', { ...navigator, clipboard: { writeText } });
    vi.stubGlobal('fetch', vi.fn(async (url) => {
      const text = String(url);
      if (text.includes('o=rss')) return { ok: true, text: async () => rssText };
      const params = new URL(text).searchParams;
      return {
        ok: true,
        text: async () => '<html></html>',
        json: async () => (params.get('id')
          ? { id: 'a1', title: '記事1', markdown: '本文', tags: [] }
          : { ids: ['a1'], titles: { a1: '記事1' }, tags: {} }),
      };
    }));
    const router = createRouter({
      history: createMemoryHistory('/blog/'),
      routes: [{ name: 'post', path: '/:id', component: BlogView }],
    });
    await router.push('/a1');
    wrapper = mount(BlogView, { global: { plugins: [router] } });
    await flushPromises();
  });

  afterEach(() => {
    wrapper?.unmount();
    vi.unstubAllGlobals();
    vi.useRealTimers();
  });

  it('does nothing when the RSS body is empty', async () => {
    rssText = '';
    await wrapper.find('a.copy-link').trigger('click');
    await flushPromises();
    expect(writeText).not.toHaveBeenCalled();
  });

  it('copies the RSS body and resets the label', async () => {
    vi.useFakeTimers();
    expect(wrapper.text()).toContain('記事1');
    await wrapper.find('a.copy-link').trigger('click');
    await flushPromises();
    expect(writeText).toHaveBeenCalledWith('<rss>本文</rss>');
    expect(wrapper.find('a.copy-link').text()).toContain('コピー完了');
    vi.advanceTimersByTime(2000);
    await flushPromises();
    expect(wrapper.find('a.copy-link').text()).toBe('コピー');
  });


  it('logs clipboard failures', async () => {
    const errorSpy = vi.spyOn(console, 'error').mockImplementation(() => {});
    writeText.mockRejectedValueOnce(new Error('denied'));
    await wrapper.find('a.copy-link').trigger('click');
    await flushPromises();
    expect(errorSpy).toHaveBeenCalled();
  });
});

describe('TagView branches', () => {
  beforeEach(() => {
    localStorage.clear();
    setLang('ja');
    applyRouteLang(null);
  });
  afterEach(() => vi.unstubAllGlobals());

  it('applies the cached list immediately and survives a failed refresh', async () => {
    saveCachedList({
      ids: ['a2', 'a1'],
      titles: { a2: '記事2', a1: '記事1' },
      tags: { a2: ['運営'], a1: ['運営', '技術'] },
    }, 'ja');
    vi.stubGlobal('fetch', vi.fn(async () => ({ ok: false, status: 404, json: async () => ({}) })));
    const wrapper = mount(TagView, {
      props: { tag: '運営' },
      global: { stubs: { RouterLink: RouterLinkStub } },
    });
    await flushPromises();
    expect(wrapper.findAll('.tag-article-item')).toHaveLength(2);
    expect(wrapper.find('.tag-page-status').exists()).toBe(false);

    await wrapper.setProps({ tag: '技術' });
    await flushPromises();
    expect(wrapper.findAll('.tag-article-item')).toHaveLength(1);
    expect(document.title).toContain('技術');
    wrapper.unmount();
  });
});
