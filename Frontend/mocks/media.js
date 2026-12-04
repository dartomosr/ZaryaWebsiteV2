import { http, HttpResponse } from 'msw/http';
import { delay } from 'msw/utils/delay';
import { newsArticles } from './news-fixtures.js';
import { publicationResponse } from './publication.js';

export const mediaFiles = new Map([
  ['eos', 'eos.webp'],
  ['map', 'map.webp'],
  ['mission', 'mission.webp'],
]);

const newsPhotoIds = new Set(newsArticles.flatMap(({ photoIds }) => photoIds));

export const previewSnapshot = 'zarya-preview';

/** @typedef {(name: string) => Promise<ArrayBuffer>} LoadMockAsset */

/**
 * @param {string} baseUrl
 * @param {LoadMockAsset} loadAsset
 * @param {string} scenario
 */
export function mediaHandlers(baseUrl, loadAsset, scenario) {
  const image = http.get(
    new URL('images/:id', baseUrl).href,
    async ({ params }) => {
      const id = typeof params.id === 'string' ? params.id : '';
      const isNewsPhoto = newsPhotoIds.has(id);
      const name = isNewsPhoto ? id + '.jpg' : mediaFiles.get(id);
      if (!name || ['empty', 'error', 'network-error'].includes(scenario)) {
        return publicationResponse(scenario, undefined);
      }
      if (scenario === 'slow') {
        await delay(1500);
      }
      return new HttpResponse(await loadAsset(name), {
        headers: { 'Content-Type': isNewsPhoto ? 'image/jpeg' : 'image/webp' },
      });
    },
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
  return [image, archive];
}
