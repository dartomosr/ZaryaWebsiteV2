// Модуль server.js — операции раздела mocks.
import { setupServer } from 'msw/node';
import { mockHandlers } from './handlers.js';
import { loadAsset } from './node-assets.js';

export const server = setupServer(
  ...mockHandlers('http://localhost:3000/api/', loadAsset),
);
