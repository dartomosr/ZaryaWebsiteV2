// Модуль presskit-download.js — операции раздела mocks.
import { loadAsset } from './node-assets.js';
import {
  archiveHeaders,
  archiveName,
  previewSnapshot,
} from './presskit-archive.js';

// Браузер скачивает <a download> вне перехвата fetch в MSW.
// pressKitDownload — отдаёт архив для прессы.
// Вход: нет параметров.
// Результат: объект с полями name, apply, configureServer.
/** @returns {import('vite').Plugin} */
export function pressKitDownload() {
  return {
    name: 'zarya-presskit-download',
    apply: 'serve',
    // configureServer — подключает обработчики к серверу разработки.
    // Вход: { middlewares, config: { env } } — поля параметров компонента или запроса.
    // Результат: значение для вызывающего кода.
    configureServer({ middlewares, config: { env } }) {
      if (env.VITE_ENABLE_MOCKS !== 'true') {
        return;
      }
      const base = (env.VITE_API_BASE_URL || '/api').replace(/\/$/, '');
      const path = base + '/presskit/archive/' + previewSnapshot;
      middlewares.use(async (request, response, next) => {
        if (request.method !== 'GET' || request.url !== path) {
          return next();
        }
        try {
          const bytes = await loadAsset(archiveName);
          if (!bytes) {
            response.writeHead(404).end();
            return;
          }
          response.writeHead(200, archiveHeaders(bytes.byteLength));
          response.end(new Uint8Array(bytes));
        } catch (error) {
          next(error);
        }
      });
    },
  };
}
