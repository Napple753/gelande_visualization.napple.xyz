import { fileURLToPath, URL } from 'node:url';
import vue from '@vitejs/plugin-vue';
import { defineConfig } from 'vitest/config';
import { savedPage } from './vite.savedPage.ts';

export default defineConfig({
  plugins: [vue(), savedPage()],
  resolve: {
    alias: { '@': fileURLToPath(new URL('./src', import.meta.url)) },
  },
  // 既定の 5173 は、同じホストの他のプロジェクトの開発サーバーが使う。
  // .devcontainer/devcontainer.json の forwardPorts と揃える。
  server: { port: 5174, strictPort: true },
  build: {
    // 書体は文字の範囲ごとに分かれている。CSS に埋め込むと、使わない範囲まで読み込ませてしまう。
    assetsInlineLimit: (file) => (/\.woff2?$/.test(file) ? false : undefined),
  },
  test: {
    environment: 'jsdom',
    include: ['src/**/*.test.ts'],
  },
});
