import { createPinia } from 'pinia';
import { createApp } from 'vue';
import App from './App.vue';
import courses from './courses/japan.json?url';
import { setCourseSource } from './courses/load.ts';
import roads from './courses/roads.json?url';
import './styles/base.css';
import './styles/fonts-ja.css';

setCourseSource({ courses, roads });
createApp(App).use(createPinia()).mount('#app');
