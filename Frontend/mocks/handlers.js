import { accountHandlers } from './login-session.js';
import { mediaHandlers } from './media.js';
import { discussionHandlers } from './discussion.js';
import { newsHandlers } from './news.js';
import { faqHandler, pressKitHandler } from './site-content.js';
import { updatesHandlers } from './updates.js';

/**
 * @param {string} baseUrl
 * @param {import('./media.js').LoadMockAsset} loadAsset
 * @param {string} [scenario]
 */
export function mockHandlers(baseUrl, loadAsset, scenario = 'default') {
  return [
    ...accountHandlers(baseUrl),
    ...newsHandlers(baseUrl, scenario),
    ...discussionHandlers(baseUrl),
    ...updatesHandlers(baseUrl, scenario),
    faqHandler(baseUrl, scenario),
    pressKitHandler(baseUrl, scenario),
    ...mediaHandlers(baseUrl, loadAsset, scenario),
  ];
}
