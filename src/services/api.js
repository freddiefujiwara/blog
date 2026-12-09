import { LIST_ENDPOINT, RSS_ENDPOINT } from '../constants';
import { isStagingBuild } from '../staging-banner';
import {
  AuthRequiredError, clearSessionToken, clearShareToken,
  getSessionToken, getShareToken, withSessionToken, withShareToken,
} from './auth';
import { t } from './i18n';

// The GAS web app sometimes drops a request before the code runs
// (instant failures) or leaves it hanging (observed at 60s+ on
// 2026-11-12), so every API call gets a hard timeout and retries:
// a stalled attempt is aborted and re-issued instead of leaving
// the page on a spinner forever. 20s is generous for a warm read
// (normally 1–4s); a cold conversion that outlasts it usually
// completes on the server anyway, and the retry then reads the
// stored result.
export const API_TIMEOUT_MS = 20000;
export const API_MAX_ATTEMPTS = 3;
const RETRY_DELAYS_MS = [600, 1500];

const sleep = (ms) => new Promise((resolve) => { setTimeout(resolve, ms); });

const fetchOnce = async (url) => {
  const controller = new AbortController();
  const timer = setTimeout(() => controller.abort(), API_TIMEOUT_MS);
  try {
    const options = { signal: controller.signal };
    // Staging previews bypass the browser's HTTP cache for API
    // responses, so a reload always shows the current data.
    // Production keeps the default caching behavior.
    if (isStagingBuild()) options.cache = 'no-store';
    return await fetch(url, options);
  } finally {
    clearTimeout(timer);
  }
};

// Read-only GET with retries. Network errors, timeouts and 5xx
// responses are retried; anything else is returned as-is because
// retrying it cannot help. The final attempt's outcome is what
// the caller sees (a response to check, or the error thrown).
const fetchWithRetries = async (authedUrl) => {
  let lastError = null;
  for (let attempt = 0; attempt < API_MAX_ATTEMPTS; attempt += 1) {
    try {
      const response = await fetchOnce(authedUrl);
      // Real Responses always carry a numeric status; the ok
      // fallback only matters for hand-rolled response doubles.
      const retryable = typeof response?.status === 'number' ? response.status >= 500 : !response?.ok;
      if (!retryable || attempt === API_MAX_ATTEMPTS - 1) {
        return response;
      }
      lastError = new Error(`HTTP ${response.status}`);
    } catch (error) {
      lastError = error;
      if (attempt === API_MAX_ATTEMPTS - 1) {
        throw error;
      }
    }
    await sleep(RETRY_DELAYS_MS[attempt] ?? RETRY_DELAYS_MS[RETRY_DELAYS_MS.length - 1]);
  }
  throw lastError;
};

// Attach credentials only to requests to the staging blog endpoint.
export const apiFetch = (url) => fetchWithRetries(withSessionToken(url));

export const fetchRSS = async () => {
  const response = await apiFetch(RSS_ENDPOINT);
  if (!response.ok) {
    throw new Error(t('rssFetchFailed'));
  }
  return await response.text();
};

const readJson = async (url, failureMessage) => {
  const response = await fetchWithRetries(url);
  if (!response.ok) throw new Error(failureMessage);
  return response.json();
};

// GAS reports unauthorized as JSON. A stale owner session must not mask
// a valid site share, so retry the read with that credential once, without
// touching the one-article share flow or granting any owner capability.
const fetchJson = async (url, failureMessage) => {
  const staging = isStagingBuild();
  const session = staging ? getSessionToken() : '';
  let share = staging && !session ? getShareToken() : '';
  let data = await readJson(withSessionToken(url), failureMessage);
  if (data?.error !== 'unauthorized') return data;

  if (session) {
    // A late response must not erase a newer sign-in from another tab.
    if (getSessionToken() === session) clearSessionToken();
    share = getShareToken();
    if (share) {
      data = await readJson(withShareToken(url, share), failureMessage);
      if (data?.error !== 'unauthorized') return data;
    }
  }
  if (share && getShareToken() === share) clearShareToken();
  throw new AuthRequiredError();
};

// The translated variants of the API take a lang parameter
// (en|zh). Japanese is the API's native shape and is requested
// exactly as before — no parameter at all.
const langQuery = (lang) => (lang === 'en' || lang === 'zh' ? `&lang=${lang}` : '');

export const fetchArticle = async (id, lang) =>
  fetchJson(`${LIST_ENDPOINT}?id=${id}${langQuery(lang)}`, t('articleFetchFailed'));

// Maps a list response to the {id, title} entries the title search
// offers, newest first. Titles come from the response's titles map;
// pre-cached articles fill any gaps (older responses have no map).
export const buildSearchableArticles = (data) => {
  if (!data || !Array.isArray(data.ids)) {
    return [];
  }
  const titles = data.titles && typeof data.titles === 'object' && !Array.isArray(data.titles)
    ? data.titles
    : {};
  const cached = {};
  if (Array.isArray(data.article_cache)) {
    data.article_cache.forEach((item) => {
      if (item?.id && typeof item?.title === 'string' && item.title) {
        cached[item.id] = item.title;
      }
    });
  }
  // A title of the wrong type (a number, an object) counts as no
  // title: the search renders titles as text and calls string
  // methods on them, so a non-string must never leak through.
  return data.ids
    .map((id) => {
      const mapped = titles[id];
      return { id, title: (typeof mapped === 'string' ? mapped : '') || cached[id] || '' };
    })
    .filter((entry) => entry.title);
};

// Lightweight list fetch for the hero link and title search: the API
// returns ids and titles only (no article bodies), which keeps the
// search responsive even when the article cache is cold.
export const fetchArticleTitles = async (lang) => {
  const data = await fetchJson(`${LIST_ENDPOINT}?o=titles${langQuery(lang)}`, t('articleTitlesFetchFailed'));
  if (!Array.isArray(data?.ids) || !data.ids.length) {
    throw new Error(t('latestNotFound'));
  }
  return data;
};

// The full list (with pre-cached article bodies) exists only in
// Japanese. Every page uses the titles endpoint as its list
// source (see useBlog); this remains as the Japanese last-resort
// fallback when the titles response is unavailable.
// Static titles file written next to the article shells at build
// time. Same shape as the ?o=titles response; the caller still
// refreshes from the API in the background. Null when absent
// (staging, local dev) so the caller falls back to the API.
export const fetchStaticTitles = async (lang) => {
  try {
    const name = lang === 'en' || lang === 'zh' ? `titles.${lang}.json` : 'titles.json';
    const response = await fetch(`${import.meta.env.BASE_URL}${name}`);
    if (!response.ok) return null;
    const data = await response.json();
    return Array.isArray(data?.ids) && data.ids.length ? data : null;
  } catch {
    return null;
  }
};

export const fetchArticleList = async () => {
  const data = await fetchJson(LIST_ENDPOINT, t('articleListFetchFailed'));
  if (!Array.isArray(data?.ids) || !data.ids.length) {
    throw new Error(t('latestNotFound'));
  }
  return data;
};
