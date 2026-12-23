<template>
  <div>
    <nav class="site-nav">
      <a class="brand" :href="topHomeHref">{{ t('siteTitle') }}</a>
      <ul>
        <li><a :href="topHomeHref" @click="trackNavClick('top')">{{ t('navTop') }}</a></li>
        <li class="nav-section"><a :href="topProfileHref" @click="trackNavClick('about')">{{ t('navProfile') }}</a></li>
        <li class="nav-section"><a :href="topActivityHref" @click="trackNavClick('activity')">{{ t('navActivity') }}</a></li>
        <li class="nav-section"><a :href="topContactHref" @click="trackNavClick('contact')">{{ t('navContact') }}</a></li>
        <li><a :href="blogHomeHref" class="active" aria-current="page" @click="trackNavClick('blog')">{{ t('navBlog') }}</a></li>
        <li><a href="https://freddiefujiwara.com/everything-i-own/" @click="trackNavClick('list')">{{ t('navList') }}</a></li>
        <li class="nav-lang"><LanguageSwitcher placement="nav" /></li>
      </ul>
    </nav>
    <header class="header hero">
      <router-link
        :to="heroPath"
        class="hero-inner hero-link"
      >
        <p class="hero-place">KAWAGUCHI — BLOG</p>
        <h1><span class="h1-name">{{ t('siteName') }}</span><span class="h1-sep" aria-hidden="true">｜</span><span class="h1-role">{{ t('siteRole') }}</span></h1>
      </router-link>
    </header>
    <div v-if="showLogin" class="login-gate">
      <p>{{ t('signInRequired') }}</p>
      <div ref="signInButton" class="login-button"></div>
      <p v-if="signInError" class="login-error">{{ signInError }}</p>
    </div>
    <div v-else class="layout" :class="{ 'layout--article': isArticleLayout }">
      <div class="list-search">
        <TitleSearch :articles="searchableArticles" :state="searchState" />
      </div>
      <TagIndex :tags="tagIndex" />
      <router-view />
      <footer class="site-footer">
        <div class="foot-groups">
          <div class="foot-group">
            <p class="foot-group-title">{{ t('footerSite') }}</p>
            <div class="foot-links">
              <a :href="topHomeHref" target="_blank" rel="noopener">{{ t('navTop') }} <span class="arr">↗</span></a>
              <a :href="footerBlogHref" target="_blank" rel="noopener">{{ t('navBlog') }} <span class="arr">↗</span></a>
              <a href="https://freddiefujiwara.com/everything-i-own/" target="_blank" rel="noopener">{{ t('footerBelongings') }} <span class="arr">↗</span></a>
              <a href="https://freddiefujiwara.com/bucket-list/" target="_blank" rel="noopener">{{ t('footerBucketList') }} <span class="arr">↗</span></a>
            </div>
          </div>
          <div class="foot-group">
            <p class="foot-group-title">{{ t('footerSns') }}</p>
            <div class="foot-links">
              <a href="https://www.instagram.com/freddiefujiwara" target="_blank" rel="noopener">Instagram <span class="arr">↗</span></a>
              <a href="https://x.com/freddiefujiwara" target="_blank" rel="noopener">X <span class="arr">↗</span></a>
              <a href="https://www.facebook.com/freddiefujiwara" target="_blank" rel="noopener">Facebook <span class="arr">↗</span></a>
              <a href="https://www.tiktok.com/@freddiefujiwara" target="_blank" rel="noopener">TikTok <span class="arr">↗</span></a>
              <a href="https://xhslink.cn/m/AuUUDYvFdOI" target="_blank" rel="noopener">小红书 <span class="arr">↗</span></a>
            </div>
          </div>
          <div class="foot-group">
            <p class="foot-group-title">{{ t('footerReviews') }}</p>
            <div class="foot-links">
              <a href="https://www.google.com/maps/contrib/105456242747265663411/reviews" target="_blank" rel="noopener">{{ t('footerGoogleReviews') }} <span class="arr">↗</span></a>
              <a href="https://review.travel.rakuten.co.jp/reviewer/fumikazufujiwara" target="_blank" rel="noopener">{{ t('footerRakutenReviews') }} <span class="arr">↗</span></a>
              <a href="https://tabelog.com/rvwr/zegenvs/" target="_blank" rel="noopener">{{ t('footerTabelogReviews') }} <span class="arr">↗</span></a>
              <a href="https://retty.me/user/50281/" target="_blank" rel="noopener">{{ t('footerRettyReviews') }} <span class="arr">↗</span></a>
            </div>
          </div>
          <div class="foot-group">
            <p class="foot-group-title">{{ t('footerProfile') }}</p>
            <div class="foot-links">
              <a href="https://github.com/freddiefujiwara" target="_blank" rel="noopener">GitHub <span class="arr">↗</span></a>
              <a href="https://zenn.dev/freddiefujiwara" target="_blank" rel="noopener">Zenn <span class="arr">↗</span></a>
              <a href="https://linkedin.com/in/freddiefujiwara" target="_blank" rel="noopener">LinkedIn <span class="arr">↗</span></a>
              <a href="https://youtrust.jp/users/freddiefujiwara" target="_blank" rel="noopener">YOUTRUST <span class="arr">↗</span></a>
              <a href="https://angl.jp/freddiefujiwara" target="_blank" rel="noopener">ANGEL PORT <span class="arr">↗</span></a>
              <a href="https://fril.jp/shop/freddiefujiwara" target="_blank" rel="noopener">ラクマ <span class="arr">↗</span></a>
            </div>
          </div>
          <div class="foot-group">
            <p class="foot-group-title">{{ t('footerTools') }}</p>
            <div class="foot-links">
              <a href="https://freddiefujiwara.com/xuexi/" target="_blank" rel="noopener">{{ t('toolXuexi') }} <span class="arr">↗</span></a>
              <a href="https://freddiefujiwara.com/openapi-fetch/" target="_blank" rel="noopener">openapi-fetch <span class="arr">↗</span></a>
              <a href="https://freddiefujiwara.com/md2img/" target="_blank" rel="noopener">{{ t('toolMd2img') }} <span class="arr">↗</span></a>
              <a href="https://freddiefujiwara.com/portfolio-treemap/" target="_blank" rel="noopener">{{ t('toolPortfolio') }} <span class="arr">↗</span></a>
              <a href="https://freddiefujiwara.com/dtgwt/" target="_blank" rel="noopener">{{ t('toolDtgwt') }} <span class="arr">↗</span></a>
              <a href="https://freddiefujiwara.com/node-qict/" target="_blank" rel="noopener">{{ t('toolQict') }} <span class="arr">↗</span></a>
              <a href="https://freddiefujiwara.com/smtc/" target="_blank" rel="noopener">{{ t('toolSmtc') }} <span class="arr">↗</span></a>
              <a href="https://freddiefujiwara.com/dtdt/" target="_blank" rel="noopener">{{ t('toolDtdt') }} <span class="arr">↗</span></a>
            </div>
          </div>
        </div>
        <div v-if="shareAdminVisible" class="share-admin">
          <p class="share-admin-title">{{ t('shareLinkTitle') }}</p>
          <p class="share-admin-note">{{ t('shareLinkNote') }}</p>
          <button type="button" class="share-admin-button" :disabled="shareIssuing" @click="issueShare">
            {{ t(shareUrl ? 'shareLinkReissue' : 'shareLinkIssue') }}
          </button>
          <div v-if="shareUrl" class="share-admin-result">
            <input ref="shareCopyInput" class="share-admin-url" type="text" readonly :value="shareUrl" @focus="$event.target.select()" />
            <button type="button" class="share-admin-button" @click="copyShareUrl">
              {{ shareCopied ? t('shareLinkCopied') : t('shareLinkCopy') }}
            </button>
            <p class="share-admin-expires">{{ t('shareLinkExpires') }}: {{ shareExpiresText }}</p>
          </div>
          <p v-if="shareCopyFailed" class="login-error" role="status">{{ t('shareLinkCopyFailed') }}</p>
          <p v-if="shareError" class="login-error">{{ shareError }}</p>
        </div>
        <div class="foot-lang">
          <LanguageSwitcher />
        </div>
        <p class="copy">© {{ year }} 藤原史和（Fumikazu Fujiwara）— freddiefujiwara.com</p>
      </footer>
    </div>
  </div>
