// Модуль staff-handlers.js — операции раздела mocks.
import { moderationHandlers } from './moderation-handlers.js';
import { discussionHandlers } from './discussion.js';
import { newsHandlers } from './news.js';
import { updatesHandlers } from './updates.js';
import { accountHandlers } from './account-handlers.js';
import { adminHandlers } from './admin-handlers.js';

import { cmsMediaHandlers } from './cms-media.js';

// staffHandlers — настраивает имитацию запросов сотрудников.
// Вход: baseUrl — Base Url; loadAsset — Load медиафайл.
// Результат: результат операции staffHandlers.
/** @param {string} baseUrl @param {import('./media.js').LoadMockAsset} loadAsset */
export function staffHandlers(baseUrl, loadAsset) {
  const discussion = discussionHandlers(baseUrl);
  return [
    ...accountHandlers(baseUrl, discussion.deleteContributions),
    ...adminHandlers(baseUrl),
    ...cmsMediaHandlers(baseUrl, loadAsset),
    ...moderationHandlers(baseUrl),
    ...discussion.handlers,
    ...newsHandlers(baseUrl),
    ...updatesHandlers(baseUrl),
  ];
}
