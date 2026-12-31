// HTML で保存したページの入口。vite.savedPage.ts が 1 つのファイルにまとめる。
import { createPinia } from 'pinia';
import { createApp } from 'vue';
import App from '@/App.vue';
import { setCourseSource } from '@/courses/load.ts';
import '@/styles/base.css';
import { useDisplay } from '@/state/display.ts';
import type { SavedData } from './format.ts';

const saved: SavedData | null = JSON.parse(document.getElementById('saved')?.textContent || 'null');
setCourseSource(saved?.courses ?? null);
const pinia = createPinia();
useDisplay(pinia).useSaved(saved?.display);
createApp(App, { saved }).use(pinia).mount('#app');
