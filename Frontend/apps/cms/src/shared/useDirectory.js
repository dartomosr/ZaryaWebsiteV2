// Модуль useDirectory.js — операции раздела shared.
import { useEffect, useState } from 'react';
import { AuthError } from '@zarya/auth';

// useDirectory — управляет состоянием каталог.
// Вход: load — Load; key — ключ поиска; deny — Deny.
// Результат: объект с полями data, error, retry, update.
/**
 * @template {string|number} K
 * @template T
 * @param {(key:K,signal:AbortSignal)=>Promise<T>} load
 * @param {K} key
 * @param {()=>void} deny
 */
export function useDirectory(load, key, deny) {
  const [revision, setRevision] = useState(0);
  const [response, setResponse] = useState(
    /** @type {{key:K,revision:number,data?:T,error?:string}|null} */ (null),
  );
  useEffect(() => {
    const controller = new AbortController();
    const { signal } = controller;
    load(key, signal)
      .then((data) => {
        if (!signal.aborted) {
          setResponse({ key, revision, data });
        }
      })
      .catch((reason) => {
        if (signal.aborted) {
          return;
        }
        if (reason instanceof AuthError && [401, 403].includes(reason.status)) {
          deny();
          return;
        }
        let error;
        if (reason instanceof AuthError && reason.status === 404) {
          error = 'Данные недоступны на сервере.';
        } else {
          error = 'Не удалось получить данные.';
        }
        setResponse({ key, revision, error });
      });
    return () => {
      controller.abort();
    };
  }, [load, key, deny, revision]);
  const current =
    response?.key === key && response.revision === revision ? response : null;
  return {
    data: current?.data,
    error: current?.error,
    // retry — повторяет неудавшуюся операцию.
    // Вход: нет параметров.
    // Результат: без возвращаемого значения.
    retry: () => {
      setRevision((value) => value + 1);
    },
    // update — применяет изменения состояния.
    // Вход: data — данные для обработки.
    // Результат: без возвращаемого значения.
    /** @param {T} data */
    update(data) {
      setResponse({ key, revision, data });
    },
  };
}
