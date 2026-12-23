// Модуль handlers.js — операции раздела mocks.
import { accountHandlers } from './account-handlers.js';
import { mediaHandlers } from './media.js';
import { discussionHandlers } from './discussion.js';
import { newsHandlers } from './news.js';
import { faqHandler, pressKitHandler } from './site-content.js';
import { updatesHandlers } from './updates.js';

// mockHandlers — формирует набор обработчиков MSW.
// Вход: baseUrl — Base Url; loadAsset — Load медиафайл; scenario — Scenario.
// Результат: результат операции mockHandlers.
/**
 * @param {string} baseUrl
 * @param {import('./media.js').LoadMockAsset} loadAsset
 * @param {string} [scenario]
 */
export function mockHandlers(baseUrl, loadAsset, scenario = 'default') {
  const discussion = discussionHandlers(baseUrl);
  return [
    ...newsHandlers(baseUrl, scenario),
    ...accountHandlers(baseUrl, discussion.deleteContributions),
    ...discussion.handlers,
    ...updatesHandlers(baseUrl, scenario),
    faqHandler(baseUrl, scenario),
    pressKitHandler(baseUrl, scenario),
    ...mediaHandlers(baseUrl, loadAsset, scenario),
  ];
}
