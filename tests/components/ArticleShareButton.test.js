import { mount, flushPromises } from '@vue/test-utils';
import { describe, expect, it, vi, beforeEach, afterEach } from 'vitest';
import ArticleShareButton from '../../src/components/ArticleShareButton.vue';
import { ARTICLE_SHARE_CHANGED_EVENT } from '../../src/webmcpWriteTools';

// The dialog drops a stopped share when a WebMCP tool says so.
describe('ArticleShareButton', () => {
  beforeEach(() => {
    localStorage.setItem('blog:session:v1:staging', 'owner');
    if (!HTMLDialogElement.prototype.showModal) HTMLDialogElement.prototype.showModal = function () { this.open = true; };
    vi.stubGlobal('fetch', vi.fn(async () => ({ ok: true, json: async () => ({ expires_at: '2026-12-26T00:00:00.000Z' }) })));
  });
  afterEach(() => {
    localStorage.clear();
    vi.unstubAllGlobals();
  });

  it('forgets the share of its own post when a tool stopped it, and ignores other posts', async () => {
    const wrapper = mount(ArticleShareButton, { props: { articleId: 'p1', articleTitle: 'T' }, attachTo: document.body });
    await wrapper.find('button').trigger('click');
    await flushPromises();
    const stopButton = () => wrapper.findAll('button').find((b) => b.text() === '共有を停止');
    expect(stopButton()).toBeTruthy();

    window.dispatchEvent(new CustomEvent(ARTICLE_SHARE_CHANGED_EVENT, { detail: { id: 'other', expires_at: null } }));
    await flushPromises();
    expect(stopButton()).toBeTruthy();

    window.dispatchEvent(new CustomEvent(ARTICLE_SHARE_CHANGED_EVENT, { detail: { id: 'p1', expires_at: null } }));
    await flushPromises();
    expect(stopButton()).toBeUndefined();
    expect(wrapper.find('input[type="url"]').exists()).toBe(false);

    wrapper.unmount();
    window.dispatchEvent(new CustomEvent(ARTICLE_SHARE_CHANGED_EVENT, { detail: { id: 'p1', expires_at: null } }));
  });
});
