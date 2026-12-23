// Модуль dev-publications.js — операции раздела scripts.
import { Readable } from 'node:stream';
import { readFile } from 'node:fs/promises';
import { publicationTime } from '../mocks/cms-store.js';
import { publicationKey } from '../mocks/publication-sync.js';
import { newsArticles } from '../mocks/news-fixtures.js';
/** @typedef {import('../mocks/publication-sync.js').Revision} Revision */
/** @type {Map<string,{row:Revision,files:Map<string,File>}>} */
const snapshots = new Map();
// До срока файлы и текст недоступны через публичные GET и события Vite.
/** @type {Map<string,{version:number,timer?:ReturnType<typeof setTimeout>}>} */
const plans = new Map();

// cancel — отменяет текущую операцию.
// Вход: key — ключ поиска; version — номер версии.
// Результат: результат операции cancel.
/** @param {string} key @param {number} version */
function cancel(key, version) {
  if ((snapshots.get(key)?.row.editVersion ?? 0) >= version) {
    return false;
  }
  const plan = plans.get(key);
  if (plan && plan.version > version) {
    return false;
  }
  clearTimeout(plan?.timer);
  // Не принимаем запоздавшую доставку отменённого задания.
  plans.set(key, { version });
  return true;
}
/** @type {Set<import('vite').ViteDevServer>} */
const servers = new Set();

// publish — выпускает подготовленную редакцию.
// Вход: req — Req.
// Результат: Promise — результат операции publish.
/** @param {import('node:http').IncomingMessage} req */
async function publish(req) {
  const request = new Request('http://127.0.0.1/', {
    method: 'POST',
    headers: { 'Content-Type': req.headers['content-type'] ?? '' },
    body: Readable.toWeb(req),
    duplex: 'half',
  });
  const form = await request.formData();
  const keyToCancel = form.get('cancel');
  if (typeof keyToCancel === 'string') {
    const version = Number(form.get('version'));
    if (!Number.isSafeInteger(version) || version < 1) {
      throw new Error('Некорректная версия');
    }
    return cancel(keyToCancel, version);
  }
  const row = /** @type {Revision} */ (
    JSON.parse(String(form.get('snapshot')))
  );
  const key = publicationKey(row);
  const files = new Map();
  for (const id of row.images) {
    if (/^(news-photo-\d+|map|mission|eos)$/.test(id)) {
      continue;
    }
    const file = form.get(id);
    if (
      !(file instanceof File) ||
      !file.size ||
      file.size > 5242880 ||
      !['image/png', 'image/jpeg', 'image/webp'].includes(file.type)
    ) {
      throw new Error('Нет изображения публикации');
    }
    files.set(id, file);
  }
  const current = plans.get(key);
  const scheduled = form.get('scheduled') === 'true';
  // Отмена блокирует старое задание. Если срок наступил во время отмены,
  // CMS может подтвердить уже совершившуюся публикацию той же версии.
  if (
    (snapshots.get(key)?.row.editVersion ?? 0) >= row.editVersion ||
    (current && current.version > row.editVersion) ||
    (scheduled && current?.version === row.editVersion)
  ) {
    return true;
  }
  clearTimeout(current?.timer);
  const due =
    scheduled && !('kind' in row) ? Date.parse(publicationTime(row)) : 0;
  if (!Number.isFinite(due)) {
    throw new Error('Некорректный срок');
  }
  // release — обрабатывает завершение действия.
  // Вход: нет параметров.
  // Результат: без возвращаемого значения.
  function release() {
    const remaining = due - Date.now();
    if (remaining > 0) {
      const timer = setTimeout(release, Math.min(remaining, 2147483647));
      timer.unref();
      plans.set(key, { version: row.editVersion, timer });
      return;
    }
    plans.delete(key);
    snapshots.set(key, { row, files });
    for (const server of servers) {
      server.ws.send('zarya:publication', row);
    }
  }
  release();
  return true;
}

// image — изображение.
// Вход: id — ключ искомого объекта.
// Результат: Promise — объект с полями bytes, type.
/** @param {string} id */
async function image(id) {
  for (const { files } of snapshots.values()) {
    const file = files.get(id);
    if (file) {
      return { bytes: Buffer.from(await file.arrayBuffer()), type: file.type };
    }
  }
  const photo = /^news-photo-\d+$/.test(id);
  if (photo) {
    const visible =
      newsArticles.some(
        (article) =>
          !snapshots.has('news:' + article.id) &&
          (article.coverId === id ||
            article.bodyMarkdown
              .match(/(?<=\/api\/images\/)news-photo-\d+/g)
              ?.includes(id)),
      ) ||
      [...snapshots.values()].some((entry) => entry.row.images.includes(id));
    if (!visible) {
      return;
    }
  } else if (!['map', 'mission', 'eos'].includes(id)) {
    return;
  }
  const name = id + (photo ? '.jpg' : '.webp');
  const bytes = await readFile(
    new URL('../mocks/assets/' + name, import.meta.url),
  );
  return { bytes, type: photo ? 'image/jpeg' : 'image/webp' };
}

// publications — возвращает набор публикаций.
// Вход: cms — Cms.
// Результат: объект с полями name, enforce, configureServer.
/** @param {boolean} cms @returns {import('vite').Plugin} */
export function publications(cms) {
  return {
    name: 'zarya-publications',
    enforce: 'pre',
    // configureServer — подключает обработчики к серверу разработки.
    // Вход: server — адрес или процесс сервера.
    // Результат: значение для вызывающего кода.
    configureServer(server) {
      servers.add(server);
      server.httpServer?.once('close', () => servers.delete(server));
      server.middlewares.use(async (req, res, next) => {
        const url = req.url ?? '';
        const match = /^\/(?:api|__zarya)\/images\/([a-z0-9-]+)$/.exec(url);
        if (!match && url !== '/__zarya/publications') {
          return next();
        }
        res.setHeader('Cache-Control', 'no-store');
        res.setHeader('X-Content-Type-Options', 'nosniff');
        try {
          if (match && req.method === 'GET') {
            const item = await image(match[1]);
            if (!item) {
              return res.writeHead(404).end();
            }
            return res
              .writeHead(200, { 'Content-Type': item.type })
              .end(item.bytes);
          }
          if (!match && req.method === 'GET') {
            const rows = [...snapshots.values()].map((entry) => entry.row);
            return res
              .writeHead(200, { 'Content-Type': 'application/json' })
              .end(JSON.stringify(rows));
          }
          if (
            !match &&
            cms &&
            req.method === 'POST' &&
            req.headers.origin === 'http://' + req.headers.host
          ) {
            const accepted = await publish(req);
            return res.writeHead(accepted ? 204 : 409).end();
          }
          res.writeHead(403).end();
        } catch {
          res.writeHead(400).end();
        }
      });
    },
  };
}
