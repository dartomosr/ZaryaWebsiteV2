// Модуль topic-queue.js — операции раздела model.
import { getUpdatePublication } from '../api/updates.js';
// Only background topic checks wait here. A direct publication request
// and visible detailed cards still use their usual query function.
const topicLimit = 4;
let activeChecks = 0;
/** @type {Set<() => void>} */
const waiting = new Set();

// acquireCheck — запрашивает право на выполнение очередной проверки.
// Вход: signal — сигнал отмены загрузки.
// Результат: результат операции acquireCheck.
/**
 * @param {AbortSignal} signal
 * @returns {Promise<void>}
 */
function acquireCheck(signal) {
  signal.throwIfAborted();
  if (activeChecks < topicLimit) {
    activeChecks++;
    return Promise.resolve();
  }
  return new Promise((resolve, reject) => {
    function cancel() {
      waiting.delete(start);
      reject(signal.reason);
    }
    function start() {
      signal.removeEventListener('abort', cancel);
      waiting.delete(start);
      resolve();
    }
    waiting.add(start);
    signal.addEventListener('abort', cancel, { once: true });
  });
}

// loadTopicDetails — загружает раздел выпуска подробности.
// Вход: id — ключ искомого объекта; signal — сигнал отмены загрузки.
// Результат: Promise — результат операции loadTopicDetails.
/** @param {string} id @param {AbortSignal} signal */
export async function loadTopicDetails(id, signal) {
  await acquireCheck(signal);
  try {
    signal.throwIfAborted();
    return await getUpdatePublication(id, signal);
  } finally {
    const next = waiting.values().next().value;
    if (next) {
      next();
    } else {
      activeChecks--;
    }
  }
}
