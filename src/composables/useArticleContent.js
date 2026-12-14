import { ref } from 'vue';
import { fetchArticle } from '../services/api';
import { fetchEmbeddedArticle, readEmbeddedArticle } from '../services/embeddedArticle';
import { DEFAULT_LANG } from '../services/i18n';

// Session content is partitioned by language, even when article IDs match.
export const articleCacheKey = (lang, id) => `${lang}:${id}`;

export function useArticleContent() {
  const article = ref(null);
  const currentId = ref('');
  const errorMessage = ref('');
  const articleCache = ref({});
  const pendingArticleFetches = new Map();
  let displayedLang = null;

  // Preserve the original API signature for Japanese content.
  const fetchArticleForLang = (id, lang) =>
    (lang === DEFAULT_LANG ? fetchArticle(id) : fetchArticle(id, lang));

  const fetchEmbeddedOrLive = (id, lang) =>
    fetchEmbeddedArticle(id, lang).then((data) => data || fetchArticleForLang(id, lang));

  const isDisplaying = (id, lang) => currentId.value === id && displayedLang === lang;
  const cachedTitle = (id, lang) => articleCache.value[articleCacheKey(lang, id)]?.title;

  // Starts fetching an article before the article list has arrived, so a
  // deep-linked article downloads in parallel with the list instead of
  // waiting for it. The pending promise is consumed by getArticle.
  const startArticleFetch = (id, lang) => {
    const key = articleCacheKey(lang, id);
    if (!id || articleCache.value[key] || pendingArticleFetches.has(key)) {
      return;
    }
    const promise = fetchEmbeddedOrLive(id, lang);
    // If the fetch ends up unused (e.g. the id is not in the list), its
    // rejection must not surface as an unhandled rejection.
    promise.catch(() => {});
    pendingArticleFetches.set(key, promise);
  };

  // Makes a fetched article the displayed one and remembers it in
  // the session cache.
  const adoptArticle = (lang, id, data) => {
    // A later visit should retry an incomplete translation, not pin
    // a pending notice or an older version for the whole session.
    if (!data?.translationStatus) articleCache.value[articleCacheKey(lang, id)] = data;
    article.value = data;
    currentId.value = id;
    displayedLang = lang;
    errorMessage.value = '';
    if (data?.title) {
      document.title = data.title;
    }
  };

  // After showing the embedded body, fetch the live version and
  // swap it in when it differs and the reader is still on it.
  const revalidateArticle = (id, lang, shown) => {
    fetchArticleForLang(id, lang)
      .then((data) => {
        if (!data || data.error) return;
        if (!isDisplaying(id, lang)) return;
        if (data.markdown !== shown.markdown || data.title !== shown.title) {
          adoptArticle(lang, id, data);
        } else if (!data.translationStatus) {
          articleCache.value[articleCacheKey(lang, id)] = data;
        }
      })
      .catch(() => {});
  };

  const getArticle = async (id, lang) => {
    const key = articleCacheKey(lang, id);
    if (articleCache.value[key]) {
      adoptArticle(lang, id, articleCache.value[key]);
      return;
    }
    const embedded = readEmbeddedArticle(id, lang) || (await fetchEmbeddedArticle(id, lang));
    if (embedded) {
      adoptArticle(lang, id, embedded);
      revalidateArticle(id, lang, embedded);
      return;
    }

    const pending = pendingArticleFetches.get(key);
    if (pending) {
      pendingArticleFetches.delete(key);
      try {
        adoptArticle(lang, id, await pending);
        return;
      } catch {
        // Fall through to a fresh fetch so error handling matches the
        // behavior when no early fetch was started.
      }
    }

    adoptArticle(lang, id, await fetchArticleForLang(id, lang));
  };

  // Clears the displayed article while its replacement is on its way.
  const clearCurrentArticle = () => {
    article.value = null;
    errorMessage.value = '';
  };

  const refreshDisplayedArticleFromCache = (lang) => {
    const fresh = currentId.value
      ? articleCache.value[articleCacheKey(lang, currentId.value)]
      : null;
    if (fresh && article.value && fresh !== article.value) {
      article.value = fresh;
      if (fresh.title) document.title = fresh.title;
    }
  };

  const prefetch = (ids, lang) => {
    ids.forEach((id) => {
      const key = articleCacheKey(lang, id);
      if (id && !articleCache.value[key]) {
        fetchEmbeddedOrLive(id, lang)
          .then((data) => {
            if (data && !data.translationStatus) articleCache.value[key] = data;
          })
          .catch(() => {
            // Ignore prefetch errors
          });
      }
    });
  };

  // Consumes the article fetch startArticleFetch began for a
  // deep-linked visit. Returns the article when it arrived as a
  // real article, and null when the fetch failed or the API
  // answered with an error payload (a document outside the blog
  // folder gets an error payload, not a failed request), so the
  // caller can fall back to resolving through the article list.
  const takeStartedArticle = async (id, lang) => {
    const key = articleCacheKey(lang, id);
    if (articleCache.value[key]) {
      return articleCache.value[key];
    }
    const pending = pendingArticleFetches.get(key);
    if (!pending) {
      return null;
    }
    pendingArticleFetches.delete(key);
    try {
      const data = await pending;
      return data && !data.error ? data : null;
    } catch {
      return null;
    }
  };

  return {
    article, currentId, errorMessage,
    cachedTitle, isDisplaying, clearCurrentArticle, adoptArticle, revalidateArticle,
    startArticleFetch, takeStartedArticle, getArticle, prefetch, refreshDisplayedArticleFromCache
  };
}
