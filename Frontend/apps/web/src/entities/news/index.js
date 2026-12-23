// Модуль index.js — операции раздела news.
export { getNews, getNewsPublication, LOAD_ERROR } from './api/news.js';
export { useLatestNews, useNewsFeed } from './model/useNewsQueries.js';
export { NewsCard } from './ui/NewsCard.jsx';
