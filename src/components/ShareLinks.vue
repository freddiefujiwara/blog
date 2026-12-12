<template>
  <div class="share-links">
    <p class="share-heading">{{ t('shareHeading') }}</p>
    <div class="share-row">
      <a
        v-for="link in shareLinks"
        :key="link.key"
        class="share-pill"
        :href="link.href"
        target="_blank"
        rel="noopener noreferrer"
      >
        <svg v-if="link.key === 'x'" viewBox="0 0 24 24" aria-hidden="true"><path :d="SHARE_ICON_PATHS.x"/></svg>
        <svg v-else-if="link.key === 'facebook'" viewBox="0 0 24 24" aria-hidden="true"><path :d="SHARE_ICON_PATHS.facebook"/></svg>
        <svg v-else-if="link.key === 'line'" viewBox="0 0 24 24" aria-hidden="true"><path :d="SHARE_ICON_PATHS.line"/></svg>
        <svg v-else-if="link.key === 'threads'" viewBox="0 0 24 24" aria-hidden="true"><path :d="SHARE_ICON_PATHS.threads"/></svg>
        {{ link.label }}
      </a>
      <button type="button" class="share-pill share-copy" @click="copyUrl">
        <svg viewBox="0 0 24 24" aria-hidden="true"><path :d="SHARE_ICON_PATHS.copy"/></svg>
        {{ copyLabel }}
      </button>
    </div>
  </div>
</template>

<script setup>
import { computed, ref } from 'vue';
import { buildShareLinks } from '../share';
import { SHARE_ICON_PATHS } from '../shareIcons';
import { t } from '../services/i18n';

const props = defineProps({
  title: { type: String, default: '' },
  url: { type: String, default: '' }
});

const shareLinks = computed(() => buildShareLinks({ title: props.title, url: props.url }));

// The label is derived from the copied flag so it also follows a
// UI language switch while the confirmation is showing.
const copied = ref(false);
const copyLabel = computed(() => (copied.value ? t('copied') : t('copyLink')));

const copyUrl = async () => {
  try {
    await navigator.clipboard.writeText(props.url);
    copied.value = true;
    setTimeout(() => {
      copied.value = false;
    }, 2000);
  } catch (err) {
    console.error('Failed to copy: ', err);
  }
};
</script>
