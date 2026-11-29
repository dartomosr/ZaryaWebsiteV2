import { setupServer } from 'msw/node';
import { newsHandlers } from './news.js';
import { updatesHandler } from './updates.js';
export const server = setupServer(
  ...newsHandlers('http://localhost:3000/api/'),
  updatesHandler('http://localhost:3000/api/'),
);
