<template>
  <div v-if="message && loading" class="status status-loading" role="status" aria-busy="true">
    <p class="status-loading-line">
      <span class="loading-spinner" aria-hidden="true"></span>{{ message }}
    </p>
    <div class="article-skeleton" aria-hidden="true">
      <div class="skeleton-bar skeleton-title"></div>
      <div class="skeleton-bar"></div>
      <div class="skeleton-bar"></div>
      <div class="skeleton-bar"></div>
      <div class="skeleton-bar skeleton-short"></div>
      <div class="skeleton-bar skeleton-heading"></div>
      <div class="skeleton-bar"></div>
      <div class="skeleton-bar"></div>
      <div class="skeleton-bar"></div>
      <div class="skeleton-bar skeleton-short"></div>
      <div class="skeleton-bar skeleton-heading"></div>
      <div class="skeleton-bar"></div>
      <div class="skeleton-bar"></div>
      <div class="skeleton-bar"></div>
      <div class="skeleton-bar skeleton-short"></div>
    </div>
  </div>
  <p v-else-if="message" class="status">
    {{ message }}
  </p>
</template>

<script setup>
defineProps({
  message: {
    type: String,
    default: ''
  },
  loading: {
    type: Boolean,
    default: false
  }
});
</script>
