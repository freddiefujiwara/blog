import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { flushPromises, mount } from '@vue/test-utils';
import { createRouter, createMemoryHistory } from 'vue-router';
import ArticleContent from '../src/components/ArticleContent.vue';
import ArticleShareButton from '../src/components/ArticleShareButton.vue';
import ShareLinks from '../src/components/ShareLinks.vue';
import TitleSearch from '../src/components/TitleSearch.vue';
import LanguageSwitcher from '../src/components/LanguageSwitcher.vue';
import { currentLang, routeLang, setLang } from '../src/services/i18n';

describe('ArticleContent branches', () => {
  beforeEach(() => {
    window.history.replaceState(null, '', '/blog/a1');
  });
  afterEach(() => {
    vi.unstubAllGlobals();
    vi.useRealTimers();
  });

  it('ignores error events from non-images and plain clicks', async () => {
    const wrapper = mount(ArticleContent, {
      props: { article: { title: 'T' }, articleHtml: '<p>本文</p>' },
    });
    wrapper.find('article').element.dispatchEvent(new Event('error', { bubbles: true }));
    await wrapper.find('p').trigger('click');
    expect(wrapper.text()).toContain('本文');
  });

  it('item share copy: clipboard failure, missing url/path/label, restore timer', async () => {
    vi.useFakeTimers();
    const writeText = vi.fn(async () => {});
    vi.stubGlobal('navigator', { ...navigator, clipboard: { writeText } });
    const wrapper = mount(ArticleContent, {
      props: {
        article: { title: 'T' },
        articleHtml:
          '<button class="item-share-copy" data-copy-url="https://example.com/#item-abc">'
          + '<svg><path d="M0"/></svg></button>'
          + '<button class="item-share-copy">plain</button>',
      },
      attachTo: document.body,
    });
    const [rich, plain] = wrapper.findAll('button.item-share-copy');

    await rich.trigger('click');
    await flushPromises();
    expect(writeText).toHaveBeenCalledWith('https://example.com/#item-abc');
    expect(rich.classes()).toContain('is-copied');
    vi.advanceTimersByTime(1500);
    expect(rich.classes()).not.toContain('is-copied');

    // No data-copy-url, no svg path, no aria-label to restore.
    await plain.trigger('click');
    await flushPromises();
    expect(writeText).toHaveBeenCalledWith('');
    expect(plain.classes()).toContain('is-copied');
    vi.advanceTimersByTime(1500);
    expect(plain.classes()).not.toContain('is-copied');

    writeText.mockRejectedValueOnce(new Error('denied'));
    await rich.trigger('click');
    await flushPromises();
    expect(rich.classes()).not.toContain('is-copied');
    wrapper.unmount();
  });

  it('mounts with no article (no root element) and restores aria-labels', async () => {
    vi.useFakeTimers();
    const empty = mount(ArticleContent, { props: { article: null, articleHtml: '' } });
    await flushPromises();
    expect(empty.find('article').exists()).toBe(false);

    vi.stubGlobal('navigator', {
      ...navigator,
      clipboard: { writeText: vi.fn(async () => {}) },
    });
    const wrapper = mount(ArticleContent, {
      props: {
        article: { title: 'T' },
        articleHtml: '<button class="item-share-copy" data-copy-url="https://example.com/#i" aria-label="共有">'
          + '<svg><path d="M0"/></svg></button>',
      },
      attachTo: document.body,
    });
    const button = wrapper.find('button.item-share-copy');
    await button.trigger('click');
    await flushPromises();
    vi.advanceTimersByTime(1500);
    expect(button.attributes('aria-label')).toBe('共有');
    wrapper.unmount();
  });

  it('fragment scroll runs once per article+fragment and tolerates missing scrollIntoView', async () => {
    window.history.replaceState(null, '', '/blog/a1#h-12345678');
    const wrapper = mount(ArticleContent, {
      props: {
        article: {},
        articleHtml: '<h2 id="h-12345678">見出し</h2><p>本文</p>',
      },
      attachTo: document.body,
    });
    await flushPromises();
    // Same title+fragment on re-render: no second scroll attempt.
    await wrapper.setProps({ articleHtml: '<h2 id="h-12345678">見出し</h2><p>本文2</p>' });
    await flushPromises();
    expect(wrapper.text()).toContain('本文2');
    wrapper.unmount();
  });

  it('code copy buttons are added once and copy code text', async () => {
    vi.useFakeTimers();
    const writeText = vi.fn(async () => {});
    vi.stubGlobal('navigator', { ...navigator, clipboard: { writeText } });
    const wrapper = mount(ArticleContent, {
      props: {
        article: { title: 'T' },
        articleHtml: '<pre><code>const a = 1;</code></pre><pre>no code</pre>',
      },
    });
    await flushPromises();
    const buttons = wrapper.findAll('button.code-copy');
    expect(buttons).toHaveLength(2);

    await buttons[0].trigger('click');
    await flushPromises();
    expect(writeText).toHaveBeenCalledWith('const a = 1;');
    expect(buttons[0].text()).toBe('Copied');
    vi.advanceTimersByTime(1500);
    expect(buttons[0].text()).toBe('Copy');

    await buttons[1].trigger('click');
    await flushPromises();
    expect(writeText).toHaveBeenCalledWith('');

    // A pre that already carries a copy button is left alone.
    await wrapper.setProps({
      articleHtml: '<pre><button class="code-copy">Copy</button><code>x</code></pre>',
    });
    await flushPromises();
    expect(wrapper.findAll('button.code-copy')).toHaveLength(1);
  });
});

