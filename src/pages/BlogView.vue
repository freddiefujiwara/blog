<template>
  <div>
    <Teleport v-if="articleShareVisible" to="#article-share-slot">
      <ArticleShareButton :key="currentId" :article-id="currentId" :article-title="article.title" />
    </Teleport>
    <StatusMessage v-if="!article && !errorMessage" :message="t('loading')" loading />
    <NavigationLinks
      v-if="article"
      :prev-link="prevLink"
      :next-link="nextLink"
      :prev-title="prevTitle"
      :next-title="nextTitle"
      :top="true"
    />
    <p v-if="translationNotice" class="status article-translation-status" role="status">
      {{ t(translationNotice) }}
      <router-link :to="`/${currentId}`" @click="setLang('ja')">{{ t('readJapaneseOriginal') }}</router-link>
    </p>
    <ArticleContent v-if="!translationPending" :article="article" :article-html="articleHtml" :toc="toc" />
    <ShareLinks v-if="article && !translationPending" :title="article.title" :url="articleUrl" />
    <StatusMessage :message="errorMessage" />
    <NavigationLinks
      v-if="article"
      :prev-link="prevLink"
      :next-link="nextLink"
      :prev-title="prevTitle"
      :next-title="nextTitle"
    />
    <div v-if="article && articleIds.length > 0" class="footer-link">
      <router-link :to="`${langPrefix}/${articleIds[0]}`">{{ t('backToLatest') }}</router-link>
      &nbsp;|&nbsp;
      <a :href="RSS_ENDPOINT" target="_blank" rel="noopener noreferrer">RSS</a>
      &nbsp;|&nbsp;
      <a
        href="#"
        class="copy-link"
        @click.prevent="copyRSS"
      >{{ copyText }}</a>
    </div>
  </div>
</template>

<script setup>
import { ref, computed } from 'vue';
import { useRoute } from 'vue-router';
import ArticleShareButton from '../components/ArticleShareButton.vue';
import { canIssueShareLink } from '../services/auth';
import { useBlog } from '../composables/useBlog';
import { useRSS } from '../composables/useRSS';
import NavigationLinks from '../components/NavigationLinks.vue';
import ArticleContent from '../components/ArticleContent.vue';
import ShareLinks from '../components/ShareLinks.vue';
import StatusMessage from '../components/StatusMessage.vue';
import { RSS_ENDPOINT } from '../constants';
import { extractTocFromHtml } from '../services/markdown';
import { buildArticleUrl } from '../share';
import { contentLang, routeLang, setLang, t } from '../services/i18n';

const { article, articleHtml, articleIds, currentId, errorMessage, prevLink, nextLink, prevTitle, nextTitle } = useBlog();

const route = useRoute();
const articleShareVisible = computed(() => Boolean(
  article.value && currentId.value && article.value.id === currentId.value &&
  route.name === 'post' && !route.params.lang && canIssueShareLink()
));

const translationStatus = computed(() => (
  routeLang.value ? article.value?.translationStatus : undefined
));
const translationPending = computed(() => translationStatus.value === 'pending');
const translationNotice = computed(() => {
  if (translationPending.value) return 'translationPending';
  return translationStatus.value === 'stale' ? 'translationStale' : '';
});
const toc = computed(() => extractTocFromHtml(articleHtml.value));

// Share links point at the article's URL in the language it is
// being read in, and in-page links stay inside that language.
const langPrefix = computed(() => (routeLang.value ? `/${routeLang.value}` : ''));
// Only read while an article is displayed, so currentId is set.
const articleUrl = computed(() => buildArticleUrl(currentId.value, contentLang.value));
const { rssXml, fetchRSS } = useRSS();

// Derived from the copied flag so the label also follows a UI
// language switch while the confirmation is showing.
const copied = ref(false);
const copyText = computed(() => (copied.value ? t('copyDone') : t('copy')));

const copyRSS = async () => {
  // The RSS body is ~280KB, so it is fetched on the first copy
  // instead of on every article page view (useRSS caches it and
  // deduplicates concurrent fetches).
  await fetchRSS();
  if (!rssXml.value) return;
  try {
    await navigator.clipboard.writeText(rssXml.value);
    copied.value = true;
    setTimeout(() => {
      copied.value = false;
    }, 2000);
  } catch (err) {
    console.error('Failed to copy: ', err);
  }
};
</script>
