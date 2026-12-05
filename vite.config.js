import { defineConfig } from 'vite';
import vue from '@vitejs/plugin-vue';
import { fileURLToPath } from 'node:url';

export default defineConfig(({ mode }) => ({
  plugins: [vue()],
  base: '/blog/',
  ...(mode === 'staging' ? {
    build: { rolldownOptions: { input: {
      blog: fileURLToPath(new URL('./index.html', import.meta.url)),
      share: fileURLToPath(new URL('./share/index.html', import.meta.url)),
    } } },
  } : {}),
  test: {
    environment: 'jsdom',
    setupFiles: ['./tests/setup.js']
  }
}));