</template>

<script setup>
import { computed, ref, onMounted, onBeforeUnmount, nextTick, watch } from 'vue';
import { useRoute } from 'vue-router';
import TitleSearch from './components/TitleSearch.vue';
import LanguageSwitcher from './components/LanguageSwitcher.vue';
import TagIndex from './components/TagIndex.vue';
import { blogHomeUrl, contentLang, currentLang, MESSAGES, SUPPORTED_LANGS, routeLang, t, topPageUrl } from './services/i18n';
import { buildSearchableArticles, fetchArticleTitles } from './services/api';
import { AuthRequiredError, canIssueShareLink, exchangeSession, issueShareLink, renderGoogleSignInButton } from './services/auth';
import { buildTagIndex, extractTagsMap, mergeTagsMaps } from './services/tags';
import { trackNavClick } from './analytics';
import { loadCachedList } from './services/listCache';
import { registerWebMcpTools } from './webmcp';
import { blogToolDeps, buildBlogTools } from './webmcpTools';
import { buildBlogWriteTools } from './webmcpWriteTools';
import { isStagingBuild } from './staging-banner';

const year = new Date().getFullYear();

// Layout variant: on article pages the search box and the tag
// index render below the article (the .layout--article ordering in
// style.css); on tag pages they are the page's controls and stay
// above the list. Every non-tag route is an article page.
const route = useRoute();
const isArticleLayout = computed(() => route.name !== 'tag');

