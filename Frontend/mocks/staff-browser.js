import { network } from 'virtual:msw';
import { loadAsset } from './browser-assets.js';
import { staffHandlers } from './staff-handlers.js';
import { unhandledApi } from './scenarios.js';
/** @param {string} baseUrl */
export async function enableMocking(baseUrl) {
  network.configure({
    handlers: staffHandlers(baseUrl, loadAsset),
    onUnhandledFrame: unhandledApi(baseUrl),
  });
  await network.enable();
}
