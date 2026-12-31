import { createPinia } from 'pinia';
import { createApp } from 'vue';
import App from './App.vue';
import courses from './courses/japan.json?url';
import { setCourseSource } from './courses/load.ts';
import roads from './courses/roads.json?url';
import { useInstall } from './state/install.ts';
import { useUpdate } from './state/update.ts';
import './styles/base.css';
import './styles/fonts-ja.css';

setCourseSource({ courses, roads });
const pinia = createPinia();
useInstall(pinia).start();
// 開発サーバーには Service Worker が無い。
if (import.meta.env.PROD) useUpdate(pinia).start();
createApp(App).use(pinia).mount('#app');
