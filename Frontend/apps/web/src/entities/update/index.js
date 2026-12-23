// Модуль index.js — операции раздела update.
export { getUpdatePublication, sectionTitles } from './api/updates.js';
/** @typedef {import('./api/updates.js').UpdateListItem} UpdateListItem */
export {
  useLatestUpdates,
  useUpdateDetails,
  useUpdatesFeed,
  useUpdateTopics,
} from './model/useUpdateQueries.js';
export { UpdateCard } from './ui/UpdateCard.jsx';