// The nav's blog link is the blog's own root: on a translated page
// it stays inside that language instead of dropping back to the
// Japanese root.
const blogHomeHref = computed(() =>
  (routeLang.value ? `/blog/${routeLang.value}/` : '/blog/')
);

// Links out to the top page (and the footer's blog link) follow
// the UI language the reader is browsing in: the top page has
// real /en/ and /zh/ pages, so an English reader lands there
// instead of on the Japanese page. Japanese keeps today's URLs
// exactly. Links to the other apps stay language-neutral.
const topHomeHref = computed(() => topPageUrl(currentLang.value));
const topProfileHref = computed(() => topPageUrl(currentLang.value, '#about'));
const topActivityHref = computed(() => topPageUrl(currentLang.value, '#activity'));
const topContactHref = computed(() => topPageUrl(currentLang.value, '#contact'));
const footerBlogHref = computed(() => blogHomeUrl(currentLang.value));

// The static document.title is the site title; article pages
// replace it with the article's own (untranslated) title and tag
// pages with theirs. When the UI language changes, only a title
// that is still one of the site titles follows the new language.
const SITE_TITLES = new Set(SUPPORTED_LANGS.map((lang) => MESSAGES[lang].siteTitle));
watch(currentLang, () => {
  if (SITE_TITLES.has(document.title)) {
    document.title = t('siteTitle');
  }
});
onMounted(() => {
  if (SITE_TITLES.has(document.title)) {
    document.title = t('siteTitle');
  }
});

// Cumulative 川口の歌 play count for the header nav, read from the
// top site's music-count.json. Stays null (and renders nothing)
// until a valid count arrives; any failure keeps it hidden.

// Same destination as the footer's "最新記事（トップ）へ戻る" link:
// the first id in the article list is the latest article. The path
// follows the page's language, so the hero on a translated page
// links to the latest article in that language.
const latestArticleId = ref('');
const latestArticlePath = computed(() => {
  if (!latestArticleId.value) {
    return '';
  }
  const prefix = routeLang.value ? `/${routeLang.value}` : '';
  return `${prefix}/${latestArticleId.value}`;
});
// The hero is always a link: while the latest article is not known
// yet (titles still loading, or the fetch failed), it points at the
// language's home instead, which resolves to the latest article
// once it loads. A non-link hero left readers tapping a dead band.
const heroPath = computed(() =>
  latestArticlePath.value || (routeLang.value ? `/${routeLang.value}` : '/')
);
const searchableArticles = ref([]);
const searchState = ref('loading');
// Tag index, fed by the same titles payload as the search. It
// renders below the article on article pages and above the list
// on tag pages (see isArticleLayout). Stays empty (and renders
// nothing) until the payload carries tags, so older API responses
// change nothing visually.
const tagsMap = ref({});
const tagIndex = computed(() =>
  buildTagIndex(searchableArticles.value, tagsMap.value)
);

// Loads the titles payload in the current content language: it
// feeds the hero link, the title search and the tag index. Primed
// from the list cached on the previous visit (per language) so the
// search is usable immediately; the fetch refreshes it.
// Staging sign-in gate: the staging backend refuses reads without
// a session, so the first data load answers "unauthorized" and the
// gate below replaces the article layout (the same call-then-gate
// flow as the other auth-gated apps). Production builds never
// enter this state: their backend answers normally.
const showLogin = ref(false);
const signInButton = ref(null);
const signInError = ref('');

// Only called from the showLogin watcher after nextTick, when the
// gate (and its button container) is rendered.
const startSignIn = async () => {
  try {
    await renderGoogleSignInButton(signInButton.value, async (credential) => {
      try {
        await exchangeSession(credential);
        signInError.value = '';
        showLogin.value = false;
        shareAdminVisible.value = canIssueShareLink();
        loadTitles();
      } catch {
        signInError.value = t('signInFailed');
      }
    });
  } catch {
    signInError.value = t('signInFailed');
  }
};

