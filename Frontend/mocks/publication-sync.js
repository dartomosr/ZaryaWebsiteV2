// Модуль publication-sync.js — операции раздела mocks.
import { publicationTime } from './cms-store.js';
import { newsArticles } from './news-fixtures.js';
/** @typedef {import('./cms-store.js').Publication | {deleted?:boolean,kind:'news'|'update',id:string,editVersion:number,images:string[]}} Revision */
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
// publicationKey — формирует ключ материала.
// Вход: row — строка выборки.
// Результат: результат операции publicationKey.
/** @param {Revision} row */
export function publicationKey(row) {
  if ('kind' in row) {
    return row.kind + ':' + row.id;
  }
  return 'update' in row ? 'update:' + row.update.id : 'news:' + row.article.id;
}

// accept — принимает предложенное изменение.
// Вход: row — строка выборки.
// Результат: результат операции accept.
/** @param {Revision} row */
function accept(row) {
  const key = publicationKey(row);
  if ((latest.get(key)?.editVersion ?? 0) >= row.editVersion) {
    return false;
  }
  latest.set(key, row);
  if ('kind' in row) {
    if (row.kind === 'update') {
      publicUpdates.delete(row.id);
    } else {
      const index = publicArticles.findIndex((item) => item.id === row.id);
      if (index >= 0) {
        publicArticles.splice(index, 1);
      }
    }
    return true;
  }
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

// isHidden — проверяет условие Hidden.
// Вход: kind — разновидность объекта; id — ключ искомого объекта.
// Результат: результат операции isHidden.
/** @param {string} kind @param {string} id */
export function isHidden(kind, id) {
  const row = latest.get(kind + ':' + id);
  return Boolean(row && 'kind' in row);
}

/** @param {string} kind @param {string} id */
export function isDeleted(kind, id) {
  const row = latest.get(kind + ':' + id);
  return Boolean(row && 'kind' in row && row.deleted);
}
const endpoint = '/__zarya/publications';
// watchPublications — отслеживает Publications.
// Вход: refresh — Refresh.
// Результат: Promise — без возвращаемого значения.
/** @param {(kind:'updates'|'news')=>void} refresh */
export async function watchPublications(refresh) {
  const hot = import.meta.hot;
  if (!hot || !import.meta.env.VITE_SHARED_PUBLICATIONS) {
    return;
  }
  hot.on('zarya:publication', (row) => {
    if (accept(row)) {
      refresh(publicationKey(row).startsWith('update:') ? 'updates' : 'news');
    }
  });
  const response = await fetch(endpoint, { cache: 'no-store' });
  const rows = /** @type {Revision[]} */ (await response.json());
  rows.forEach(accept);
}

const waiting = new Set();
/** @type {Map<string,number>} */
const timers = new Map();
/** @type {((pending:boolean)=>void)|undefined} */
let report;

// restorePublications — восстанавливает Publications.
// Вход: access — доступные действия; onPending — On Pending.
// Результат: результат операции restorePublications.
/** @param {Store} access @param {(pending:boolean)=>void} onPending */
export function restorePublications(access, onPending) {
  report = onPending;
  return deliverPublications(access);
}

// deliverPublications — выпускает материалы с наступившим сроком.
// Вход: access — доступные действия; id — ключ искомого объекта.
// Результат: Promise — без возвращаемого значения.
/** @param {Store} access @param {string} [id] */
export async function deliverPublications(access, id) {
  const state = await access((value) => value);
  const sent = new Set();
  // Передаём только идентификатор снятого материала, без текста и файлов.
  /** @type {Revision[]} */
  const hidden = Object.values(state.materials)
    .filter((item) => item.hidden)
    .map(({ kind, id, editVersion, deleted }) => ({
      deleted,
      kind,
      id,
      editVersion,
      images: [],
    }));
  for (const row of [
    ...Object.values(state.schedules),
    ...hidden,
    ...Object.values(state.materials).flatMap((row) =>
      row.snapshot ? [row.snapshot] : [],
    ),
    ...state.revisions,
    ...state.updateRevisions,
  ]) {
    const key = publicationKey(row);
    if ((id && key !== id) || sent.has(key)) {
      continue;
    }
    sent.add(key);
    window.clearTimeout(timers.get(key));
    timers.delete(key);
    if (state.schedules[key] === row && !('kind' in row)) {
      const delay = Date.parse(publicationTime(row)) - Date.now();
      if (delay > 0) {
        timers.set(
          key,
          window.setTimeout(
            () => {
              timers.delete(key);
              void deliverPublications(access, key);
            },
            Math.min(delay + 10, 2147483647),
          ),
        );
      }
    } else {
      accept(row);
    }
    if (!import.meta.env.VITE_SHARED_PUBLICATIONS) {
      continue;
    }
    // Vite держит запланированный снимок закрытым до срока публикации.
    const body = new FormData();
    body.set('snapshot', JSON.stringify(row));
    if (state.schedules[key] === row) {
      body.set('scheduled', 'true');
    }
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
  if (id && !sent.has(id)) {
    forgetPlan(id);
  }
}

// cancelDelivery — отменяет Delivery.
// Вход: key — ключ поиска; version — номер версии.
// Результат: Promise — результат операции cancelDelivery.
/** @param {string} key @param {number} version */
export async function cancelDelivery(key, version) {
  const body = new FormData();
  body.set('cancel', key);
  body.set('version', String(version));
  const response = await fetch(endpoint, {
    method: 'POST',
    body,
    signal: AbortSignal.timeout(10000),
  });
  if (response.status === 409) {
    return false;
  }
  if (!response.ok) {
    throw new Error('Не удалось отменить задание.');
  }
  return true;
}

// forgetPlan — убирает регистрацию отложенного выпуска.
// Вход: key — ключ поиска.
// Результат: без возвращаемого значения.
/** @param {string} key */
export function forgetPlan(key) {
  window.clearTimeout(timers.get(key));
  timers.delete(key);
  waiting.delete(key);
  report?.(waiting.size > 0);
}
