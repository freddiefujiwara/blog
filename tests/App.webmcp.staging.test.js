import { mount, flushPromises } from '@vue/test-utils';
import { describe, expect, it, vi, beforeEach, afterEach } from 'vitest';
import { createRouter, createMemoryHistory } from 'vue-router';
import App from '../src/App.vue';
import BlogView from '../src/pages/BlogView.vue';
import TagView from '../src/pages/TagView.vue';

// On staging builds App also registers the owner's share tools; they
// default to the open post and answer only while signed in.
vi.mock('../src/staging-banner.js', async (importOriginal) => ({
  ...(await importOriginal()),
  isStagingBuild: vi.fn(() => true),
}));

describe('App WebMCP tools on staging', () => {
  let router;
  let registered;
  let posts;

  beforeEach(async () => {
    localStorage.clear();
    registered = [];
    posts = [];
    document.modelContext = { registerTool: (tool) => { registered.push(tool); } };
    vi.stubGlobal('fetch', vi.fn().mockImplementation(async (url, options) => {
      if (options && options.method === 'POST') {
        posts.push(JSON.parse(options.body));
        return { ok: true, json: () => Promise.resolve({ ok: true }) };
      }
      if (url.endsWith('.json')) return { ok: false, json: () => Promise.resolve(null) };
      if (url.includes('?id=')) return { ok: true, json: () => Promise.resolve({ id: 'latest-id', title: 'T', markdown: 'M', tags: [] }) };
      return { ok: true, json: () => Promise.resolve({ ids: ['latest-id'], titles: { 'latest-id': 'T' }, tags: {} }) };
    }));
    router = createRouter({
      history: createMemoryHistory('/blog/staging/'),
      routes: [
        { path: '/', component: BlogView },
        { path: '/tag/:tag', name: 'tag', component: TagView, props: true },
        { path: '/:id', name: 'post', component: BlogView, props: true },
      ],
    });
    await router.push('/latest-id');
    await router.isReady();
  });

  afterEach(() => {
    vi.unstubAllGlobals();
    delete document.modelContext;
    localStorage.clear();
  });

  it('adds the owner tools, which act on the open post only while signed in', async () => {
    const wrapper = mount(App, { global: { plugins: [router] } });
    await flushPromises();
    const tools = Object.fromEntries(registered.map((t) => [t.name, t]));
    expect(Object.keys(tools)).toEqual([
      'search_posts', 'get_post', 'list_tags', 'get_current_page', 'get_article_share_status', 'stop_article_share',
    ]);
    expect((await tools.stop_article_share.execute({})).error).toMatch(/Not signed in/);
    expect(posts).toEqual([]);
    localStorage.setItem('blog:session:v1:staging', 'owner');
    expect(await tools.stop_article_share.execute({})).toEqual({ ok: true, id: 'latest-id', shared: false });
    expect(posts).toEqual([{ action: 'revoke_article_share', id: 'latest-id', session_token: 'owner' }]);
    wrapper.unmount();
  });
});
