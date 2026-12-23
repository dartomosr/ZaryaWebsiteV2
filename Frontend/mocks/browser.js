// Модуль browser.js — операции раздела mocks.
import { network } from 'virtual:msw';
import { mockHandlers } from './handlers.js';
import { scenarios, unhandledApi } from './scenarios.js';
import { loadAsset } from './browser-assets.js';

// MSW 3.0.3 удерживает message.waitUntil до ответа в MessagePort.
// REQUEST обрабатывает сам MSW. Здесь подтверждаем только служебные сообщения.
const controlMessages = new Set([
  'INTEGRITY_CHECK_RESPONSE',
  'MOCKING_ENABLED',
  'KEEPALIVE_RESPONSE',
  'CLIENT_CLOSED',
]);

// acknowledgeWorker — подтверждает готовность обработчика запросов.
// Вход: source; data — исходные данные; ports.
// Результат: без возвращаемого значения.
/** @param {MessageEvent} event */
function acknowledgeWorker({ source, data, ports }) {
  if (
    !(source instanceof ServiceWorker) ||
    new URL(source.scriptURL).pathname !== '/mockServiceWorker.js' ||
    !controlMessages.has(data?.type)
  ) {
    return;
  }
  ports[0]?.postMessage(null);
  // После перезапуска воркер отвечает на keepalive, но уже не помнит вкладку.
  if (data.type === 'KEEPALIVE_RESPONSE') {
    source.postMessage('MOCK_ACTIVATE');
  }
}

// enableMocking — включает имитацию серверных запросов.
// Вход: baseUrl — Base Url.
// Результат: Promise — без возвращаемого значения.
/** @param {string} baseUrl */
export async function enableMocking(baseUrl) {
  const scenario = import.meta.env.VITE_MOCK_SCENARIO || 'default';
  if (!scenarios.includes(scenario)) {
    throw new Error(`Неизвестный MSW-сценарий: ${scenario}`);
  }
  network.configure({
    handlers: mockHandlers(baseUrl, loadAsset, scenario),
    onUnhandledFrame: unhandledApi(baseUrl),
  });
  const workers = navigator.serviceWorker;
  workers?.addEventListener('message', acknowledgeWorker);
  import.meta.hot?.dispose(() => {
    workers?.removeEventListener('message', acknowledgeWorker);
  });
  await network.enable();
}
