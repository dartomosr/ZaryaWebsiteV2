import { readFile } from 'node:fs/promises';
import { setupServer } from 'msw/node';
import { mockHandlers } from './handlers.js';

/** @param {string} name */
async function loadAsset(name) {
  const contents = await readFile(new URL('./assets/' + name, import.meta.url));
  return Uint8Array.from(contents).buffer;
}

export const server = setupServer(
  ...mockHandlers('http://localhost:3000/api/', loadAsset),
);
