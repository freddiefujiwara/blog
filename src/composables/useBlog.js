import { ref, computed, nextTick, onMounted, watch } from 'vue';
import { useRoute, useRouter } from 'vue-router';
import { readEmbeddedArticle } from '../services/embeddedArticle';
import { trackArticleRender } from '../analytics';
import { renderMarkdown } from '../services/markdown';
import { DEFAULT_LANG, contentLang, t } from '../services/i18n';
import { articleCacheKey, useArticleContent } from './useArticleContent';
import { useArticleList } from './useArticleList';
import {
  resolveArticleId,
  extractRequestedId,
  buildNavigationLinks
} from '../articleNavigation';

export function useBlog() {
  const route = useRoute();
  const router = useRouter();
  const loading = ref(false);
  const {
    article, currentId, errorMessage,
    cachedTitle, isDisplaying, clearCurrentArticle, adoptArticle, revalidateArticle,
    startArticleFetch, takeStartedArticle, getArticle, prefetch, refreshDisplayedArticleFromCache
  } = useArticleContent();
  const { articleIds, listTitles, primeListFromCache, getArticleList, fetchListForLang, applyAndPersistList } =
    useArticleList((lang) => {
      if (lang === contentLang.value) refreshDisplayedArticleFromCache(lang);
    });

  const articleHtml = computed(() => {
    if (!article.value) {
      return '';
    }
    // The article id lets per-item share rows point at the
      // canonical fragment URL instead of a bare #fragment.
      return renderMarkdown(article.value.markdown, contentLang.value, {
        articleId: article.value.id || currentId.value
      });
  });

  const navigationLinks = computed(() =>
    buildNavigationLinks(
      articleIds.value,
      currentId.value,
      contentLang.value === DEFAULT_LANG ? '' : `/${contentLang.value}`
    )
  );

  const prevLink = computed(() => navigationLinks.value.prevLink);
  const nextLink = computed(() => navigationLinks.value.nextLink);
  const prevTitle = computed(() =>
    listTitles.value[navigationLinks.value.prevId]
    || cachedTitle(navigationLinks.value.prevId, contentLang.value)
    || '');
  const nextTitle = computed(() =>
    listTitles.value[navigationLinks.value.nextId]
    || cachedTitle(navigationLinks.value.nextId, contentLang.value)
    || '');

  const prefetchNeighbours = (lang) => {
    const { prevId, nextId } = navigationLinks.value;
    prefetch([prevId, nextId], lang);
  };

  const getLocationContext = () => {
    // With a route, prepend /blog to match what resolveArticleId
    // expects (route.path starts with /). A language prefix the
    // route itself declares is stripped first: resolveArticleId
    // resolves article ids, and "en/<id>" is not one.
    let path;
    if (route) {
      const prefix = route.params?.lang ? `/${route.params.lang}` : '';
      const routePath = prefix && route.path.startsWith(prefix)
        ? route.path.slice(prefix.length) || '/'
        : route.path;
      path = routePath === '/' ? '/blog' : `/blog${routePath}`;
    } else {
      path = window.location.pathname;
    }
    return {
      path,
      search: window.location.search,
      hash: window.location.hash
    };
  };

  // Article ids whose display time has already been reported in
  // this session: one sample per article keeps the GA averages
  // focused on first displays instead of instant cache revisits.
  const reportedRenderIds = new Set();

  // Reports the article's display time once Vue has rendered the
  // body and the browser has had a frame to paint it. `startedAt`
  // is a performance.now() timestamp taken when the navigation
  // began; for the first article it is 0, because performance.now()
  // already counts from the start of the page load. `phases`
  // carries the two waits inside the total — the article list
  // and the article body — measured by loadArticleFromLocation,
  // so a slow display can be attributed to the leg that stalled.
  const reportArticleRender = (id, startedAt, phases = {}, lang = DEFAULT_LANG) => {
    const reportKey = articleCacheKey(lang, id);
    if (!id || reportedRenderIds.has(reportKey)) return;
    reportedRenderIds.add(reportKey);
    nextTick(() => {
      const report = () => trackArticleRender(performance.now() - startedAt, phases);
      const raf =
        typeof window !== 'undefined' && typeof window.requestAnimationFrame === 'function'
          ? window.requestAnimationFrame.bind(window)
          : null;
      if (raf) {
        raf(report);
      } else {
        report();
      }
    });
  };

  const loadArticleFromLocation = async (initial = false) => {
    if (loading.value) return;
    const startedAt = initial ? 0 : performance.now();
    // The language this load runs in, captured once: a language
    // switch mid-load starts its own load instead of mixing.
    const lang = contentLang.value;
    loading.value = true;
    try {
      const usedCachedList = primeListFromCache(lang);
      // On a direct article visit, start downloading the article right away
      // instead of waiting for the article list to arrive first.
      const requestedId = route
        ? route.params?.id || ''
        : extractRequestedId(getLocationContext());
      const embedded = requestedId ? readEmbeddedArticle(requestedId, lang) : null;
      if (requestedId && !embedded) {
        startArticleFetch(requestedId, lang);
      }
      const listStartedAt = performance.now();
      const listPromise = getArticleList(lang);
      // The list keeps resolving in the background even when the
      // article wins the race below; the rejection is surfaced by
      // whichever path ends up awaiting the promise.
      listPromise.catch(() => {});

      // A deep-linked article no longer waits for the list. The
      // list only decides which article an id-less URL means and
      // feeds the navigation links, and a successful article fetch
      // already proves the id names a real article (the API checks
      // folder membership itself), so the article is displayed as
      // soon as it arrives. The list still populates articleIds
      // through getArticleList's own side effects, so navigation
      // catches up on its own. An id the API refuses (an error
      // payload) or cannot fetch falls back to the list-based
      // resolution below, exactly as before.
      if (requestedId && !isDisplaying(requestedId, lang)) {
        // Match the list-based path below: the previous article
        // clears while the new one is on its way.
        clearCurrentArticle();
        if (embedded) {
          adoptArticle(lang, requestedId, embedded);
          reportArticleRender(requestedId, startedAt, { fetchMs: 0 }, lang);
          revalidateArticle(requestedId, lang, embedded);
          listPromise.then(() => prefetchNeighbours(lang), () => {});
          return;
        }
        const early = await takeStartedArticle(requestedId, lang);
        if (early) {
          adoptArticle(lang, requestedId, early);
          // No list_ms is reported: the list was not waited for,
          // so there is no list wait to attribute to this display.
          reportArticleRender(requestedId, startedAt, {
            fetchMs: performance.now() - listStartedAt
          }, lang);
          listPromise.then(() => prefetchNeighbours(lang), () => {});
          return;
        }
      }

      let ids = await listPromise;
      if (usedCachedList && requestedId && !ids.includes(requestedId)) {
        // The persisted list predates the requested article, so resolving
        // against it would fall back to a stale "newest" article and send
        // the reader to the wrong post. Fetch the fresh list first.
        try {
          const data = await fetchListForLang(lang);
          ids = applyAndPersistList(data, lang);
        } catch {
          // Keep the persisted list; the fallback below still applies.
        }
      }
      const listMs = performance.now() - listStartedAt;
      const articleId = resolveArticleId(ids, getLocationContext());
      if (!articleId) {
        throw new Error(t('latestNotFound'));
      }

      // The root routes (Japanese and translated alike) replace
      // themselves with the newest article's URL; an article route
      // whose id resolved differently does the same.
      const isRootRoute = route
        && (route.name === 'home' || route.name === 'lang-home' || route.path === '/');
      if (route && (isRootRoute || (route.params.id && route.params.id !== articleId))) {
        const params = route.params.lang
          ? { lang: route.params.lang, id: articleId }
          : { id: articleId };
        router.replace({ name: 'post', params });
        loading.value = false;
        return;
      }

      if (article.value && isDisplaying(articleId, lang)) {
        return;
      }
      clearCurrentArticle();
      const fetchStartedAt = performance.now();
      await getArticle(articleId, lang);
      const fetchMs = performance.now() - fetchStartedAt;
      reportArticleRender(articleId, startedAt, { listMs, fetchMs }, lang);
      prefetchNeighbours(lang);
    } finally {
      loading.value = false;
    }
  };

  const loadSafely = async (initial = false) => {
    try {
      await loadArticleFromLocation(initial);
    } catch (error) {
      errorMessage.value = error?.message ?? t('loadFailed');
    }
  };

  onMounted(() => loadSafely(true));

  watch(
    () => route?.path,
    () => loadSafely()
  );

  return {
    article,
    articleHtml,
    articleIds,
    currentId,
    errorMessage,
    prevLink,
    nextLink,
    prevTitle,
    nextTitle
  };
}
