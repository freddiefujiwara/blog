<template>
  <main class="share-reader">
    <p class="share-label">1記事限定の下書き共有</p>
    <p v-if="state === 'loading'" role="status">読み込み中…</p>
    <p v-else-if="state === 'unavailable'" role="status">この共有リンクは開けません。</p>
    <article v-else class="article-content">
      <h1>{{ title }}</h1>
      <template v-if="segments">
        <template v-for="(part, index) in segments" :key="index">
          <div v-if="part" v-html="part"></div>
          <TableOfContents v-if="index < segments.length - 1" :entries="toc" />
        </template>
      </template>
      <template v-else>
        <TableOfContents :entries="toc" />
        <div v-html="html"></div>
      </template>
    </article>
  </main>
</template>

<script setup>
import { computed, nextTick, onMounted, onUnmounted, ref } from 'vue';
import TableOfContents from '../components/TableOfContents.vue';
import { articleShareRequest, captureArticleShareToken } from '../services/articleShare';
import { extractTocFromHtml, splitHtmlAtTocMarkers } from '../services/markdown';
import { sharedArticleMarkup } from '../services/sharedArticleMarkup';

const state = ref('loading');
const title = ref('');
const html = ref('');
const toc = computed(() => extractTocFromHtml(html.value));
const segments = computed(() => splitHtmlAtTocMarkers(html.value));
const token = captureArticleShareToken();
const load = async () => {
  try {
    if (!token) throw new Error('unavailable');
    const result = await articleShareRequest('read_article_share', { token });
    if (typeof result.title !== 'string' || typeof result.markdown !== 'string' || !Array.isArray(result.images)) {
      throw new Error('unavailable');
    }
    html.value = sharedArticleMarkup(result.markdown, result.images);
    title.value = result.title;
    state.value = 'ready';
    await nextTick();
    document.getElementById(location.hash.slice(1))?.scrollIntoView();
  } catch {
    title.value = '';
    html.value = '';
    state.value = 'unavailable';
  }
};
const revalidate = (event) => {
  if (event.persisted) { state.value = 'loading'; load(); }
};
onMounted(() => { load(); window.addEventListener('pageshow', revalidate); });
onUnmounted(() => window.removeEventListener('pageshow', revalidate));
</script>

<style scoped>
.share-reader { max-width: 52rem; margin: 0 auto; padding: 1.25rem; }
.share-label { color: var(--muted, #59514a); font-size: .875rem; }
.share-reader :deep(img) { max-width: 100%; height: auto; }
</style>
