import { http, HttpResponse } from 'msw/http';
import { delay } from 'msw/utils/delay';
import { publicationResponse } from './publication.js';

export const mediaFiles = new Map([
  ['eos', 'eos.webp'],
  ['map', 'map.webp'],
  ['mission', 'mission.webp'],
]);

export const previewSnapshot = 'zarya-preview';

/** @typedef {(name: string) => Promise<ArrayBuffer | undefined>} LoadMockAsset */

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
      const bytes = await loadAsset('zarya-presskit-preview.zip');
      if (!bytes) {
        return publicationResponse(scenario, undefined);
      }
      return new HttpResponse(bytes, {
        headers: {
          'Content-Type': 'application/zip',
          'Content-Disposition': 'attachment; filename="Zarya-PressKit.zip"',
          'Content-Length': String(bytes.byteLength),
          'Cache-Control': 'public, max-age=31536000, immutable',
          ETag: '"zarya-preview-v1"',
        },
      });
    },
  );
  return [...images, archive];
}
