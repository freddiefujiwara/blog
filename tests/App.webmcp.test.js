import { mount, flushPromises } from '@vue/test-utils';
import { describe, expect, it, vi, beforeEach, afterEach } from 'vitest';
import { createRouter, createMemoryHistory } from 'vue-router';
import App from '../src/App.vue';
import BlogView from '../src/pages/BlogView.vue';
import TagView from '../src/pages/TagView.vue';

// App registers the read-only WebMCP tools on mount and removes
// them on unmount (the same harness as App.test.js).
describe('App WebMCP tools', () => {
  let router;
  let registered;

  beforeEach(async () => {
    localStorage.clear();
    registered = [];
    document.modelContext = { registerTool: (tool, options) => { registered.push({ tool, options }); } };
    vi.stubGlobal('fetch', vi.fn().mockImplementation(async (url) => {
      if (url.includes('?id=')) {
        const id = url.split('?id=')[1].split('&')[0];
        return { ok: true, json: () => Promise.resolve({ id, title: `Title ${id}`, markdown: `Content ${id}`, tags: ['技術'] }) };
      }
      if (url.endsWith('.json')) return { ok: false, json: () => Promise.resolve(null) };
      return {
        ok: true,
        json: () => Promise.resolve({ ids: ['latest-id'], titles: { 'latest-id': '最新記事' }, tags: { 'latest-id': ['技術'] } })
      };
    }));
    router = createRouter({
      history: createMemoryHistory('/blog/'),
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
  });

  it('registers the four tools, answers from the blog data, and aborts on unmount', async () => {
    const wrapper = mount(App, { global: { plugins: [router] } });
    await flushPromises();
    const tools = Object.fromEntries(registered.map((r) => [r.tool.name, r.tool]));
    expect(Object.keys(tools)).toEqual(['search_posts', 'get_post', 'list_tags', 'get_current_page']);

    const found = await tools.search_posts.execute({ query: '最新' });
    expect(found.posts.map((p) => p.id)).toEqual(['latest-id']);
    expect(found.posts[0].url).toBe(`${window.location.origin}/blog/latest-id`);
    expect((await tools.list_tags.execute({})).tags.map((t) => t.tag)).toEqual(['技術']);
    expect(await tools.get_current_page.execute()).toMatchObject({ page: 'post', id: 'latest-id', lang: 'ja' });
    expect((await tools.get_post.execute({ id: 'latest-id' })).markdown).toBe('Content latest-id');

    const signal = registered[0].options.signal;
    expect(signal.aborted).toBe(false);
    wrapper.unmount();
    expect(signal.aborted).toBe(true);
  });
});
