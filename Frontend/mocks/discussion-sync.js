// Модуль discussion-sync.js — операции раздела mocks.
import { connect, replaceState, state, active } from './discussion-state.js';
/** @typedef {import('./discussion-state.js').DiscussionState} DiscussionState */

// watchDiscussion — отслеживает обсуждение.
// Вход: refresh — Refresh.
// Результат: Promise — без возвращаемого значения.
/** @param {()=>void} refresh */
export async function watchDiscussion(refresh) {
  let timer = 0;
  // schedule — назначает или отменяет дату выпуска.
  // Вход: нет параметров.
  // Результат: без возвращаемого значения.
  function schedule() {
    window.clearTimeout(timer);
    const next = Math.min(
      ...state.bans
        .filter(active)
        .map((ban) => (ban.expiresAt ? Date.parse(ban.expiresAt) : Infinity)),
    );
    if (Number.isFinite(next)) {
      timer = window.setTimeout(
        () => {
          refresh();
          schedule();
        },
        Math.min(2147483647, Math.max(1, next - Date.now() + 1)),
      );
    }
  }
  schedule();
  const hot = import.meta.hot;
  if (!hot || !import.meta.env.VITE_SHARED_DISCUSSION) {
    return;
  }

  let revision = -1;
  /** @type {Map<string,(success:boolean)=>void>} */
  const pending = new Map();
  // request — запрашивает ресурс по указанному пути.
  // Вход: value — проверяемое значение.
  // Результат: результат операции request.
  /** @param {DiscussionState} [value] @returns {Promise<boolean>} */
  function request(value) {
    const id = crypto.randomUUID();
    return new Promise((resolve) => {
      const timeout = window.setTimeout(() => {
        pending.delete(id);
        resolve(false);
      }, 5000);
      pending.set(id, (ok) => {
        window.clearTimeout(timeout);
        resolve(ok);
      });
      hot?.send('zarya:discussion', { id, revision, value });
    });
  }
  hot.on('zarya:state', ({ id, version, value, accepted }) => {
    const callback = pending.get(id);
    if (version > revision) {
      revision = version;
      replaceState(value);
      schedule();
      if (!callback) {
        refresh();
      }
    }
    callback?.(accepted);
    pending.delete(id);
  });
  if (!(await request())) {
    throw new Error('Нет связи с общей демонстрацией обсуждений.');
  }
  connect(request);
}
