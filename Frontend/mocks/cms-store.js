// Модуль cms-store.js — операции раздела mocks.
/** @typedef {{id:string, editVersion:number, draft:import('./cms-news.js').Draft, images:string[]}} Saved */
/** @typedef {{id:string,title:string,summary:string,commentsEnabled?:boolean,bodyMarkdown:string,coverId:string|null,coverAlt?:string,coverCaption?:string,publishedAt:string,editedAt:string|null}} Article */
/** @typedef {{article:Article, images:string[],isRestore?:boolean,editVersion:number}} Revision */
/** @typedef {{id:string,title:string,summary:string,version:string,releaseDate:string|null,sections:Record<string,string>,commentsEnabled:boolean,coverId:string|null,publishedAt:string,editedAt:string|null}} Update */
/** @typedef {{update:Update,images:string[],isRestore?:boolean,editVersion:number}} UpdateRevision */
/** @typedef {Revision|UpdateRevision} Publication */
/** @typedef {{kind:'news'|'update',id:string,editVersion:number,hidden:boolean,deleted?:boolean,trashed?:boolean,restored?:boolean,fromHistory?:boolean,commentsEnabled?:boolean,snapshot?:Publication}} MaterialState */
/** @typedef {{schedules:Record<string,Publication>,materials:Record<string,MaterialState>,updateRevisions:UpdateRevision[],updateDrafts:import("./cms-updates.js").Saved[],drafts: Saved[], revisions:Revision[],uploads: import('./cms-media.js').Entry[]}} State */

// createCmsStore — создаёт Cms Store.
// Вход: нет параметров.
// Результат: результат операции createCmsStore.
export function createCmsStore() {
  /** @type {State} */
  const memory = {
    schedules: {},
    materials: {},
    updateRevisions: [],
    updateDrafts: [],
    drafts: [],
    revisions: [],
    uploads: [],
  };
  /** @type {Promise<IDBDatabase>|undefined} */
  let database;
  // open — открывает диалог для текущего объекта.
  // Вход: нет параметров.
  // Результат: результат операции open.
  function open() {
    return new Promise(
      /** @param {(db:IDBDatabase)=>void} resolve */ (resolve, reject) => {
        const request = indexedDB.open('zarya-cms-msw', 1);
        request.onupgradeneeded = () =>
          request.result.createObjectStore('content');
        request.onerror = () => reject(request.error);
        request.onsuccess = () => resolve(request.result);
      },
    );
  }
  // Версия материала и ссылки на файлы меняются в одной транзакции даже в разных вкладках.
  /** @template T @param {(state:State)=>T} action @param {boolean} [write] @returns {Promise<T>} */
  return async function access(action, write = false) {
    if (typeof indexedDB === 'undefined' && import.meta.env.MODE === 'test') {
      publishDue(memory);
      return action(memory);
    }
    database ??= open();
    const db = await database;
    return new Promise((resolve, reject) => {
      const tx = db.transaction('content', 'readwrite');
      const store = tx.objectStore('content');
      const request = store.get('state');
      /** @type {T} */
      let result;
      tx.onabort = () => reject(tx.error);
      tx.oncomplete = () => resolve(result);
      request.onsuccess = () => {
        try {
          const state = request.result ?? {
            drafts: [],
            revisions: [],
            uploads: [],
          };
          state.schedules ??= {};
          state.materials ??= {};
          state.revisions ??= [];
          state.updateDrafts ??= [];
          state.updateRevisions ??= [];
          const changed = publishDue(state);
          result = action(state);
          if (write || changed) {
            store.put(state, 'state');
          }
        } catch (error) {
          tx.abort();
          reject(error);
        }
      };
    });
  };
}

// publicationTime — определяет время выхода материала.
// Вход: row — строка выборки.
// Результат: результат операции publicationTime.
/** @param {Publication} row */
export function publicationTime(row) {
  return 'article' in row ? row.article.publishedAt : row.update.publishedAt;
}

// commitPublication — переносит готовую редакцию в опубликованные материалы.
// Вход: state — текущее состояние; row — строка выборки.
// Результат: без возвращаемого значения.
/** @param {State} state @param {Publication} row */
export function commitPublication(state, row) {
  row.isRestore =
    state.materials[
      'article' in row ? 'news:' + row.article.id : 'update:' + row.update.id
    ]?.fromHistory ?? false;
  if ('article' in row) {
    const id = row.article.id;
    state.revisions.unshift(row);
    state.drafts = state.drafts.filter((item) => item.id !== id);
    delete state.materials['news:' + id];
  } else {
    const id = row.update.id;
    state.updateRevisions.unshift(row);
    state.updateDrafts = state.updateDrafts.filter((item) => item.id !== id);
    delete state.materials['update:' + id];
  }
}

// publishDue — публикует Due.
// Вход: state — текущее состояние.
// Результат: результат операции publishDue.
// Сверяем срок и версию в той же транзакции, что и запрос CMS.
// После закрытия вкладок первая операция догоняет пропущенные сроки.
/** @param {State} state */
function publishDue(state) {
  let changed = false;
  for (const [key, row] of Object.entries(state.schedules)) {
    if (Date.parse(publicationTime(row)) > Date.now()) {
      continue;
    }
    const draft =
      'article' in row
        ? state.drafts.find((item) => item.id === row.article.id)
        : state.updateDrafts.find((item) => item.id === row.update.id);
    if (!draft || draft.editVersion + 1 !== row.editVersion) {
      continue;
    }
    const missing = row.images.some(
      (id) =>
        !(
          /^(news-photo-\d+|map|mission|eos)$/.test(id) ||
          state.uploads.some((file) => file.id === id)
        ),
    );
    if (missing) {
      continue;
    }
    commitPublication(state, row);
    delete state.schedules[key];
    changed = true;
  }
  return changed;
}

// planPublication — назначает отложенный выпуск.
// Вход: state — текущее состояние; row — строка выборки.
// Результат: результат операции planPublication.
/** @param {State} state @param {Publication} row */
export function planPublication(state, row) {
  const news = 'article' in row;
  const id = news ? row.article.id : row.update.id;
  const drafts = news ? state.drafts : state.updateDrafts;
  const draft = drafts.find((item) => item.id === id);
  if (!draft) {
    return false;
  }
  // Назначение срока и сам выход последовательно увеличивают версию.
  draft.editVersion = row.editVersion;
  row.editVersion += 1;
  state.schedules[(news ? 'news:' : 'update:') + id] = row;
  return true;
}
