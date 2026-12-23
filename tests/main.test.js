import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';

// main.js runs on import: router page-view hook, language init, the
// staging banner (with its height sync), app mount, web vitals.
// shared-article-entry.js mounts the shared-article page alone.
describe('main entry', () => {
  beforeEach(() => {
    vi.resetModules();
    localStorage.clear();
    // Pin Japanese: jsdom's browser language would redirect the
    // language-less URL to /en/… and loop against the base path.
    ['site:lang:v1', 'site:lang:v1:staging', 'blog:lang:v1', 'blog:lang:v1:staging']
      .forEach((key) => localStorage.setItem(key, 'ja'));
    sessionStorage.clear();
    document.body.innerHTML = '<div id="app"></div>';
    document.documentElement.className = '';
    document.documentElement.removeAttribute('style');
    vi.stubGlobal('fetch', vi.fn(async () => ({
      ok: true,
      json: async () => ({ ids: ['a1'], titles: { a1: '記事1' }, tags: {} }),
      text: async () => '<rss></rss>',
    })));
    vi.stubEnv('BASE_URL', '/blog/');
    vi.stubEnv('VITE_STAGING', '');
    window.history.replaceState(null, '', '/blog/');
  });

  afterEach(() => {
    vi.unstubAllGlobals();
    vi.unstubAllEnvs();
    document.body.innerHTML = '';
    document.querySelectorAll('.staging-banner').forEach((el) => el.remove());
  });

  it('mounts the app without a staging banner in production', async () => {
    await import('../src/main.js');
    expect(document.getElementById('app').textContent).toContain('KAWAGUCHI');
    expect(document.body.textContent).not.toContain('STAGING');
  });

  it('shows the staging banner and syncs its height', async () => {
    vi.stubEnv('BASE_URL', '/blog/staging/');
    vi.stubEnv('VITE_STAGING', '1');
    const observe = vi.fn();
    let resizeCallback;
    vi.stubGlobal('ResizeObserver', class {
      constructor(cb) { resizeCallback = cb; }
      observe = observe;
      disconnect = vi.fn();
    });
    window.history.replaceState(null, '', '/blog/staging/');
    await import('../src/main.js');
    const banner = document.querySelector('.staging-banner');
    expect(banner).toBeTruthy();
    expect(banner.querySelector('#article-share-slot')).toBeTruthy();
    expect(document.documentElement.classList.contains('has-staging-banner')).toBe(true);
    expect(observe).toHaveBeenCalledWith(banner);
    resizeCallback();
    window.dispatchEvent(new Event('resize'));
    window.dispatchEvent(new Event('load'));
    expect(document.documentElement.style.getPropertyValue('--staging-banner-height')).toMatch(/px$/);
  });

  it('staging banner still works without ResizeObserver', async () => {
    vi.stubEnv('BASE_URL', '/blog/staging/');
    vi.stubEnv('VITE_STAGING', '1');
    vi.stubGlobal('ResizeObserver', undefined);
    window.history.replaceState(null, '', '/blog/staging/');
    await import('../src/main.js');
    expect(document.querySelector('.staging-banner')).toBeTruthy();
  });

  it('shared-article entry mounts the shared page', async () => {
    window.history.replaceState(null, '', '/blog/share/');
    await import('../src/shared-article-entry.js');
    expect(document.getElementById('app').textContent).toContain('1記事限定の下書き共有');
  });
});
