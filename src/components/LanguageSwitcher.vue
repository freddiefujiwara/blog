<template>
  <div class="lang-switch" :class="{ 'lang-switch--nav': placement === 'nav' }" role="group" :aria-label="t('language')">
    <button
      v-for="option in LANG_OPTIONS"
      :key="option.value"
      type="button"
      class="lang-switch-button"
      :class="{ active: option.value === currentLang }"
      :aria-pressed="option.value === currentLang"
      @click="choose(option.value)"
    >{{ option.label }}</button>
    <details v-if="placement === 'nav'" ref="menuRef" class="lang-menu">
      <summary class="lang-menu-summary">{{ currentOption.label }} ▾</summary>
      <div class="lang-menu-list">
        <button
          v-for="option in LANG_OPTIONS"
          :key="option.value"
          type="button"
          class="lang-menu-button"
          :class="{ active: option.value === currentLang }"
          :aria-pressed="option.value === currentLang"
          @click="choose(option.value)"
        >{{ option.label }}</button>
      </div>
    </details>
  </div>
</template>

<script setup>
import { computed, ref } from 'vue';
import { useRoute, useRouter } from 'vue-router';
import { currentLang, localizedPath, setLang, t } from '../services/i18n';

// Where the switcher is rendered. "footer" (default) is the classic
// inline row at the end of the page. "nav" is the site-nav instance:
// it renders the same inline buttons plus a compact <details> menu
// showing only the current language; CSS folds the inline buttons
// away and shows the menu on narrow screens, so the one-line nav
// stays uncramped on phones.
const props = defineProps({
  placement: {
    type: String,
    default: 'footer'
  }
});

// Each language is offered under its own name, the convention
// language switchers follow; the labels are deliberately not
// dictionary entries.
const LANG_OPTIONS = [
  { value: 'ja', label: '日本語' },
  { value: 'en', label: 'English' },
  { value: 'zh', label: '中文' }
];

const route = useRoute();
const router = useRouter();
const menuRef = ref(null);

const currentOption = computed(
  () => LANG_OPTIONS.find((option) => option.value === currentLang.value) ?? LANG_OPTIONS[0]
);

// The switcher moves between the languages OF THE CURRENT PAGE:
// the same article, tag page or root under the chosen language's
// URL (Japanese without a prefix, English and Chinese under
// /en and /zh). The choice is also saved as the UI preference, so
// Japanese pages visited afterwards open in that UI language.
const choose = (lang) => {
  // Close the nav menu: an SPA navigation keeps <details> open.
  if (menuRef.value) menuRef.value.open = false;
  setLang(lang);
  const target = localizedPath(route.path, lang);
  if (target !== route.path) {
    router.push({ path: target, query: route.query, hash: route.hash });
  }
};
</script>
