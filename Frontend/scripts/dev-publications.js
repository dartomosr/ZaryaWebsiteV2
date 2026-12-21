import { Readable } from 'node:stream';
import { readFile } from 'node:fs/promises';
import { newsArticles } from '../mocks/news-fixtures.js';
/** @typedef {import('../mocks/cms-store.js').Publication} Revision */
/** @type {Map<string,{row:Revision,files:Map<string,File>}>} */
const snapshots = new Map();
/** @type {Set<import('vite').ViteDevServer>} */
const servers = new Set();

/** @param {import('node:http').IncomingMessage} req */
async function publish(req) {
  const request = new Request('http://127.0.0.1/', {
    method: 'POST',
    headers: { 'Content-Type': req.headers['content-type'] ?? '' },
    body: Readable.toWeb(req),
    duplex: 'half',
  });
  const form = await request.formData();
  const row = /** @type {Revision} */ (
    JSON.parse(String(form.get('snapshot')))
  );
  const key =
    'update' in row ? 'update:' + row.update.id : 'news:' + row.article.id;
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
  if ((snapshots.get(key)?.row.editVersion ?? 0) >= row.editVersion) {
    return;
  }
  snapshots.set(key, { row, files });
  for (const server of servers) {
    server.ws.send('zarya:publication', row);
  }
}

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

/** @param {boolean} cms @returns {import('vite').Plugin} */
export function publications(cms) {
  return {
    name: 'zarya-publications',
    enforce: 'pre',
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
            await publish(req);
            return res.writeHead(204).end();
          }
          res.writeHead(403).end();
        } catch {
          res.writeHead(400).end();
        }
      });
    },
  };
}
