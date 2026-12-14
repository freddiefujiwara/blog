import { ref } from 'vue';
import { fetchArticleTitles, fetchStaticTitles } from '../services/api';
import { loadCachedList, saveCachedList } from '../services/listCache';
import { DEFAULT_LANG } from '../services/i18n';

export function useArticleList(onRefresh) {
  const articleIds = ref([]);
  const listTitles = ref({});
  let listTitlesLang = null;
  let listRefreshInFlight = false;
  let loadedListLang = null;

  // The titles response carries IDs and titles without the article bodies.
  const fetchTitlesForLang = (lang) =>
    (lang === DEFAULT_LANG ? fetchArticleTitles() : fetchArticleTitles(lang));

  const hasLoadedList = (lang) => articleIds.value.length > 0 && loadedListLang === lang;

  // Rebuilds the id -> title map from a list payload. Every list
  // response (full list, titles response, persisted list) carries
  // titles as an id-keyed map in the list's own language, so the
  // map is replaced wholesale whenever one arrives. A payload
  // without a map (older API responses) keeps the current map
  // within the same language, but never inherits one across a
  // language switch.
  const rememberListTitles = (data, lang) => {
    const titles = data?.titles;
    if (titles && typeof titles === 'object' && !Array.isArray(titles)) {
      listTitles.value = { ...titles };
      listTitlesLang = lang;
    } else if (listTitlesLang !== lang) {
      listTitles.value = {};
      listTitlesLang = lang;
    }
  };

  const applyListData = (data, lang) => {
    articleIds.value = data.ids;
    loadedListLang = lang;
    rememberListTitles(data, lang);
  };

  // Keep the same promise boundary for list refresh and fallback.
  const fetchListForLang = async (lang) => {
    const data = await fetchTitlesForLang(lang);
    return data;
  };

  const applyAndPersistList = (data, lang) => {
    applyListData(data, lang);
    saveCachedList(data, lang);
    return data.ids;
  };

  // Seeds the in-memory list from the list persisted on a previous visit and
  // refreshes it in the background, so repeat visits render immediately.
  // Returns true when the in-memory list came from the persisted cache (and
  // may therefore be stale).
  const primeListFromCache = (lang) => {
    if (hasLoadedList(lang)) {
      return false;
    }
    const cached = loadCachedList(lang);
    if (!cached) {
      return false;
    }
    applyListData(cached, lang);
    refreshArticleList(lang);
    return true;
  };

  const refreshArticleList = async (lang) => {
    if (listRefreshInFlight) {
      return;
    }
    listRefreshInFlight = true;
    try {
      const data = await fetchListForLang(lang);
      applyAndPersistList(data, lang);
      onRefresh(lang);
    } catch {
      // Keep showing the persisted list when the refresh fails.
    } finally {
      listRefreshInFlight = false;
    }
  };

  const getArticleList = async (lang) => {
    if (hasLoadedList(lang)) {
      return articleIds.value;
    }
    primeListFromCache(lang);
    if (hasLoadedList(lang)) {
      return articleIds.value;
    }
    // Prefer the built-in titles, then the API; refresh a quick result
    // in the background. If neither yields IDs, retry the live source.
    try {
      const data = (await fetchStaticTitles(lang)) || (await fetchTitlesForLang(lang));
      if (data?.ids?.length) {
        applyListData(data, lang);
        refreshArticleList(lang);
        return data.ids;
      }
    } catch {
      // Fall through to the last-resort fetch below.
    }
    const data = await fetchListForLang(lang);
    return applyAndPersistList(data, lang);
  };

  return { articleIds, listTitles, primeListFromCache, getArticleList, fetchListForLang, applyAndPersistList };
}
