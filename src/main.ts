import { createPinia } from 'pinia';
import { createApp } from 'vue';
import App from './App.vue';
import courses from './courses/japan.json?url';
import { setCourseSource } from './courses/load.ts';
import areas from './courses/areas.json?url';
import roads from './courses/roads.json?url';
import { startAnalytics } from './lib/analytics.ts';
import { useInstall } from './state/install.ts';
import { useUpdate } from './state/update.ts';
import './styles/base.css';
import './styles/fonts-ja.css';

// 測定 ID は、公開するビルドのときにだけ .github/workflows/deploy.yml が渡す。
if (import.meta.env.PROD) startAnalytics(import.meta.env.VITE_GA_MEASUREMENT_ID);
setCourseSource({ courses, roads, areas });
const pinia = createPinia();
useInstall(pinia).start();
// 開発サーバーには Service Worker が無い。
if (import.meta.env.PROD) useUpdate(pinia).start();
createApp(App).use(pinia).mount('#app');
