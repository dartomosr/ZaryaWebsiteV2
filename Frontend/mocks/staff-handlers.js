import { accountHandlers } from './account-handlers.js';
import { adminHandlers } from './admin-handlers.js';

/** @param {string} baseUrl */
export function staffHandlers(baseUrl) {
  return [...accountHandlers(baseUrl, () => {}), ...adminHandlers(baseUrl)];
}
