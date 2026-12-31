import { mount } from '@vue/test-utils';
import { createPinia } from 'pinia';
import { expect, test } from 'vitest';
import App from './App.vue';

test('開始画面が表示される', () => {
  const app = mount(App, { global: { plugins: [createPinia()] } });
  expect(app.get('h1').text()).toBe('GPXから、雪山の滑走ログを。');
  expect(app.find('input[type=file]').exists()).toBe(true);
});
