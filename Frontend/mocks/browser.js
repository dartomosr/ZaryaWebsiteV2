import { network } from 'virtual:msw';
import { mockHandlers } from './handlers.js';
import { scenarios, unhandledApi } from './scenarios.js';
import { loadAsset } from './browser-assets.js';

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
  await network.enable();
}
