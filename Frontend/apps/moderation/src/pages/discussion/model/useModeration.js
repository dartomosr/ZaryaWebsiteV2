// Модуль useModeration.js — управляет фильтрами, загрузкой и изменениями обсуждений.
import { useCallback, useEffect, useState } from 'react';
import { AuthError } from '@zarya/auth';
import { list } from '../api/moderation.js';
// useModeration — управляет фильтрами, загрузкой и изменениями обсуждений.
// Вход: section; changes; access — разрешённые действия.
// Результат: объект с полями page, filter, data, loading, error, navigate, reload.
/** @typedef {import('../api/moderation.js').Page} Page */
/** @typedef {{section:'comments'|'bans',changes?:EventTarget,access:import('@zarya/ui').StaffContext}} Params */
/** @param {Params} params */
export function useModeration({ section, changes, access: { deny } }) {
  const [page, setPage] = useState(1);
  const [filter, setFilter] = useState('all');
  const [revision, setRevision] = useState(0);
  const [response, setResponse] = useState(
    /** @type {{data?:Page,error?:string,revision:number}|null} */ (null),
  );
  // reload — увеличивает номер запроса для перезагрузки текущей страницы.
  // Вход: нет параметров.
  // Результат: повторный запрос при следующем эффекте.
  const reload = useCallback(() => {
    setRevision((value) => value + 1);
  }, []);
  useEffect(() => {
    const controller = new AbortController();
    const { signal } = controller;
    list(section, page, filter, signal)
      .then((data) => {
        if (signal.aborted) {
          return;
        }
        if (page > 1 && !data.comments.length && !data.bans.length) {
          setPage(page - 1);
          return;
        }
        setResponse({ data, revision });
      })
      .catch((error) => {
        if (signal.aborted) {
          return;
        }
        if (error instanceof AuthError && [401, 403].includes(error.status)) {
          deny();
          return;
        }
        let message;
        if (error instanceof AuthError && error.status === 404) {
          message = 'Раздел пока недоступен на сервере.';
        } else {
          message = 'Не удалось загрузить список.';
        }
        setResponse({ error: message, revision });
      });
    return () => {
      controller.abort();
    };
  }, [page, filter, revision, section, deny]);
  useEffect(() => {
    changes?.addEventListener('change', reload);
    window.addEventListener('focus', reload);
    return () => {
      changes?.removeEventListener('change', reload);
      window.removeEventListener('focus', reload);
    };
  }, [changes, reload]);
  const data = response?.data;
  useEffect(() => {
    if (!data?.bans.length) {
      return;
    }
    const end = Math.min(
      ...data.bans.map((ban) => {
        if (ban.expiresAt) {
          return Date.parse(ban.expiresAt);
        }

        return Infinity;
      }),
    );
    if (!Number.isFinite(end)) {
      return;
    }
    const timer = window.setTimeout(
      reload,
      Math.min(2147483647, Math.max(1000, end - Date.now() + 1)),
    );
    return () => {
      window.clearTimeout(timer);
    };
  }, [data, reload]);
  // navigate — переходит к выбранному элементу.
  // Вход: number — Number; value — проверяемое значение.
  // Результат: без возвращаемого значения.
  /** @param {number} number @param {string} [value] */
  function navigate(number, value = filter) {
    setPage(number);
    setFilter(value);
    setResponse(null);
    reload();
  }
  return {
    page,
    filter,
    data,
    loading: response?.revision !== revision,
    error: response?.error,
    navigate,
    reload,
  };
}
