import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query';
import { Link, Navigate, useSearchParams } from 'react-router';
import { startLogin } from '../api/session.js';
import { sessionQuery } from '../model/session-query.js';
import { useLogout } from '../model/useLogout.js';
import './login-page.css';

const accountMessages = {
  email_verification_required:
    'Подтвердите адрес электронной почты в Keycloak.',
  two_factor_required: 'Завершите вход с двухфакторной проверкой в Keycloak.',
  two_factor_setup_required:
    'Настройте двухфакторную проверку в Keycloak для служебного доступа.',
};

/** @param {{ mockAuth?: { startLogin: () => void, logout: () => void } }} props */
export function LoginPage({ mockAuth }) {
  const [params] = useSearchParams();
  const queryClient = useQueryClient();
  const session = useQuery(sessionQuery);
  const signIn = useMutation({
    mutationFn: async () => {
      if (mockAuth) {
        mockAuth.startLogin();
        await queryClient.invalidateQueries({
          queryKey: sessionQuery.queryKey,
        });
        return;
      }
      await startLogin();
    },
  });
  const signOut = useLogout(mockAuth?.logout);
  const account = session.isSuccess ? session.data.user : null;
  const state = session.isSuccess ? session.data.state : 'anonymous';

  if (state === 'active') {
    return (
      <Navigate
        to="/profile"
        replace
      />
    );
  }

  let message = mockAuth
    ? 'Откройте профиль тестового аккаунта.'
    : 'Войдите в аккаунт «ЗАРЯ». Логин и пароль вводятся на странице Keycloak.';
  if (session.isPending) {
    message = 'Проверяем сессию.';
  } else if (state in accountMessages) {
    message =
      accountMessages[/** @type {keyof typeof accountMessages} */ (state)];
  }

  const actionError = signIn.isError || signOut.isError;
  const callbackError =
    !mockAuth && !account && params.get('error') === 'keycloak';

  return (
    <main
      id="content"
      className="login-page"
      tabIndex={-1}
    >
      <div className="login-page__card">
        <div className="login-page__body">
          <h1>Вход</h1>
          <p className="login-page__message">{message}</p>
          {session.isError && <p role="alert">Не удалось проверить сессию.</p>}
          {(actionError || callbackError) && (
            <p role="alert">
              Не удалось завершить операцию. Повторите попытку.
            </p>
          )}
          <div className="login-page__actions">
            {session.isError && mockAuth ? (
              <button
                className="button zarya-button"
                disabled={session.isFetching}
                onClick={() => session.refetch()}
                type="button"
              >
                Повторить запрос
              </button>
            ) : (
              <button
                className="button zarya-button"
                disabled={
                  session.isPending || signIn.isPending || signOut.isPending
                }
                onClick={() => signIn.mutate()}
                type="button"
              >
                {mockAuth ? 'Тестовый вход' : 'Войти через Keycloak'}
              </button>
            )}
            {account && (
              <button
                className="button button--outline"
                disabled={signOut.isPending || signIn.isPending}
                onClick={() => signOut.mutate()}
                type="button"
              >
                Выйти
              </button>
            )}
          </div>
          <Link
            className="login-page__back"
            to="/"
          >
            На главную
          </Link>
        </div>
        <div
          className="login-page__brand"
          aria-hidden="true"
        />
      </div>
    </main>
  );
}
