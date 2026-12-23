import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import {
  destroyMusicPlayer,
  feedUrlFor,
  fetchFeedMap,
  mountMusicPlayer,
  parsePodcastFeed,
  refreshMusicPlayerLabels,
  resetMusicFeedCache,
} from '../../src/services/musicPlayer';

const feedXmlFor = (files) => '<rss version="2.0"><channel>'
  + files.map((file) => `<item><guid isPermaLink="false">${file}</guid>`
    + `<enclosure url="https://archive.org/download/x/${file}" length="1" type="audio/mpeg"/></item>`).join('')
  + '</channel></rss>';

const flush = async () => {
  for (let i = 0; i < 6; i += 1) {
    // eslint-disable-next-line no-await-in-loop
    await new Promise((resolve) => { setTimeout(resolve, 0); });
  }
};

describe('musicPlayer branches', () => {
  let playSpy;
  let pauseSpy;

  const mountWith = async (tracksHtml) => {
    document.body.innerHTML = `<div id="root">${tracksHtml}</div>`;
    await mountMusicPlayer(document.getElementById('root'));
    return document.querySelector('.music-player');
  };
  const twoTracks = '<div class="music-track" data-title="曲1" data-file="a-song.mp3"></div>'
    + '<div class="music-track" data-title="曲2" data-file="b-song.mp3"></div>';

  beforeEach(() => {
    vi.unstubAllGlobals();
    resetMusicFeedCache();
    document.body.innerHTML = '';
    playSpy = vi.spyOn(window.HTMLMediaElement.prototype, 'play')
      .mockImplementation(() => Promise.resolve());
    pauseSpy = vi.spyOn(window.HTMLMediaElement.prototype, 'pause')
      .mockImplementation(() => {});
    vi.spyOn(window.HTMLMediaElement.prototype, 'load').mockImplementation(() => {});
    vi.stubGlobal('fetch', vi.fn(async () => ({
      ok: true,
      text: async () => feedXmlFor(['a-song.mp3', 'b-song.mp3', 'c-song.mp3']),
    })));
  });

  afterEach(() => {
    destroyMusicPlayer();
    vi.restoreAllMocks();
    vi.unstubAllGlobals();
  });

  it('feed map: unconfigured endpoint, bad response, retry after failure', async () => {
    await expect(fetchFeedMap('')).rejects.toThrow('not configured');
    expect(feedUrlFor('a-song.mp3', '')).toBeUndefined();

    vi.stubGlobal('fetch', vi.fn(async () => ({ ok: false, text: async () => '' })));
    await expect(fetchFeedMap('https://example.com/feed')).rejects.toThrow('request failed');
    await flush();
    // Failure is not cached: the next call retries.
    vi.stubGlobal('fetch', vi.fn(async () => ({
      ok: true, text: async () => feedXmlFor(['a-song.mp3']),
    })));
    expect(await fetchFeedMap('https://example.com/feed'))
      .toEqual({ 'a-song.mp3': 'https://archive.org/download/x/a-song.mp3' });
    expect(feedUrlFor('a-song.mp3', 'https://example.com/feed'))
      .toBe('https://archive.org/download/x/a-song.mp3');
    expect(parsePodcastFeed('<rss><channel><item><enclosure url="https://x/y.mp3"/></item></channel></rss>'))
      .toEqual({});
  });

  it('play/pause button paths, non-promise and throwing play()', async () => {
    const player = await mountWith(twoTracks);
    await flush();
    const audio = player.querySelector('audio');
    const playButton = player.querySelector('.mp-play');

    playSpy.mockReturnValueOnce(undefined);
    playButton.click();
    expect(playSpy).toHaveBeenCalled();

    Object.defineProperty(audio, 'paused', { value: false, configurable: true });
    playButton.click();
    expect(pauseSpy).toHaveBeenCalled();

    Object.defineProperty(audio, 'paused', { value: true, configurable: true });
    playSpy.mockImplementationOnce(() => { throw new Error('blocked'); });
    playButton.click();

    // Latency stamp: first 'playing' consumes it, second is ignored.
    playButton.click();
    audio.dispatchEvent(new Event('playing'));
    audio.dispatchEvent(new Event('playing'));
    audio.dispatchEvent(new Event('pause'));
  });

  it('same-track restart, history cap, seek, and error status', async () => {
    const player = await mountWith(
      '<div class="music-track" data-title="曲1" data-file="a-song.mp3"></div>',
    );
    const audio = player.querySelector('audio');
    // Error before anything is loaded: no status.
    audio.dispatchEvent(new Event('error'));
    expect(player.querySelector('.mp-status').textContent).toBe('');
    await flush();
    // Next on a single warmed track restarts it without playing.
    player.querySelector('.mp-next').click();
    expect(playSpy).not.toHaveBeenCalled();
    audio.dispatchEvent(new Event('error'));
    expect(player.querySelector('.mp-status').textContent).not.toBe('');

    const seek = player.querySelector('.mp-seek');
    Object.defineProperty(audio, 'duration', { value: 120, configurable: true });
    audio.dispatchEvent(new Event('loadedmetadata'));
    seek.focus();
    seek.value = '30';
    seek.dispatchEvent(new Event('input', { bubbles: true }));
    expect(player.querySelector('.mp-current').textContent).toBe('0:30');
    Object.defineProperty(seek, 'value', { value: 'abc', configurable: true });
    seek.dispatchEvent(new Event('input', { bubbles: true }));
    expect(player.querySelector('.mp-current').textContent).toBe('0:30');
  });

  it('history is capped at 100 entries', async () => {
    const player = await mountWith(twoTracks);
    await flush();
    const next = player.querySelector('.mp-next');
    for (let i = 0; i < 105; i += 1) next.click();
    expect(player.querySelector('.mp-now').textContent).toBe('曲2');
  });

  it('random next/prev walk the history, then fall back to stepping', async () => {
    const player = await mountWith(twoTracks
      + '<div class="music-track" data-title="曲3" data-file="c-song.mp3"></div>');
    await flush();
    player.querySelector('.mp-random').click();
    player.querySelectorAll('.mp-track')[0].click();
    await flush();
    player.querySelector('.mp-next').click();
    await flush();
    const second = player.querySelector('.mp-now').textContent;
    expect(second).not.toBe('曲1');
    player.querySelector('.mp-prev').click();
    await flush();
    expect(player.querySelector('.mp-now').textContent).toBe('曲1');
    player.querySelector('.mp-prev').click();
    await flush();
    expect(player.querySelector('.mp-now').textContent).toBe('曲3');
  });

  it('random next on a single track steps in place', async () => {
    const player = await mountWith(
      '<div class="music-track" data-title="曲1" data-file="a-song.mp3"></div>',
    );
    await flush();
    player.querySelector('.mp-random').click();
    player.querySelector('.mp-next').click();
    await flush();
    expect(player.querySelector('.mp-now').textContent).toBe('曲1');
  });

  it('stale and destroyed resolutions are ignored; next without play intent attaches quietly', async () => {
    let resolveFeed;
    vi.stubGlobal('fetch', vi.fn(() => new Promise((resolve) => { resolveFeed = resolve; })));
    const player = await mountWith(twoTracks);
    // Next (no play intent) while the feed is in flight.
    player.querySelector('.mp-next').click();
    // Then a list tap supersedes it.
    player.querySelectorAll('.mp-track')[0].click();
    resolveFeed({ ok: true, text: async () => feedXmlFor(['a-song.mp3', 'b-song.mp3']) });
    await flush();
    expect(player.querySelector('.mp-now').textContent).toBe('曲1');
    expect(player.querySelector('audio').getAttribute('src')).toContain('a-song.mp3');
  });

  it('destroyed player ignores the late feed; failed feed shows the error', async () => {
    let rejectFeed;
    vi.stubGlobal('fetch', vi.fn(() => new Promise((_, reject) => { rejectFeed = reject; })));
    const player = await mountWith(twoTracks);
    player.querySelectorAll('.mp-track')[1].click();
    destroyMusicPlayer();
    rejectFeed(new Error('offline'));
    await flush();
    expect(document.querySelector('.music-player').innerHTML).toBe('');

    resetMusicFeedCache();
    vi.stubGlobal('fetch', vi.fn(async () => { throw new Error('offline'); }));
    const player2 = await mountWith(twoTracks);
    player2.querySelectorAll('.mp-track')[1].click();
    await flush();
    expect(player2.querySelector('.mp-status').textContent).not.toBe('');
  });

  it('warm-up skips when the reader already moved on, and when the feed lacks the track', async () => {
    let resolveFeed;
    vi.stubGlobal('fetch', vi.fn(() => new Promise((resolve) => { resolveFeed = resolve; })));
    const player = await mountWith(twoTracks);
    player.querySelectorAll('.mp-track')[1].click();
    resolveFeed({ ok: true, text: async () => feedXmlFor(['a-song.mp3', 'b-song.mp3']) });
    await flush();
    expect(player.querySelector('audio').getAttribute('src')).toContain('b-song.mp3');

    destroyMusicPlayer();
    resetMusicFeedCache();
    vi.stubGlobal('fetch', vi.fn(async () => ({
      ok: true, text: async () => feedXmlFor(['b-song.mp3']),
    })));
    const player2 = await mountWith(twoTracks);
    await flush();
    expect(player2.querySelector('audio').getAttribute('src')).toBeNull();
  });

  it('ended in random mode with repeat-all starts a fresh round', async () => {
    const player = await mountWith(twoTracks);
    await flush();
    player.querySelector('.mp-random').click();
    player.querySelector('.mp-repeat').click(); // repeat all
    player.querySelectorAll('.mp-track')[0].click();
    await flush();
    const audio = player.querySelector('audio');
    audio.dispatchEvent(new Event('ended'));
    await flush();
    expect(player.querySelector('.mp-now').textContent).toBe('曲2');
    audio.dispatchEvent(new Event('ended'));
    await flush();
    expect(player.querySelector('.mp-now').textContent).toBe('曲1');
  });

  it('refresh labels, destroy failures, and mount edge cases', async () => {
    refreshMusicPlayerLabels(); // no player yet
    const player = await mountWith(twoTracks);
    await flush();
    refreshMusicPlayerLabels();
    expect(player.querySelector('.mp-prev').getAttribute('aria-label')).toBe('前へ');

    const prev = player.querySelector('.mp-prev');
    Object.defineProperty(prev, 'title', {
      configurable: true,
      get: () => '',
      set: () => { throw new Error('broken'); },
    });
    refreshMusicPlayerLabels();

    pauseSpy.mockImplementationOnce(() => { throw new Error('broken'); });
    destroyMusicPlayer();
    expect(player.innerHTML).toBe('');

    await mountMusicPlayer(null);
    document.body.innerHTML = '<div id="root"><div class="music-track"></div></div>';
    await mountMusicPlayer(document.getElementById('root'));
    expect(document.querySelector('.music-player')).toBeTruthy();
    expect(document.querySelector('.mp-now')).toBeNull();

    const detached = document.createElement('div');
    detached.innerHTML = '<div class="music-track" data-title="曲1" data-file="a-song.mp3"></div>';
    await mountMusicPlayer(detached);
    expect(detached.querySelector('.mp-now')).toBeNull();
  });

  it('destroyMusicPlayer survives a player whose container refuses clearing', async () => {
    const player = await mountWith(twoTracks);
    await flush();
    Object.defineProperty(player, 'innerHTML', {
      configurable: true,
      get: () => '',
      set: () => { throw new Error('broken'); },
    });
    destroyMusicPlayer();
  });
});