// The sign-in button only exists once the gate is shown; render it
// as soon as the gate replaces the layout.
watch(showLogin, (visible) => {
  if (visible) {
    nextTick(() => startSignIn());
  }
});

// Share-link issuer (staging, signed-in owner only): minting a
// link shows it here with its expiry; the previous link stops
// working the moment a new one is minted.
const shareAdminVisible = ref(false);
const shareUrl = ref('');
const shareCopyInput = ref(null);
const shareCopyFailed = ref(false);
const shareExpiresText = ref('');
const shareError = ref('');
const shareCopied = ref(false);
const shareIssuing = ref(false);

const issueShare = async () => {
  shareIssuing.value = true;
  shareError.value = '';
  shareCopied.value = false;
  try {
    const { url, expiresAt } = await issueShareLink();
    shareCopyFailed.value = false;
    shareUrl.value = url;
    shareExpiresText.value = new Date(expiresAt).toLocaleDateString(
      currentLang.value === 'zh' ? 'zh-CN' : currentLang.value,
      { year: 'numeric', month: 'numeric', day: 'numeric' }
    );
  } catch {
    shareError.value = t('shareIssueFailed');
  } finally {
    shareIssuing.value = false;
  }
};

// The copy button only renders once a share URL exists.
const copyShareUrl = async () => {
  const url = shareUrl.value;
  let copied = false;
  try {
    await navigator.clipboard.writeText(url);
    copied = true;
  } catch {
    shareCopyInput.value?.focus();
    shareCopyInput.value?.select();
    try { copied = !!shareCopyInput.value && document.execCommand('copy') === true; } catch { /* manual copy */ }
  }
  if (shareUrl.value !== url) return;
  shareCopied.value = copied;
  shareCopyFailed.value = !copied;
};

const loadTitles = async () => {
  const lang = contentLang.value;
  const cached = loadCachedList(lang);
  if (cached?.ids?.length) {
    latestArticleId.value = cached.ids[0];
    searchableArticles.value = buildSearchableArticles(cached);
    tagsMap.value = mergeTagsMaps(tagsMap.value, extractTagsMap(cached));
    if (searchableArticles.value.length) {
      searchState.value = 'ready';
    }
  }
  try {
    const data = await fetchArticleTitles(lang);
    if (data?.ids?.[0]) {
      latestArticleId.value = data.ids[0];
    }
    searchableArticles.value = buildSearchableArticles(data);
    tagsMap.value = mergeTagsMaps(tagsMap.value, extractTagsMap(data));
    searchState.value = 'ready';
  } catch (error) {
    // An unauthorized answer means there is no (valid) session:
    // switch to the sign-in gate instead of reporting a failure.
    if (error instanceof AuthRequiredError) {
      showLogin.value = true;
      return;
    }
    // If the fetch fails, primed data (when there is any) keeps the
    // search working; without it the search reports the failure
    // instead of pretending there are no hits. The hero falls back
    // to the home link until a later load succeeds.
    if (!searchableArticles.value.length) {
      searchState.value = 'failed';
    }
  } finally {
    shareAdminVisible.value = canIssueShareLink();
  }
};

onMounted(async () => {
  shareAdminVisible.value = canIssueShareLink();
  loadTitles();
});

// WebMCP: offer the blog's public reads (search, post, tags, current
// page) to AI agents in the browser as read-only tools, plus, on
// staging, the signed-in owner's one-article share tools. Browsers
// without WebMCP get nothing; the tools go away when the app unmounts.
let webMcpController = null;
onMounted(() => {
  const tools = buildBlogTools(blogToolDeps({
    getCurrentLang: () => contentLang.value,
    getRoute: () => route,
    origin: window.location.origin,
    base: import.meta.env.BASE_URL,
  }));
  // Owner tools (the one-article share) exist only where the owner can
  // sign in: staging builds. They answer only while signed in.
  if (isStagingBuild()) {
    tools.push(...buildBlogWriteTools({
      getCurrentPostId: () => (route.name === 'post' && typeof route.params.id === 'string' ? route.params.id : ''),
    }));
  }
  webMcpController = registerWebMcpTools(tools);
});
onBeforeUnmount(() => {
  if (webMcpController) webMcpController.abort();
});

// A language switch changes the URL prefix; the search, tag index
// and hero must follow into the new language's titles.
watch(routeLang, () => {
  loadTitles();
});
</script>

<style scoped>
.share-admin-button { border-color: var(--border); background: var(--surface, transparent); color: var(--text); }
.share-admin-button:hover { border-color: var(--primary); }
</style>
