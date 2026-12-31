import { fileURLToPath, URL } from 'node:url';
import vue from '@vitejs/plugin-vue';
import { VitePWA } from 'vite-plugin-pwa';
import { defineConfig } from 'vitest/config';
import { savedPage } from './vite.savedPage.ts';

export default defineConfig({
  plugins: [
    vue(),
    savedPage(),
    VitePWA({
      // 登録と更新の時機は src/state/update.ts で決める。新しい版は、合図があるまで待機する。
      injectRegister: false,
      registerType: 'prompt',
      manifest: {
        id: '/',
        name: 'YUKIATO',
        short_name: 'YUKIATO',
        description: '滑った跡を、立体に。GPXから、あの日の雪山を再現する。',
        lang: 'ja',
        display: 'standalone',
        // 色は src/styles/theme.css の --surface と --background(ライト)に合わせる。
        theme_color: '#ffffff',
        background_color: '#f3f3ff',
        icons: [
          { src: '/icon-192.png', sizes: '192x192', type: 'image/png' },
          { src: '/icon-512.png', sizes: '512x512', type: 'image/png' },
          { src: '/icon-512.png', sizes: '512x512', type: 'image/png', purpose: 'maskable' },
        ],
      },
      workbox: {
        // 日本語の書体は数が多いので先には読まず、使った分だけを下の runtimeCaching で残す。
        // 国土地理院の標高タイルは、見た場所の跡になるので端末に残さない。
        globPatterns: ['**/*.{js,css,html,json,svg,txt}', 'assets/barlow-condensed-latin-7*.woff2'],
        maximumFileSizeToCacheInBytes: 5 * 1024 * 1024,
        // 初めて開いたページから、すぐにオフラインの備えを効かせる。
        clientsClaim: true,
        runtimeCaching: [
          {
            urlPattern: ({ url, sameOrigin }) => sameOrigin && url.pathname.endsWith('.woff2'),
            handler: 'CacheFirst',
            options: { cacheName: 'fonts', expiration: { maxEntries: 300 } },
          },
        ],
      },
    }),
  ],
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