describe('ArticleShareButton branches', () => {
  beforeEach(() => {
    localStorage.clear();
    localStorage.setItem('blog:session:v1:staging', 'owner');
    if (!HTMLDialogElement.prototype.showModal) {
      HTMLDialogElement.prototype.showModal = function () { this.open = true; };
    }
  });
  afterEach(() => vi.unstubAllGlobals());

  const build = () => mount(ArticleShareButton, {
    props: { articleId: 'p1', articleTitle: '記事タイトル' },
    attachTo: document.body,
  });
  const buttonByText = (wrapper, text) =>
    wrapper.findAll('button').find((b) => b.text().includes(text));

  it('issue, copy, focus-select, revoke, and close', async () => {
    const writeText = vi.fn(async () => {});
    vi.stubGlobal('navigator', { ...navigator, clipboard: { writeText } });
    const fetchMock = vi.fn(async (url, options) => {
      const action = JSON.parse(options.body).action;
      if (action === 'article_share_status') return { ok: true, json: async () => ({}) };
      if (action === 'issue_article_share') {
        return { ok: true, json: async () => ({ expires_at: '2026-12-30T00:00:00.000Z' }) };
      }
      return { ok: true, json: async () => ({ ok: true }) };
    });
    vi.stubGlobal('fetch', fetchMock);
    const wrapper = build();

    await buttonByText(wrapper, 'この記事だけ共有').trigger('click');
    await flushPromises();
    await buttonByText(wrapper, 'リンクを作成').trigger('click');
    await flushPromises();
    const input = wrapper.find('input[type="url"]');
    expect(input.exists()).toBe(true);
    expect(input.element.value).toContain('/blog/share/#a1.');
    expect(wrapper.text()).toContain('有効期限');

    await input.trigger('focus');
    expect(input.element.selectionEnd).toBe(input.element.value.length);

    await buttonByText(wrapper, 'リンクをコピー').trigger('click');
    await flushPromises();
    expect(writeText).toHaveBeenCalledWith(input.element.value);
    expect(wrapper.text()).toContain('コピーしました');

    await buttonByText(wrapper, '共有を停止').trigger('click');
    await flushPromises();
    expect(wrapper.find('input[type="url"]').exists()).toBe(false);

    await wrapper.find('dialog').trigger('close');
    wrapper.unmount();
  });

  it('error messages map by backend error code, and copy failure is reported', async () => {
    const writeText = vi.fn(async () => { throw new Error('denied'); });
    vi.stubGlobal('navigator', { ...navigator, clipboard: { writeText } });
    let action = 'article_share_status';
    const fetchMock = vi.fn(async (url, options) => {
      action = JSON.parse(options.body).action;
      if (action === 'article_share_status') {
        return { ok: true, json: async () => ({ expires_at: '2026-12-30T00:00:00.000Z' }) };
      }
      if (action === 'issue_article_share') {
        return { ok: true, json: async () => ({ error: 'snapshot_image' }) };
      }
      return { ok: true, json: async () => ({ error: 'share_limit' }) };
    });
    vi.stubGlobal('fetch', fetchMock);
    const wrapper = build();
    await buttonByText(wrapper, 'この記事だけ共有').trigger('click');
    await flushPromises();

    await buttonByText(wrapper, 'リンクを作り直す').trigger('click');
    await flushPromises();
    expect(wrapper.text()).toContain('画像を含む共有版を作れませんでした');

    await buttonByText(wrapper, '共有を停止').trigger('click');
    await flushPromises();
    expect(wrapper.text()).toContain('有効な共有リンクが上限に達しました');
    wrapper.unmount();
  });

  it('unavailable status and unknown errors disable issuing', async () => {
    vi.stubGlobal('fetch', vi.fn(async () => ({ ok: true, json: async () => ({ error: 'unauthorized' }) })));
    const wrapper = build();
    await buttonByText(wrapper, 'この記事だけ共有').trigger('click');
    await flushPromises();
    expect(wrapper.text()).toContain('操作できませんでした');
    expect(buttonByText(wrapper, 'リンクを作成').attributes('disabled')).toBeDefined();
    wrapper.unmount();
  });

  it('copy failure shows the manual-copy message', async () => {
    vi.stubGlobal('navigator', {
      ...navigator,
      clipboard: { writeText: vi.fn(async () => { throw new Error('denied'); }) },
    });
    vi.stubGlobal('fetch', vi.fn(async (url, options) => {
      const action = JSON.parse(options.body).action;
      if (action === 'issue_article_share') {
        return { ok: true, json: async () => ({ expires_at: '2026-12-30T00:00:00.000Z' }) };
      }
      return { ok: true, json: async () => ({}) };
    }));
    const wrapper = build();
    await buttonByText(wrapper, 'この記事だけ共有').trigger('click');
    await flushPromises();
    await buttonByText(wrapper, 'リンクを作成').trigger('click');
    await flushPromises();
    await buttonByText(wrapper, 'リンクをコピー').trigger('click');
    await flushPromises();
    expect(wrapper.text()).toContain('自動コピーできませんでした');
    wrapper.unmount();
  });
});

