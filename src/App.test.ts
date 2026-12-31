import { mount } from '@vue/test-utils';
import { createPinia } from 'pinia';
import { expect, test } from 'vitest';
import App from './App.vue';

test('開始画面が表示される', () => {
  const app = mount(App, { global: { plugins: [createPinia()] } });
  expect(app.get('.brand').text()).toContain('YUKIATO');
  expect(app.get('h1').text()).toBe('滑った跡を、立体に。');
  expect(app.find('input[type=file]').exists()).toBe(true);
});
