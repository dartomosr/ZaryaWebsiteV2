// Модуль media.js — операции раздела mocks.
import {
  previewSnapshot,
  archiveHeaders,
  archiveName,
} from './presskit-archive.js';
import { http, HttpResponse } from 'msw/http';
import { delay } from 'msw/utils/delay';
import { publicationResponse } from './publication.js';

export const mediaFiles = new Map([
  ['eos', 'eos.webp'],
  ['map', 'map.webp'],
  ['mission', 'mission.webp'],
]);

/** @typedef {(name: string) => Promise<ArrayBuffer | undefined>} LoadMockAsset */

// mediaHandlers — обслуживает тестовые запросы файлов.
// Вход: baseUrl — Base Url; loadAsset — Load медиафайл; scenario — Scenario.
// Результат: результат операции mediaHandlers.
/**
 * @param {string} baseUrl
 * @param {LoadMockAsset} loadAsset
 * @param {string} scenario
 */
export function mediaHandlers(baseUrl, loadAsset, scenario) {
  const imageRoutes = new Set([
    new URL('/api/images/:id', baseUrl).href,
    new URL('images/:id', baseUrl).href,
  ]);
  const images = Array.from(imageRoutes, (url) =>
    http.get(url, async ({ params }) => {
      const id = typeof params.id === 'string' ? params.id : '';
      const isNewsPhoto = /^news-photo-\d+$/.test(id);
      if (
        import.meta.env?.VITE_SHARED_PUBLICATIONS &&
        scenario === 'default' &&
        (isNewsPhoto || /^[a-f0-9-]{36}$/.test(id))
      ) {
        return fetch('/__zarya/images/' + id);
      }
      const name = isNewsPhoto ? id + '.jpg' : mediaFiles.get(id);
      if (!name || ['empty', 'error', 'network-error'].includes(scenario)) {
        return publicationResponse(scenario, undefined);
      }
      if (scenario === 'slow') {
        await delay(1500);
      }
      const bytes = await loadAsset(name);
      if (!bytes) {
        return publicationResponse(scenario, undefined);
      }
      return new HttpResponse(bytes, {
        headers: { 'Content-Type': isNewsPhoto ? 'image/jpeg' : 'image/webp' },
      });
    }),
  );
  const archive = http.get(
    new URL('presskit/archive/:id', baseUrl).href,
    async ({ params }) => {
      if (
        params.id !== previewSnapshot ||
        ['empty', 'error', 'network-error'].includes(scenario)
      ) {
        return publicationResponse(scenario, undefined);
      }
      if (scenario === 'slow') {
        await delay(1500);
      }
      const bytes = await loadAsset(archiveName);
      if (!bytes) {
        return publicationResponse(scenario, undefined);
      }
      return new HttpResponse(bytes, {
        headers: archiveHeaders(bytes.byteLength),
      });
    },
  );
  return [...images, archive];
}
