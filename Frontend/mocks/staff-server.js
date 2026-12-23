// Модуль staff-server.js — операции раздела mocks.
import { setupServer } from 'msw/node';
import { loadAsset } from './node-assets.js';
import { staffHandlers } from './staff-handlers.js';
export const server = setupServer(
  ...staffHandlers('http://localhost:3000/api/', loadAsset),
);
