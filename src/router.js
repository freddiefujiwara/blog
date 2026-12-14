import { createRouter, createWebHistory } from 'vue-router'
import BlogView from './pages/BlogView.vue'
import TagView from './pages/TagView.vue'
import { captureShareTokenFromUrl } from './services/auth'
import {
  DEFAULT_LANG,
  applyRouteLang,
  localizedPath,
  resolveViewerLang
} from './services/i18n'

const BASE = import.meta.env.BASE_URL

// Capture the staging credential before Vue Router snapshots the URL.
// Removing it after mount lets the initial navigation restore the hash.
captureShareTokenFromUrl()

// One mechanism carries the language: an optional :lang segment
// (en|zh) in front of the Japanese routes. Japanese URLs keep their
// existing shape with no prefix; translated pages live under
// /en/… and /zh/…. The lang-home record exists because a bare /en
// would otherwise match the article route with id "en".
const router = createRouter({
  history: createWebHistory(BASE),
  // Without scrollBehavior the browser keeps the scroll offset
  // across navigations: following the prev/next pager at the
  // foot of an article lands the reader at the foot of the next
  // article, who then has to scroll all the way back up. Start
  // every navigation at the top instead; back/forward restores
  // the position the reader left. Fragment targets (#h-…) are
  // not handled here: ArticleContent scrolls to the heading
  // once the article has rendered. A navigation that carries a
  // fragment must therefore not scroll at all — returning the
  // top here would yank the reader back up when a browser
  // routes a table-of-contents tap through the router (iOS
  // Safari fires popstate for hash changes; the first version
  // of this function did exactly that).
  scrollBehavior: (to, from, savedPosition) => {
    if (savedPosition) return savedPosition;
    if (to.hash) return false;
    return { top: 0 };
  },
  routes: [
    { path: '/', name: 'home', component: BlogView },
    { path: '/:lang(en|zh)', name: 'lang-home', component: BlogView },
    // Registered before the article routes so "tag" is not read as an article id.
    { path: '/:lang(en|zh)?/tag/:tag', name: 'tag', component: TagView, props: true },
    { path: '/:lang(en|zh)?/:id', name: 'post', component: BlogView, props: true },
  ],
})

// The URL is the single source of truth for language. A
// language-less URL whose viewer resolves to English or Chinese —
// the stored switcher choice, then the browser's language, in
// the order initLang uses — is replaced by the same page under
// that language's prefix, so a translated UI can never sit on a
// Japanese URL. The redirect cannot loop: its target always
// carries a language, prefixed routes never redirect, and a
// Japanese resolution stays where it is. The query (e.g. the
// legacy ?id=) and the hash ride along.
router.beforeEach((to) => {
  if (!to.params.lang) {
    const viewer = resolveViewerLang()
    if (viewer !== DEFAULT_LANG) {
      return {
        path: localizedPath(to.path, viewer),
        query: to.query,
        hash: to.hash,
        replace: true
      }
    }
  }
  // The route language drives both the article language and the
  // UI language (services/i18n). Applied before each navigation
  // that is not redirected, so the views already render in the
  // route's language.
  applyRouteLang(to.params.lang)
})

export default router
