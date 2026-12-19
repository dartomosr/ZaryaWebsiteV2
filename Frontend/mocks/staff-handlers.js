import { moderationHandlers } from './moderation-handlers.js';
import { discussionHandlers } from './discussion.js';
import { newsHandlers } from './news.js';
import { updatesHandlers } from './updates.js';
import { accountHandlers } from './account-handlers.js';
import { adminHandlers } from './admin-handlers.js';

/** @param {string} baseUrl */
export function staffHandlers(baseUrl) {
  const discussion = discussionHandlers(baseUrl);
  return [
    ...accountHandlers(baseUrl, discussion.deleteContributions),
    ...adminHandlers(baseUrl),
    ...moderationHandlers(baseUrl),
    ...discussion.handlers,
    ...newsHandlers(baseUrl),
    ...updatesHandlers(baseUrl),
  ];
}
