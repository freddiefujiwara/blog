import { describe, expect, it, vi, beforeEach, afterEach } from 'vitest';
import { API_MAX_ATTEMPTS, API_TIMEOUT_MS, buildSearchableArticles, fetchArticle, fetchArticleList, fetchArticleTitles, fetchRSS } from '../../src/services/api';

const fetchOptions = () => expect.objectContaining({ signal: expect.any(AbortSignal) });
import { LIST_ENDPOINT, RSS_ENDPOINT } from '../../src/constants';
import { AuthRequiredError } from '../../src/services/auth';
import { isStagingBuild } from '../../src/staging-banner';

vi.mock('../../src/staging-banner', async (importOriginal) => {
  const actual = await importOriginal();
  return {
    ...actual,
    isStagingBuild: vi.fn(actual.isStagingBuild)
  };
});

describe('api service', () => {
  beforeEach(() => {
    vi.stubGlobal('fetch', vi.fn());
  });

  afterEach(() => {
    vi.unstubAllGlobals();
  });

  describe('fetchRSS', () => {
    it('fetches RSS XML successfully', async () => {
      const mockXml = '<rss>content</rss>';
      fetch.mockResolvedValueOnce({
        ok: true,
        text: () => Promise.resolve(mockXml)
      });

      const result = await fetchRSS();
      expect(fetch).toHaveBeenCalledWith(RSS_ENDPOINT, fetchOptions());
      expect(result).toBe(mockXml);
    });

    it('throws error when response is not ok', async () => {
      fetch.mockResolvedValueOnce({
        ok: false,
        status: 400
      });

      await expect(fetchRSS()).rejects.toThrow('RSSの取得に失敗しました。');
    });
  });

  describe('fetchArticle', () => {
    it('fetches an article successfully', async () => {
      const mockArticle = { id: '1', title: 'Test', markdown: 'Content' };
      fetch.mockResolvedValueOnce({
        ok: true,
        json: () => Promise.resolve(mockArticle)
      });

      const result = await fetchArticle('1');
      expect(fetch).toHaveBeenCalledWith(`${LIST_ENDPOINT}?id=1`, fetchOptions());
      expect(result).toEqual(mockArticle);
    });

    it('throws error when response is not ok', async () => {
      fetch.mockResolvedValueOnce({
        ok: false,
        status: 400
      });

      await expect(fetchArticle('1')).rejects.toThrow('記事の取得に失敗しました。');
    });

    it('passes lang=en to the API for the translated article', async () => {
      const mockArticle = { id: '1', title: 'Test EN', markdown: 'Content EN' };
      fetch.mockResolvedValueOnce({
        ok: true,
        json: () => Promise.resolve(mockArticle)
      });

      const result = await fetchArticle('1', 'en');
      expect(fetch).toHaveBeenCalledWith(`${LIST_ENDPOINT}?id=1&lang=en`, fetchOptions());
      expect(result).toEqual(mockArticle);
    });

    it('passes lang=zh to the API for the translated article', async () => {
      fetch.mockResolvedValueOnce({
        ok: true,
        json: () => Promise.resolve({ id: '1', title: 'Test ZH', markdown: 'Content ZH' })
      });

      await fetchArticle('1', 'zh');
      expect(fetch).toHaveBeenCalledWith(`${LIST_ENDPOINT}?id=1&lang=zh`, fetchOptions());
    });

    it('requests Japanese exactly as before: no lang parameter', async () => {
      fetch.mockResolvedValue({
        ok: true,
        json: () => Promise.resolve({ id: '1', title: 'T', markdown: 'C' })
      });

      await fetchArticle('1');
      await fetchArticle('1', 'ja');
      await fetchArticle('1', 'fr');
      expect(fetch).toHaveBeenNthCalledWith(1, `${LIST_ENDPOINT}?id=1`, fetchOptions());
      expect(fetch).toHaveBeenNthCalledWith(2, `${LIST_ENDPOINT}?id=1`, fetchOptions());
      expect(fetch).toHaveBeenNthCalledWith(3, `${LIST_ENDPOINT}?id=1`, fetchOptions());
    });
  });

  describe('fetchArticleList', () => {
    it('fetches article list successfully', async () => {
      const mockResponse = {
        ids: ['1', '2'],
        article_cache: [{ id: '1', title: 'T1', markdown: 'M1' }]
      };
      fetch.mockResolvedValueOnce({
        ok: true,
        json: () => Promise.resolve(mockResponse)
      });

      const result = await fetchArticleList();
      expect(fetch).toHaveBeenCalledWith(LIST_ENDPOINT, fetchOptions());
      expect(result).toEqual(mockResponse);
    });

    it('throws error when response is not ok', async () => {
      fetch.mockResolvedValueOnce({
        ok: false,
        status: 400
      });

      await expect(fetchArticleList()).rejects.toThrow('記事一覧の取得に失敗しました。');
    });

    it('throws error when ids is empty', async () => {
      fetch.mockResolvedValueOnce({
        ok: true,
        json: () => Promise.resolve({ ids: [], article_cache: [] })
      });

      await expect(fetchArticleList()).rejects.toThrow('最新記事が見つかりませんでした。');
    });

    it('throws error when data is null', async () => {
      fetch.mockResolvedValueOnce({
        ok: true,
        json: () => Promise.resolve(null)
      });

      await expect(fetchArticleList()).rejects.toThrow('最新記事が見つかりませんでした。');
    });

    it('throws error when ids is not an array (a string has a length too)', async () => {
      fetch.mockResolvedValueOnce({
        ok: true,
        json: () => Promise.resolve({ ids: 'abc', article_cache: [] })
      });

      await expect(fetchArticleList()).rejects.toThrow('最新記事が見つかりませんでした。');
    });
  });

  describe('fetchArticleTitles', () => {
    it('fetches the lightweight titles endpoint', async () => {
      const mockResponse = {
        ids: ['1', '2'],
        titles: { 1: 'T1', 2: 'T2' }
      };
      fetch.mockResolvedValueOnce({
        ok: true,
        json: () => Promise.resolve(mockResponse)
      });

      const result = await fetchArticleTitles();
      expect(fetch).toHaveBeenCalledWith(`${LIST_ENDPOINT}?o=titles`, fetchOptions());
      expect(result).toEqual(mockResponse);
    });

    it('throws error when response is not ok', async () => {
      fetch.mockResolvedValueOnce({
        ok: false,
        status: 400
      });

      await expect(fetchArticleTitles()).rejects.toThrow('記事タイトル一覧の取得に失敗しました。');
    });

    it('throws error when ids is empty', async () => {
      fetch.mockResolvedValueOnce({
        ok: true,
        json: () => Promise.resolve({ ids: [], titles: {} })
      });

      await expect(fetchArticleTitles()).rejects.toThrow('最新記事が見つかりませんでした。');
    });

    it('throws error when ids is not an array (a string has a length too)', async () => {
      fetch.mockResolvedValueOnce({
        ok: true,
        json: () => Promise.resolve({ ids: 'abc', titles: {} })
      });

      await expect(fetchArticleTitles()).rejects.toThrow('最新記事が見つかりませんでした。');
    });

    it('passes the language to the titles endpoint for translated pages', async () => {
      const mockResponse = { ids: ['1'], titles: { 1: 'Title EN' } };
      fetch.mockResolvedValue({
        ok: true,
        json: () => Promise.resolve(mockResponse)
      });

      await fetchArticleTitles('en');
      expect(fetch).toHaveBeenNthCalledWith(1, `${LIST_ENDPOINT}?o=titles&lang=en`, fetchOptions());
      await fetchArticleTitles('zh');
      expect(fetch).toHaveBeenNthCalledWith(2, `${LIST_ENDPOINT}?o=titles&lang=zh`, fetchOptions());
      // Japanese keeps the original parameterless shape.
      await fetchArticleTitles('ja');
      expect(fetch).toHaveBeenNthCalledWith(3, `${LIST_ENDPOINT}?o=titles`, fetchOptions());
    });
  });

  describe('apiFetch retries', () => {
    afterEach(() => {
      vi.useRealTimers();
    });

    it('retries after a network error and succeeds', async () => {
      vi.useFakeTimers();
      const mockArticle = { id: '1', title: 'Test', markdown: 'Content' };
      fetch
        .mockRejectedValueOnce(new TypeError('Failed to fetch'))
        .mockResolvedValueOnce({ ok: true, json: () => Promise.resolve(mockArticle) });

      const promise = fetchArticle('1');
      await vi.advanceTimersByTimeAsync(600);
      await expect(promise).resolves.toEqual(mockArticle);
      expect(fetch).toHaveBeenCalledTimes(2);
    });

    it('retries on a 5xx response and succeeds', async () => {
      vi.useFakeTimers();
      const mockArticle = { id: '1', title: 'Test', markdown: 'Content' };
      fetch
        .mockResolvedValueOnce({ ok: false, status: 503 })
        .mockResolvedValueOnce({ ok: true, json: () => Promise.resolve(mockArticle) });

      const promise = fetchArticle('1');
      await vi.advanceTimersByTimeAsync(600);
      await expect(promise).resolves.toEqual(mockArticle);
      expect(fetch).toHaveBeenCalledTimes(2);
    });

    it('does not retry a 4xx response', async () => {
      fetch.mockResolvedValueOnce({ ok: false, status: 404 });

      await expect(fetchArticle('1')).rejects.toThrow('記事の取得に失敗しました。');
      expect(fetch).toHaveBeenCalledTimes(1);
    });

    it('gives up after the maximum attempts on persistent network errors', async () => {
      vi.useFakeTimers();
      fetch.mockRejectedValue(new TypeError('Failed to fetch'));

      const promise = fetchArticle('1');
      const expectation = expect(promise).rejects.toThrow('Failed to fetch');
      await vi.advanceTimersByTimeAsync(600 + 1500);
      await expectation;
      expect(fetch).toHaveBeenCalledTimes(API_MAX_ATTEMPTS);
    });

    it('aborts a stalled request at the timeout and retries', async () => {
      vi.useFakeTimers();
      const mockArticle = { id: '1', title: 'Test', markdown: 'Content' };
      fetch
        .mockImplementationOnce((url, options) => new Promise((resolve, reject) => {
          options.signal.addEventListener('abort', () => {
            const error = new Error('The operation was aborted');
            error.name = 'AbortError';
            reject(error);
          });
        }))
        .mockResolvedValueOnce({ ok: true, json: () => Promise.resolve(mockArticle) });

      const promise = fetchArticle('1');
      await vi.advanceTimersByTimeAsync(API_TIMEOUT_MS + 600);
      await expect(promise).resolves.toEqual(mockArticle);
      expect(fetch).toHaveBeenCalledTimes(2);
    });
  });

  describe('buildSearchableArticles', () => {
    it('maps ids to titles in list order', () => {
      const data = {
        ids: ['1', '2'],
        titles: { 1: 'Title 1', 2: 'Title 2' },
        article_cache: []
      };
      expect(buildSearchableArticles(data)).toEqual([
        { id: '1', title: 'Title 1' },
        { id: '2', title: 'Title 2' }
      ]);
    });

    it('falls back to article_cache titles when the titles map is missing', () => {
      const data = {
        ids: ['1', '2'],
        article_cache: [{ id: '1', title: 'Cached 1', markdown: 'x' }]
      };
      expect(buildSearchableArticles(data)).toEqual([{ id: '1', title: 'Cached 1' }]);
    });

    it('returns an empty list for unusable input', () => {
      expect(buildSearchableArticles(null)).toEqual([]);
      expect(buildSearchableArticles({})).toEqual([]);
      expect(buildSearchableArticles({ ids: 'nope' })).toEqual([]);
    });
  });

  // Malformed payloads, drawn from shapes that actually reached
  // production: a stale cache once served titles in a different
  // shape than the map the code expects, and the API's fields are
  // not type-guaranteed. Every case must degrade to a sane search
  // list instead of throwing or leaking a non-string title (the
  // search calls string methods on titles).
  describe('buildSearchableArticles malformed payloads', () => {
    it('ignores titles delivered as an array and fills in from article_cache', () => {
      const data = {
        ids: ['1', '2'],
        titles: ['Title 1', 'Title 2'],
        article_cache: [{ id: '1', title: 'Cached 1', markdown: 'x' }]
      };
      expect(buildSearchableArticles(data)).toEqual([{ id: '1', title: 'Cached 1' }]);
    });

    it('treats a titles field of the wrong type as missing', () => {
      const data = {
        ids: ['1'],
        titles: 'nope',
        article_cache: [{ id: '1', title: 'Cached 1', markdown: 'x' }]
      };
      expect(buildSearchableArticles(data)).toEqual([{ id: '1', title: 'Cached 1' }]);
    });

    it('never leaks a non-string title from the titles map', () => {
      const data = {
        ids: ['1', '2', '3', '4'],
        titles: { 1: 42, 2: null, 3: { text: 'Title 3' }, 4: true },
        article_cache: []
      };
      expect(buildSearchableArticles(data)).toEqual([]);
    });

    it('falls back to the cached title when the mapped title has the wrong type', () => {
      const data = {
        ids: ['1'],
        titles: { 1: 42 },
        article_cache: [{ id: '1', title: 'Cached 1', markdown: 'x' }]
      };
      expect(buildSearchableArticles(data)).toEqual([{ id: '1', title: 'Cached 1' }]);
    });

    it('never leaks a non-string title from article_cache', () => {
      const data = {
        ids: ['1'],
        titles: {},
        article_cache: [{ id: '1', title: 42, markdown: 'x' }]
      };
      expect(buildSearchableArticles(data)).toEqual([]);
    });

    it('drops null and undefined entries in ids and keeps the rest', () => {
      const data = {
        ids: [null, '1', undefined, '2'],
        titles: { 1: 'Title 1', 2: 'Title 2' },
        article_cache: []
      };
      expect(buildSearchableArticles(data)).toEqual([
        { id: '1', title: 'Title 1' },
        { id: '2', title: 'Title 2' }
      ]);
    });

    it('ignores null, undefined and id-less entries in article_cache', () => {
      const data = {
        ids: ['1'],
        titles: {},
        article_cache: [null, undefined, { title: 'No id' }, { id: '1' }, { id: '1', title: 'Cached 1' }]
      };
      expect(buildSearchableArticles(data)).toEqual([{ id: '1', title: 'Cached 1' }]);
    });

    it('drops ids that have no title in any source', () => {
      const data = {
        ids: ['1', '2'],
        titles: { 1: 'Title 1' },
        article_cache: []
      };
      expect(buildSearchableArticles(data)).toEqual([{ id: '1', title: 'Title 1' }]);
    });
  });

  describe('staging auth', () => {
    beforeEach(() => {
      localStorage.clear();
      vi.mocked(isStagingBuild).mockReset();
      vi.mocked(isStagingBuild).mockImplementation(() => true);
    });

    it('sends the stored session token with blog-gas requests', async () => {
      localStorage.setItem('blog:session:v1:staging', 'sess9');
      fetch.mockResolvedValueOnce({
        ok: true,
        json: () => Promise.resolve({ id: '1', title: 'Test', markdown: 'Content' })
      });

      await fetchArticle('1');
      expect(fetch).toHaveBeenCalledWith(
        `${LIST_ENDPOINT}?id=1&session_token=sess9`,
        fetchOptions()
      );
    });

    it('turns an unauthorized payload into AuthRequiredError and clears the session', async () => {
      localStorage.setItem('blog:session:v1:staging', 'sess9');
      fetch.mockResolvedValueOnce({
        ok: true,
        json: () => Promise.resolve({ error: 'unauthorized' })
      });

      await expect(fetchArticle('1')).rejects.toBeInstanceOf(AuthRequiredError);
      expect(localStorage.getItem('blog:session:v1:staging')).toBeNull();
    });

    it('falls back to the valid site share once after an expired session', async () => {
      localStorage.setItem('blog:session:v1:staging', 'expired');
      localStorage.setItem('blog:share:v1:staging', 'site-link');
      const article = { id: '1', title: 'Test', markdown: 'Content' };
      fetch
        .mockResolvedValueOnce({ ok: true, json: async () => ({ error: 'unauthorized' }) })
        .mockResolvedValueOnce({ ok: true, json: async () => article });

      await expect(fetchArticle('1')).resolves.toEqual(article);
      expect(fetch.mock.calls.map(([url]) => url)).toEqual([
        `${LIST_ENDPOINT}?id=1&session_token=expired`,
        `${LIST_ENDPOINT}?id=1&share_token=site-link`
      ]);
      expect(localStorage.getItem('blog:session:v1:staging')).toBeNull();
      expect(localStorage.getItem('blog:share:v1:staging')).toBe('site-link');
    });

    it('clears an invalid site share after the fallback and does not retry auth again', async () => {
      localStorage.setItem('blog:session:v1:staging', 'expired');
      localStorage.setItem('blog:share:v1:staging', 'revoked');
      fetch.mockResolvedValue({ ok: true, json: async () => ({ error: 'unauthorized' }) });

      await expect(fetchArticle('1')).rejects.toBeInstanceOf(AuthRequiredError);
      expect(fetch).toHaveBeenCalledTimes(2);
      expect(localStorage.getItem('blog:session:v1:staging')).toBeNull();
      expect(localStorage.getItem('blog:share:v1:staging')).toBeNull();
    });

    it('does not erase a replacement share when an older read fails late', async () => {
      localStorage.setItem('blog:share:v1:staging', 'older-link');
      fetch.mockImplementation(async () => {
        localStorage.setItem('blog:share:v1:staging', 'newer-link');
        return { ok: true, json: async () => ({ error: 'unauthorized' }) };
      });

      await expect(fetchArticle('1')).rejects.toBeInstanceOf(AuthRequiredError);
      expect(localStorage.getItem('blog:share:v1:staging')).toBe('newer-link');
    });

    it('sends the stored share token when there is no session, and clears it on unauthorized', async () => {
      localStorage.setItem('blog:share:v1:staging', 'share1');
      fetch.mockResolvedValueOnce({
        ok: true,
        json: () => Promise.resolve({ error: 'unauthorized' })
      });

      await expect(fetchArticle('1')).rejects.toBeInstanceOf(AuthRequiredError);
      expect(fetch).toHaveBeenCalledWith(
        `${LIST_ENDPOINT}?id=1&share_token=share1`,
        fetchOptions()
      );
      expect(localStorage.getItem('blog:share:v1:staging')).toBeNull();
    });
  });
});
