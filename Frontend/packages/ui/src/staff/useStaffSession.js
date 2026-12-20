import { useCallback, useEffect, useRef, useState } from 'react';
import { AuthError } from '@zarya/auth';

/** @param {import('@zarya/auth').AuthApi} auth @param {import('@zarya/auth').MockAuth} [mock] */
export function useStaffSession(auth, mock) {
  const [session, setSession] = useState(
    /** @type {import('@zarya/auth').Session|null} */ (null),
  );
  const [error, setError] = useState('');
  const [notice, setNotice] = useState('');
  const pending = useRef(/** @type {AbortController|null} */ (null));
  const refresh = useCallback(async () => {
    pending.current?.abort();
    const controller = new AbortController();
    pending.current = controller;
    await auth
      .getSession(controller.signal)
      .then((value) => {
        if (controller.signal.aborted) {
          return;
        }
        if (
          value.expiresAt != null &&
          !(Date.parse(value.expiresAt) > Date.now())
        ) {
          throw new Error();
        }
        setSession(value);
        setError('');
      })
      .catch((reason) => {
        if (controller.signal.aborted) {
          return;
        }
        setSession(null);
        if (reason instanceof AuthError && [401, 403].includes(reason.status)) {
          setError('Доступ отклонён.');
        } else {
          setError('Не удалось проверить сессию.');
        }
      });
  }, [auth]);
  useEffect(() => {
    void refresh();
    return () => {
      pending.current?.abort();
    };
  }, [refresh]);

  useEffect(() => {
    if (!session || session.state === 'anonymous') {
      return;
    }
    const expires = session.expiresAt
      ? Date.parse(session.expiresAt)
      : Infinity;
    const timer = window.setTimeout(
      () => {
        if (expires <= Date.now()) {
          setSession(null);
        }
        void refresh();
      },
      Math.min(2147483647, Math.max(0, expires - Date.now())),
    );
    function check() {
      void refresh();
    }
    if (session.state === 'active') {
      window.addEventListener('focus', check);
    }
    return () => {
      window.clearTimeout(timer);
      window.removeEventListener('focus', check);
    };
  }, [session, refresh]);

  const close = useCallback(
    (message = '') => {
      pending.current?.abort();
      setSession(null);
      setNotice(message);
      setError('');
      void refresh();
    },
    [refresh],
  );
  const deny = useCallback(() => {
    pending.current?.abort();
    setSession(null);
    setError('Доступ отклонён. Проверьте права и войдите снова.');
  }, []);
  async function logout() {
    pending.current?.abort();
    setSession(null);
    setNotice('');
    setError('');
    try {
      if (import.meta.env.DEV && mock) {
        mock.logout();
      } else {
        await auth.logout();
      }
      await refresh();
    } catch {
      setError(
        'Не удалось завершить сеанс. Проверьте соединение и повторите выход.',
      );
    }
  }
  return { session, error, notice, refresh, close, logout, deny };
}
