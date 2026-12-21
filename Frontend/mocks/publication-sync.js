import { newsArticles } from './news-fixtures.js';
/** @typedef {import('./cms-store.js').Publication} Revision */
/** @typedef {ReturnType<typeof import('./cms-store.js').createCmsStore>} Store */

/** @type {import('./cms-store.js').Article[]} */
export const publicArticles = newsArticles.map((row) => ({
  ...row,
  coverId: row.coverId ?? null,
  editedAt: null,
}));
/** @type {Map<string,Revision>} */
const latest = new Map();
/** @type {Map<string,import('./cms-store.js').Update>} */
export const publicUpdates = new Map();
/** @param {Revision} row */
function publicationKey(row) {
  return 'update' in row ? 'update:' + row.update.id : 'news:' + row.article.id;
}

/** @param {Revision} row */
function accept(row) {
  const key = publicationKey(row);
  if ((latest.get(key)?.editVersion ?? 0) >= row.editVersion) {
    return false;
  }
  latest.set(key, row);
  if ('update' in row) {
    publicUpdates.set(row.update.id, row.update);
    return true;
  }
  const { article } = row;
  const index = publicArticles.findIndex((item) => item.id === article.id);
  if (index < 0) {
    publicArticles.push(article);
    publicArticles.sort(
      (a, b) => Date.parse(b.publishedAt) - Date.parse(a.publishedAt),
    );
  } else {
    publicArticles[index] = article;
  }
  return true;
}

const endpoint = '/__zarya/publications';
/** @param {(kind:'updates'|'news')=>void} refresh */
export async function watchPublications(refresh) {
  const hot = import.meta.hot;
  if (!hot || !import.meta.env.VITE_SHARED_PUBLICATIONS) {
    return;
  }
  hot.on('zarya:publication', (row) => {
    if (accept(row)) {
      refresh('update' in row ? 'updates' : 'news');
    }
  });
  const response = await fetch(endpoint, { cache: 'no-store' });
  const rows = /** @type {Revision[]} */ (await response.json());
  rows.forEach(accept);
}

const waiting = new Set();
/** @type {((pending:boolean)=>void)|undefined} */
let report;

/** @param {Store} access @param {(pending:boolean)=>void} onPending */
export function restorePublications(access, onPending) {
  report = onPending;
  return deliverPublications(access);
}

/** @param {Store} access @param {string} [id] */
export async function deliverPublications(access, id) {
  const state = await access((value) => value);
  const sent = new Set();
  for (const row of [...state.revisions, ...state.updateRevisions]) {
    const key = publicationKey(row);
    if ((id && key !== id) || sent.has(key)) {
      continue;
    }
    sent.add(key);
    accept(row);
    if (!import.meta.env.VITE_SHARED_PUBLICATIONS) {
      continue;
    }
    // Снимок передаётся целиком. Старые редакции и файлы черновика остаются в CMS.
    const body = new FormData();
    body.set('snapshot', JSON.stringify(row));
    for (const file of state.uploads) {
      if (row.images.includes(file.id) && file.blob) {
        body.set(file.id, file.blob);
      }
    }
    try {
      const response = await fetch(endpoint, {
        method: 'POST',
        body,
        signal: AbortSignal.timeout(10000),
      });
      if (!response.ok) {
        throw new Error('Сайт не принял публикацию.');
      }
    } catch {
      // Повторяем только доставку текущей версии, без нового POST /publish.
      window.setTimeout(() => void deliverPublications(access, key), 3000);
      waiting.add(key);
      report?.(waiting.size > 0);
      continue;
    }
    waiting.delete(key);
    report?.(waiting.size > 0);
  }
}
