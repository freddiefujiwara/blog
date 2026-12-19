import { describe, expect, it, vi, beforeEach, afterEach } from 'vitest';
import { ARTICLE_SHARE_CHANGED_EVENT, buildBlogWriteTools } from '../src/webmcpWriteTools';

// No network: every request goes through the injected `request` mock.
let session;
let request;
let notify;
function makeTools(overrides = {}) {
  const list = buildBlogWriteTools({
    request,
    getSession: () => session,
    getCurrentPostId: () => 'open-post',
    notify,
    ...overrides,
  });
  return Object.fromEntries(list.map((t) => [t.name, t]));
}

beforeEach(() => {
  session = 'sess-1';
  request = vi.fn(async (action) => (action === 'article_share_status' ? { expires_at: '2026-12-26T00:00:00.000Z' } : { ok: true }));
  notify = vi.fn();
});

describe('blog WebMCP owner tools', () => {
  it('has a status read and a destructive stop tool', () => {
    const list = buildBlogWriteTools({ request, getSession: () => '', notify });
    expect(list.map((t) => t.name)).toEqual(['get_article_share_status', 'stop_article_share']);
    expect(list[0].annotations).toEqual({ readOnlyHint: true });
    expect(list[1].annotations).toEqual({ readOnlyHint: false, destructiveHint: true });
    list.forEach((t) => expect(t.inputSchema.type).toBe('object'));
  });

  it('does nothing when not signed in as the owner', async () => {
    session = '';
    const t = makeTools();
    expect((await t.stop_article_share.execute({ id: 'p1' })).error).toMatch(/Not signed in/);
    expect((await t.get_article_share_status.execute({ id: 'p1' })).error).toMatch(/Not signed in/);
    const throwing = makeTools({ getSession: () => { throw new Error('storage'); } });
    expect((await throwing.stop_article_share.execute({ id: 'p1' })).error).toMatch(/Not signed in/);
    expect(request).not.toHaveBeenCalled();
    expect(notify).not.toHaveBeenCalled();
  });

  it('validates the post id and defaults to the open post', async () => {
    const t = makeTools();
    for (const id of ['', '  ', 'a/b', 42, 'x'.repeat(201)]) {
      expect((await t.stop_article_share.execute({ id })).error).toMatch(/id must be/);
    }
    expect((await makeTools({ getCurrentPostId: () => '' }).stop_article_share.execute({})).error).toMatch(/id must be/);
    expect(request).not.toHaveBeenCalled();
    expect(await t.stop_article_share.execute()).toEqual({ ok: true, id: 'open-post', shared: false });
    expect(request).toHaveBeenCalledWith('revoke_article_share', { id: 'open-post', session_token: 'sess-1' });
  });

  it('stops the share with the saved session and tells the screen', async () => {
    const t = makeTools();
    const result = await t.stop_article_share.execute({ id: ' p1 ' });
    expect(result).toEqual({ ok: true, id: 'p1', shared: false });
    expect(request).toHaveBeenCalledTimes(1);
    expect(request).toHaveBeenCalledWith('revoke_article_share', { id: 'p1', session_token: 'sess-1' });
    expect(notify).toHaveBeenCalledWith('p1', { expires_at: null });
    expect(JSON.stringify(result)).not.toContain('sess-1');
  });

  it('reads the share status without returning the link or the session', async () => {
    const t = makeTools();
    const result = await t.get_article_share_status.execute({ id: 'p1' });
    expect(result).toEqual({ id: 'p1', shared: true, expires_at: '2026-12-26T00:00:00.000Z' });
    expect(request).toHaveBeenCalledWith('article_share_status', { id: 'p1', session_token: 'sess-1' });
    request.mockResolvedValueOnce({});
    expect(await t.get_article_share_status.execute({ id: 'p1' })).toEqual({ id: 'p1', shared: false, expires_at: null });
    expect(notify).not.toHaveBeenCalled();
  });

  it('sends nothing when the session changed between the start and the request', async () => {
    let calls = 0;
    const t = makeTools({ getSession: () => (calls++ === 0 ? 'sess-1' : 'sess-2') });
    expect(await t.stop_article_share.execute({ id: 'p1' })).toEqual({ error: 'The session changed or ended. Sign in on the page again.' });
    expect(request).not.toHaveBeenCalled();
    expect(notify).not.toHaveBeenCalled();
  });

  it('returns no result and leaves the screen alone when the session changed during the request', async () => {
    const t = makeTools();
    request.mockImplementation(async () => { session = ''; return { ok: true, expires_at: '2026-12-26T00:00:00.000Z' }; });
    expect((await t.stop_article_share.execute({ id: 'p1' })).error).toMatch(/session changed or ended/);
    expect(notify).not.toHaveBeenCalled();
    session = 'sess-1';
    request.mockImplementation(async () => { session = 'sess-other'; return { expires_at: '2026-12-26T00:00:00.000Z' }; });
    const status = await t.get_article_share_status.execute({ id: 'p1' });
    expect(status).toEqual({ error: 'The session changed or ended. Sign in on the page again.' });
  });

  it('reports an expired session and other failures without details', async () => {
    const t = makeTools();
    request.mockRejectedValueOnce(new Error('unauthorized'));
    expect((await t.stop_article_share.execute({ id: 'p1' })).error).toMatch(/expired/);
    request.mockRejectedValueOnce(new Error('unavailable'));
    expect((await t.stop_article_share.execute({ id: 'p1' })).error).toMatch(/Could not stop sharing/);
    request.mockRejectedValueOnce(undefined);
    expect((await t.get_article_share_status.execute({ id: 'p1' })).error).toMatch(/Could not read the share status/);
    expect(notify).not.toHaveBeenCalled();
  });

  it('still succeeds when telling the screen fails', async () => {
    const t = makeTools({ notify: () => { throw new Error('no window'); } });
    expect(await t.stop_article_share.execute({ id: 'p1' })).toEqual({ ok: true, id: 'p1', shared: false });
  });
});