describe('musicPlayer remaining branches', () => {
  let playSpy;
  const mountWith = async (tracksHtml) => {
    document.body.innerHTML = `<div id="root">${tracksHtml}</div>`;
    await mountMusicPlayer(document.getElementById('root'));
    return document.querySelector('.music-player');
  };
  const twoTracks = '<div class="music-track" data-title="曲1" data-file="a-song.mp3"></div>'
    + '<div class="music-track" data-title="曲2" data-file="b-song.mp3"></div>';

  beforeEach(() => {
    vi.unstubAllGlobals();
    resetMusicFeedCache();
    document.body.innerHTML = '';
    playSpy = vi.spyOn(window.HTMLMediaElement.prototype, 'play')
      .mockImplementation(() => Promise.resolve());
    vi.spyOn(window.HTMLMediaElement.prototype, 'pause').mockImplementation(() => {});
    vi.spyOn(window.HTMLMediaElement.prototype, 'load').mockImplementation(() => {});
    vi.stubGlobal('fetch', vi.fn(async () => ({
      ok: true, text: async () => feedXmlFor(['a-song.mp3', 'b-song.mp3']),
    })));
  });
  afterEach(() => {
    destroyMusicPlayer();
    vi.restoreAllMocks();
    vi.unstubAllGlobals();
  });

  it('a superseded feed entry is not deleted by the old failure', async () => {
    let rejectFirst;
    vi.stubGlobal('fetch', vi.fn(() => new Promise((_, reject) => { rejectFirst = reject; })));
    const first = fetchFeedMap('https://example.com/x');
    first.catch(() => {});
    resetMusicFeedCache();
    vi.stubGlobal('fetch', vi.fn(async () => ({
      ok: true, text: async () => feedXmlFor(['a-song.mp3']),
    })));
    const second = fetchFeedMap('https://example.com/x');
    rejectFirst(new Error('offline'));
    await flush();
    expect(await second).toEqual({ 'a-song.mp3': 'https://archive.org/download/x/a-song.mp3' });
    expect(feedUrlFor('a-song.mp3', 'https://example.com/x')).toContain('a-song.mp3');
  });

  it('loading label, play before warm, rejected play promise, pause label', async () => {
    let resolveFeed;
    vi.stubGlobal('fetch', vi.fn(() => new Promise((resolve) => { resolveFeed = resolve; })));
    const player = await mountWith(twoTracks);
    const playButton = player.querySelector('.mp-play');
    playSpy.mockRejectedValueOnce(new Error('autoplay blocked'));
    playButton.click();
    expect(playButton.getAttribute('aria-label')).toBe('読み込み中');
    resolveFeed({ ok: true, text: async () => feedXmlFor(['a-song.mp3', 'b-song.mp3']) });
    await flush();
    const audio = player.querySelector('audio');
    Object.defineProperty(audio, 'paused', { value: false, configurable: true });
    audio.dispatchEvent(new Event('play'));
    expect(playButton.getAttribute('aria-label')).toBe('一時停止');
    const seek = player.querySelector('.mp-seek');
    seek.focus();
    audio.dispatchEvent(new Event('timeupdate'));
  });

  it('next while the feed loads attaches without playing; prev without random steps', async () => {
    let resolveFeed;
    vi.stubGlobal('fetch', vi.fn(() => new Promise((resolve) => { resolveFeed = resolve; })));
    const player = await mountWith(twoTracks);
    player.querySelector('.mp-next').click();
    resolveFeed({ ok: true, text: async () => feedXmlFor(['a-song.mp3', 'b-song.mp3']) });
    await flush();
    expect(player.querySelector('.mp-now').textContent).toBe('曲2');
    expect(playSpy).not.toHaveBeenCalled();
    player.querySelector('.mp-prev').click();
    await flush();
    expect(player.querySelector('.mp-now').textContent).toBe('曲1');
  });

  it('random prev with only same-track history falls back to stepping', async () => {
    const player = await mountWith(twoTracks);
    await flush();
    player.querySelector('.mp-random').click();
    const first = player.querySelectorAll('.mp-track')[0];
    first.click();
    first.click();
    await flush();
    player.querySelector('.mp-prev').click();
    await flush();
    expect(player.querySelector('.mp-now').textContent).toBe('曲2');
  });
});
