import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { flushPromises, mount } from '@vue/test-utils';
import { createRouter, createMemoryHistory } from 'vue-router';
import App from '../src/App.vue';
import BlogView from '../src/pages/BlogView.vue';
import TagView from '../src/pages/TagView.vue';
import * as api from '../src/services/api';
import { AuthRequiredError, exchangeSession, renderGoogleSignInButton } from '../src/services/auth';
import { applyRouteLang, MESSAGES, setLang, t } from '../src/services/i18n';
import { saveCachedList } from '../src/services/listCache';

vi.mock('../src/staging-banner.js', async (importOriginal) => ({
  ...(await importOriginal()),
  isStagingBuild: vi.fn(() => true),
}));
vi.mock('../src/services/auth', async (importOriginal) => ({
  ...(await importOriginal()),
  renderGoogleSignInButton: vi.fn(async () => {}),
  exchangeSession: vi.fn(async () => {}),
}));
vi.mock('../src/services/api', async (importOriginal) => ({
  ...(await importOriginal()),
  fetchArticleTitles: vi.fn(),
  fetchArticle: vi.fn(async (id) => ({ id, title: `記事 ${id}`, markdown: '本文', tags: [] })),
  fetchStaticTitles: vi.fn(async () => null),
}));

describe('App branches', () => {
  let router;
  let wrapper;
  let shareSeq = 0;

  const buildRouter = async (path = '/') => {
    router = createRouter({
      history: createMemoryHistory('/blog/staging/'),
      routes: [
        { path: '/', component: BlogView },
        { path: '/tag/:tag', name: 'tag', component: TagView, props: true },
        { path: '/:id', name: 'post', component: BlogView, props: true },
      ],
    });
    await router.push(path);
    await router.isReady();
    return router;
  };

  beforeEach(() => {
    vi.clearAllMocks();
    localStorage.clear();
    setLang('ja');
    applyRouteLang(null);
    document.title = MESSAGES.ja.siteTitle;
    api.fetchArticleTitles.mockResolvedValue({ ids: ['a1'], titles: { a1: '記事 a1' }, tags: {} });
    vi.mocked(renderGoogleSignInButton).mockResolvedValue(undefined);
    vi.mocked(exchangeSession).mockResolvedValue(undefined);
    vi.stubGlobal('fetch', vi.fn(async (url, options) => {
      const text = String(url);
      if (options?.method === 'POST') return { ok: true, json: async () => ({ ok: true }) };
      if (text.includes('action=issue_share')) {
        return {
          ok: true,
          json: async () => ({
            share_token: `dummy-share-${++shareSeq}`,
            expires_at: Date.now() + 30 * 24 * 60 * 60 * 1000,
          }),
        };
      }
      return { ok: true, text: async () => '<rss/>', json: async () => ({}) };
    }));
  });

  afterEach(() => {
    wrapper?.unmount();
    wrapper = null;
    vi.unstubAllGlobals();
    delete document.modelContext;
    setLang('ja');
    applyRouteLang(null);
  });

  it('nav clicks track, translated home/hero links, site title follows language', async () => {
    applyRouteLang('en');
    api.fetchArticleTitles.mockRejectedValue(new Error('offline'));
    await buildRouter('/tag/x');
    wrapper = mount(App, { global: { plugins: [router] } });
    await flushPromises();

    const navLinks = wrapper.findAll('.site-nav ul a');
    expect(navLinks).toHaveLength(6);
    for (const link of navLinks) {
      link.element.addEventListener('click', (e) => e.preventDefault());
      await link.trigger('click');
    }
    expect(wrapper.find('.site-nav a.active').attributes('href')).toBe('/blog/en/');
    // No latest article known: hero falls back to the language home.
    expect(wrapper.find('.hero-link').attributes('href')).toBe('/blog/staging/en');

    await router.push('/');
    await flushPromises();
    document.title = MESSAGES.ja.siteTitle;
    setLang('zh');
    await flushPromises();
    expect(document.title).toBe(MESSAGES.zh.siteTitle);
    document.title = '記事タイトル';
    setLang('en');
    await flushPromises();
    expect(document.title).toBe('記事タイトル');
  });

  it('latest article path carries the route language prefix', async () => {
    applyRouteLang('en');
    await buildRouter('/tag/x');
    wrapper = mount(App, { global: { plugins: [router] } });
    await flushPromises();
    expect(wrapper.find('.hero-link').attributes('href')).toBe('/blog/staging/en/a1');
  });



  it('sign-in flow: exchange success closes the gate, failure shows the error', async () => {
    let credentialCallback;
    vi.mocked(renderGoogleSignInButton).mockImplementation(async (el, cb) => { credentialCallback = cb; });
    api.fetchArticleTitles
      .mockRejectedValueOnce(new AuthRequiredError())
      .mockResolvedValue({ ids: ['a1'], titles: { a1: '記事 a1' }, tags: {} });
    await buildRouter('/');
    wrapper = mount(App, { global: { plugins: [router] } });
    await flushPromises();
    expect(wrapper.find('.login-gate').exists()).toBe(true);

    vi.mocked(exchangeSession).mockRejectedValueOnce(new Error('bad credential'));
    await credentialCallback('dummy-credential');
    await flushPromises();
    expect(wrapper.find('.login-error').text()).toBe(t('signInFailed'));

    await credentialCallback('dummy-credential');
    await flushPromises();
    expect(wrapper.find('.login-gate').exists()).toBe(false);
    expect(wrapper.find('.layout').exists()).toBe(true);
  });

  it('sign-in button render failure shows the error', async () => {
    vi.mocked(renderGoogleSignInButton).mockRejectedValue(new Error('script failed'));
    api.fetchArticleTitles.mockRejectedValue(new AuthRequiredError());
    await buildRouter('/');
    wrapper = mount(App, { global: { plugins: [router] } });
    await flushPromises();
    expect(wrapper.find('.login-error').text()).toBe(t('signInFailed'));
  });

  it('share issuer: issue (zh expiry), copy paths, failure, and the reissue race', async () => {
    localStorage.setItem('blog:session:v1:staging', 'owner');
    setLang('zh');
    const writeText = vi.fn(async () => {});
    vi.stubGlobal('navigator', { ...navigator, clipboard: { writeText } });
    await buildRouter('/');
    wrapper = mount(App, { global: { plugins: [router] } });
    await flushPromises();

    const issueButton = () => wrapper.find('.share-admin .share-admin-button');
    await issueButton().trigger('click');
    await flushPromises();
    const input = wrapper.find('.share-admin-url');
    expect(input.exists()).toBe(true);
    await input.trigger('focus');
    expect(input.element.selectionEnd).toBe(input.element.value.length);

    const copyButton = () => wrapper.findAll('.share-admin .share-admin-button')[1];
    await copyButton().trigger('click');
    await flushPromises();
    expect(wrapper.text()).toContain(t('shareLinkCopied'));

    // Clipboard denied, execCommand fallback succeeds.
    writeText.mockRejectedValueOnce(new Error('denied'));
    document.execCommand = vi.fn(() => true);
    await copyButton().trigger('click');
    await flushPromises();
    expect(wrapper.text()).toContain(t('shareLinkCopied'));

    // Both denied: manual-copy message.
    writeText.mockRejectedValueOnce(new Error('denied'));
    document.execCommand = vi.fn(() => { throw new Error('no'); });
    await copyButton().trigger('click');
    await flushPromises();
    expect(wrapper.text()).toContain(t('shareLinkCopyFailed'));
    delete document.execCommand;

    // Race: copy pending while a reissue replaces the URL.
    let resolveCopy;
    writeText.mockImplementationOnce(() => new Promise((resolve) => { resolveCopy = resolve; }));
    const copyPromise = copyButton().trigger('click');
    await flushPromises();
    await issueButton().trigger('click');
    await flushPromises();
    resolveCopy();
    await copyPromise;
    await flushPromises();
    expect(wrapper.text()).not.toContain(t('shareLinkCopied'));
  });

  it('share issue failure shows the error', async () => {
    localStorage.setItem('blog:session:v1:staging', 'owner');
    vi.stubGlobal('fetch', vi.fn(async () => ({ ok: true, json: async () => ({ error: 'unauthorized' }) })));
    await buildRouter('/');
    wrapper = mount(App, { global: { plugins: [router] } });
    await flushPromises();
    await wrapper.find('.share-admin .share-admin-button').trigger('click');
    await flushPromises();
    expect(wrapper.text()).toContain(t('shareIssueFailed'));
  });

  it('webmcp write tools default to the open post only on post routes', async () => {
    const registered = [];
    document.modelContext = { registerTool: (tool) => { registered.push(tool); } };
    localStorage.setItem('blog:session:v1:staging', 'owner');
    await buildRouter('/a1');
    wrapper = mount(App, { global: { plugins: [router] } });
    await flushPromises();
    const status = registered.find((tool) => tool.name === 'get_article_share_status');
    expect(await status.execute({})).toMatchObject({ id: 'a1' });

    await router.push('/tag/x');
    await flushPromises();
    expect((await status.execute({})).error).toMatch(/id must be/);
  });

  it('unmount without WebMCP support is quiet', async () => {
    await buildRouter('/');
    wrapper = mount(App, { global: { plugins: [router] } });
    await flushPromises();
    wrapper.unmount();
    wrapper = null;
  });
});