describe('blog WebMCP owner tools: defaults', () => {
  afterEach(() => {
    localStorage.clear();
    vi.unstubAllGlobals();
  });

  it('use the stored owner session only on staging builds, and the default notify fires the screen event', async () => {
    vi.resetModules();
    vi.doMock('../src/staging-banner.js', async (orig) => ({ ...(await orig()), isStagingBuild: () => true }));
    const fresh = await import('../src/webmcpWriteTools');
    const fetchMock = vi.fn(async () => ({ ok: true, json: async () => ({ ok: true }) }));
    vi.stubGlobal('fetch', fetchMock);
    const heard = vi.fn();
    window.addEventListener(fresh.ARTICLE_SHARE_CHANGED_EVENT, heard);
    const [, stop] = fresh.buildBlogWriteTools();
    expect((await stop.execute({ id: 'p1' })).error).toMatch(/Not signed in/);
    localStorage.setItem('blog:session:v1:staging', 'owner');
    expect(await stop.execute({ id: 'p1' })).toEqual({ ok: true, id: 'p1', shared: false });
    expect(JSON.parse(fetchMock.mock.calls[0][1].body)).toEqual({ action: 'revoke_article_share', id: 'p1', session_token: 'owner' });
    expect(heard).toHaveBeenCalledTimes(1);
    expect(heard.mock.calls[0][0].detail).toEqual({ id: 'p1', expires_at: null });
    window.removeEventListener(fresh.ARTICLE_SHARE_CHANGED_EVENT, heard);
    vi.doUnmock('../src/staging-banner.js');
    vi.resetModules();
  });

  it('never answers on production builds, even with a stored session', async () => {
    localStorage.setItem('blog:session:v1:staging', 'owner');
    const fetchMock = vi.fn();
    vi.stubGlobal('fetch', fetchMock);
    const [status] = buildBlogWriteTools();
    expect((await status.execute({ id: 'p1' })).error).toMatch(/Not signed in/);
    expect(fetchMock).not.toHaveBeenCalled();
  });

  it('exports the event name the share dialog listens for', () => {
    expect(ARTICLE_SHARE_CHANGED_EVENT).toBe('blog:article-share-changed');
  });
});
