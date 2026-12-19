import { usePageMetadata } from '../../../shared/lib/usePageMetadata.js';
import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query';
import { Link, Navigate, useSearchParams } from 'react-router';
import {
  startLogin,
  sessionQuery,
  useLogout,
} from '../../../entities/session/index.js';
import '../../../shared/ui/account-page/account-page.css';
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
  usePageMetadata('Вход в аккаунт', 'Вход в аккаунт ЗАРЯ.');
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
    ? 'В тестовом режиме профиль откроется без пароля.'
    : 'Введите логин и пароль на следующей странице.';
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
      className="account-page"
      tabIndex={-1}
    >
      <div className="container">
        <header className="account-page__header">
          <h1>Вход в аккаунт</h1>
        </header>
        <div className="account-page__highlight">
          <div className="login-page__body">
            <h2>{account?.displayName || 'Аккаунт ЗАРИ'}</h2>
            {!session.isError && (
              <p className="login-page__message">{message}</p>
            )}
            {session.isError && (
              <p role="alert">Не удалось проверить сессию.</p>
            )}
            {(actionError || callbackError) && (
              <p role="alert">
                Не удалось завершить операцию. Повторите попытку.
              </p>
            )}
          </div>
          <div className="login-page__actions">
            {session.isError ? (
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
                Войти
                <svg
                  aria-hidden="true"
                  width="24"
                  height="24"
                  viewBox="0 0 24 24"
                  fill="none"
                  stroke="currentColor"
                  strokeWidth="2"
                >
                  <path d="M2 12H21M13 4L21 12L13 20" />
                </svg>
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
        </div>
        <Link
          className="login-page__back"
          to="/"
        >
          <span aria-hidden="true">←</span> На главную
        </Link>
      </div>
    </main>
  );
}
