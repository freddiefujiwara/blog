import { LIST_ENDPOINT } from '../constants';

export const ARTICLE_SHARE_TOKEN = /^a1\.[a-f0-9]{64}$/;

export const articleShareRequest = async (action, fields, options = {}) => {
  const response = await fetch(LIST_ENDPOINT, {
    method: 'POST',
    headers: { 'Content-Type': 'text/plain;charset=UTF-8' },
    body: JSON.stringify({ action, ...fields }),
    credentials: 'omit',
    referrerPolicy: 'no-referrer',
    cache: 'no-store',
    signal: options.signal,
  });
  if (!response.ok) throw new Error('unavailable');
  const data = await response.json();
  if (!data || data.error) throw new Error(data?.error || 'unavailable');
  return data;
};

export const newArticleShareToken = () => 'a1.' + Array.from(
  crypto.getRandomValues(new Uint8Array(32)), (value) => value.toString(16).padStart(2, '0')
).join('');

export const articleShareUrl = (token) =>
  `${location.origin}${import.meta.env.BASE_URL}share/#${token}`;

// This storage is tab-scoped and never read by the ordinary staging app.
// Keep reload working after replacing the bearer fragment (also frees # for the TOC).
export const captureArticleShareToken = () => {
  const key = 'blog:article-share:v1';
  const fragment = location.hash.slice(1);
  if (ARTICLE_SHARE_TOKEN.test(fragment)) {
    try { sessionStorage.setItem(key, fragment); } catch { /* in-memory read still works */ }
    history.replaceState(null, '', location.pathname);
    return fragment;
  }
  if (fragment && !/^(?:h-|item-)[a-f0-9]+(?:-\d+)?$/.test(fragment)) return '';
  try {
    const cached = sessionStorage.getItem(key) || '';
    return ARTICLE_SHARE_TOKEN.test(cached) ? cached : '';
  } catch { return ''; }
};