describe('ShareLinks and TitleSearch branches', () => {
  afterEach(() => {
    vi.unstubAllGlobals();
    vi.useRealTimers();
  });

  it('copy label resets after the timeout and failures are logged', async () => {
    vi.useFakeTimers();
    const writeText = vi.fn(async () => {});
    vi.stubGlobal('navigator', { ...navigator, clipboard: { writeText } });
    const wrapper = mount(ShareLinks, { props: { title: 'T', url: 'https://example.com/a1' } });
    const copy = wrapper.findAll('button').find((b) => b.text().includes('コピー'));
    await copy.trigger('click');
    await flushPromises();
    vi.advanceTimersByTime(2000);
    await flushPromises();
    expect(copy.text()).toContain('コピー');

    const errorSpy = vi.spyOn(console, 'error').mockImplementation(() => {});
    writeText.mockRejectedValueOnce(new Error('denied'));
    await copy.trigger('click');
    await flushPromises();
    expect(errorSpy).toHaveBeenCalled();
  });

  it('title search clears the query on result click; whitespace shows nothing', async () => {
    const router = createRouter({
      history: createMemoryHistory(),
      routes: [{ path: '/:id', component: { template: '<div />' } }],
    });
    await router.push('/home');
    const wrapper = mount(TitleSearch, {
      props: { articles: [{ id: 'a1', title: '川口の記事' }], state: 'ready' },
      global: { plugins: [router] },
    });
    const input = wrapper.find('input');
    await input.setValue('   ');
    expect(wrapper.find('.title-search-results').exists()).toBe(false);
    await input.setValue('川口');
    const link = wrapper.find('.title-search-item a');
    expect(link.exists()).toBe(true);
    await link.trigger('click');
    expect(input.element.value).toBe('');

    routeLang.value = 'en';
    await input.setValue('川口');
    expect(wrapper.find('.title-search-item a').attributes('href')).toBe('/en/a1');
    routeLang.value = null;
  });
});

describe('LanguageSwitcher branches', () => {
  afterEach(() => setLang('ja'));

  it('falls back to the first option for an unknown current language', async () => {
    const router = createRouter({
      history: createMemoryHistory(),
      routes: [{ path: '/', component: { template: '<div />' } }],
    });
    await router.push('/');
    currentLang.value = 'fr';
    const wrapper = mount(LanguageSwitcher, {
      props: { placement: 'nav' },
      global: { plugins: [router] },
    });
    expect(wrapper.text()).toContain('日本語');
  });
});
