import { mount } from '@vue/test-utils';
import { expect, test } from 'vitest';
import App from './App.vue';

test('仮のページが表示される', () => {
  expect(mount(App).get('h1').text()).toBe('滑走ログ 3D');
});
