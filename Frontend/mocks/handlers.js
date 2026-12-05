import { http, HttpResponse } from 'msw/http';
import { mediaHandlers } from './media.js';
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
    http.get(new URL('auth/session', baseUrl).href, () =>
      HttpResponse.json({
        state: 'anonymous',
        user: null,
        capabilities: {
          canComment: false,
          canReact: false,
          canUseCms: false,
          canModerate: false,
          canManageUsers: false,
        },
      }),
    ),
    ...newsHandlers(baseUrl, scenario),
    ...updatesHandlers(baseUrl, scenario),
    faqHandler(baseUrl, scenario),
    pressKitHandler(baseUrl, scenario),
    ...mediaHandlers(baseUrl, loadAsset, scenario),
  ];
}
