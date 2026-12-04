import { network } from 'virtual:msw';
import { mockHandlers } from './handlers.js';
import { scenarios, unhandledApi } from './scenarios.js';
import { apiBaseUrl } from '../apps/web/src/shared/config/index.js';

const assets = import.meta.glob('./assets/*', {
  eager: true,
  query: '?url',
  import: 'default',
});

/** @param {string} name */
async function loadAsset(name) {
  const url = assets['./assets/' + name];
  if (typeof url !== 'string') {
    throw new Error('Ресурс демонстрации отсутствует: ' + name);
  }
  const response = await fetch(url);
  if (!response.ok) {
    throw new Error('Ресурс демонстрации недоступен: ' + name);
  }
  return response.arrayBuffer();
}

export async function enableMocking() {
  const scenario = import.meta.env.VITE_MOCK_SCENARIO || 'default';
  if (!scenarios.includes(scenario)) {
    throw new Error(`Неизвестный MSW-сценарий: ${scenario}`);
  }
  network.configure({
    handlers: mockHandlers(apiBaseUrl(), loadAsset, scenario),
    onUnhandledFrame: unhandledApi(apiBaseUrl()),
  });
  await network.enable();
}
