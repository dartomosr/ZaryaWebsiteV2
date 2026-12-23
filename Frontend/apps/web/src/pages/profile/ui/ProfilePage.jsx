// Модуль ProfilePage.jsx — операции раздела ui.
import { usePageMetadata } from '../../../shared/lib/usePageMetadata.js';
import { useQuery } from '@tanstack/react-query';
import { Navigate } from 'react-router';
import { StatusPage } from '../../../shared/ui/status-page/StatusPage.jsx';
import {
  profileQuery,
  sessionQuery,
  useLogout,
} from '../../../entities/session/index.js';
import '../../../shared/ui/account-page/account-page.css';
import { ProfileDetails } from './ProfileDetails.jsx';
import './profile-page.css';
// ProfilePage — отображает профиль пользователя.
// Вход: signOut; hint.
// Результат: разметка React для ProfilePage.
/** @param {{ signOut?: () => void,hint?:string }} props */
export function ProfilePage({ signOut, hint }) {
  usePageMetadata('Профиль', 'Профиль пользователя ЗАРЯ.');
  const session = useQuery(sessionQuery);
  const snapshot =
    session.isSuccess && session.data.state === 'active' ? session.data : null;
  const profile = useQuery(profileQuery(snapshot?.user?.id));
  const logout = useLogout(signOut);

  if (session.isSuccess && !snapshot) {
    return (
      <Navigate
        to="/login"
        replace
      />
    );
  }

  if (!snapshot) {
    return (
      <StatusPage
        title="Профиль"
        message={
          session.isError ? 'Не удалось проверить сессию.' : 'Проверяем сессию.'
        }
      >
        {session.isError && (
          <button
            className="button button--outline"
            disabled={session.isFetching}
            onClick={() => {
              return session.refetch();
            }}
            type="button"
          >
            Повторить запрос
          </button>
        )}
      </StatusPage>
    );
  }

  const account = profile.isSuccess ? profile.data : undefined;

  return (
    <main
      id="content"
      className="account-page"
      tabIndex={-1}
    >
      <div className="container">
        <header className="account-page__header">
          <h1>Профиль</h1>
          <button
            className="profile-page__logout"
            disabled={logout.isPending}
            onClick={() => {
              logout.mutate();
            }}
            type="button"
          >
            Выйти
          </button>
        </header>
        {logout.isError && <p role="alert">Не удалось завершить сессию.</p>}

        {profile.isPending && <p role="status">Загружаем профиль.</p>}
        {profile.isError && (
          <div className="profile-page__error">
            <p role="alert">Не удалось получить профиль.</p>
            <button
              className="button button--outline"
              disabled={profile.isFetching}
              onClick={() => {
                return profile.refetch();
              }}
              type="button"
            >
              Повторить запрос
            </button>
          </div>
        )}

        {account && (
          <ProfileDetails
            key={account.id}
            account={account}
            mock={Boolean(signOut)}
            hint={hint}
          />
        )}
      </div>
    </main>
  );
}
