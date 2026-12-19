import { setupServer } from 'msw/node';
import { staffHandlers } from './staff-handlers.js';
export const server = setupServer(
  ...staffHandlers('http://localhost:3000/api/'),
);
