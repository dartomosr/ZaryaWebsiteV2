/** @typedef {{id:string, editVersion:number, draft:import('./cms-news.js').Draft, images:string[]}} Saved */
/** @typedef {{id:string,title:string,summary:string,bodyMarkdown:string,coverId:string|null,coverAlt?:string,coverCaption?:string,publishedAt:string,editedAt:string|null}} Article */
/** @typedef {{article:Article, images:string[],editVersion:number}} Revision */
/** @typedef {{id:string,title:string,summary:string,version:string,releaseDate:string|null,sections:Record<string,string>,commentsEnabled:boolean,coverId:string|null,publishedAt:string,editedAt:string|null}} Update */
/** @typedef {{update:Update,images:string[],editVersion:number}} UpdateRevision */
/** @typedef {Revision|UpdateRevision} Publication */
/** @typedef {{updateRevisions:UpdateRevision[],updateDrafts:import("./cms-updates.js").Saved[],drafts: Saved[], revisions:Revision[],uploads: import('./cms-media.js').Entry[]}} State */

export function createCmsStore() {
  /** @type {State} */
  const memory = {
    updateRevisions: [],
    updateDrafts: [],
    drafts: [],
    revisions: [],
    uploads: [],
  };
  /** @type {Promise<IDBDatabase>|undefined} */
  let database;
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
      return action(memory);
    }
    database ??= open();
    const db = await database;
    return new Promise((resolve, reject) => {
      const tx = db.transaction('content', write ? 'readwrite' : 'readonly');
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
          state.revisions ??= [];
          state.updateDrafts ??= [];
          state.updateRevisions ??= [];
          result = action(state);
          if (write) {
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
