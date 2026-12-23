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
    setupFiles: ['./tests/setup.js'],
    coverage: {
      provider: 'v8',
      reportsDirectory: './coverage',
      reporter: ['text', 'html'],
      include: ['src/**/*.{js,vue}'],
      all: true,
      thresholds: {
        lines: 100,
        functions: 100,
        branches: 100,
        statements: 100
      }
    }
  }
}));
