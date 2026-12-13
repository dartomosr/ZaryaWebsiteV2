import { useQuery } from '@tanstack/react-query';
import { useState } from 'react';
import { Navigate } from 'react-router';
import { StatusPage } from '../../../shared/ui/status-page/StatusPage.jsx';
import {
  profileQuery,
  sessionQuery,
  useLogout,
} from '../../../entities/session/index.js';
import { ProfileDebugView, SessionDetails } from './ProfileDebugView.jsx';
import { ProfileDetails } from './ProfileDetails.jsx';
import './profile-page.css';
/** @param {{ signOut?: () => void }} props */
export function ProfilePage({ signOut }) {
  const [debugModeSelected, setDebugModeSelected] = useState(false);
  const showDebug = import.meta.env.DEV && debugModeSelected;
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
            onClick={() => session.refetch()}
            type="button"
          >
            Повторить запрос
          </button>
        )}
      </StatusPage>
    );
  }

  const account = profile.isSuccess ? profile.data : undefined;

  const displayName = account?.displayName ?? snapshot.user?.displayName;

  return (
    <main
      id="content"
      className="profile-page"
      tabIndex={-1}
    >
      <div className="container">
        <header className="profile-page__header">
          <h1>Профиль</h1>
          <button
            className="button button--outline"
            disabled={logout.isPending}
            onClick={() => logout.mutate()}
            type="button"
          >
            Выйти
          </button>
        </header>
        {logout.isError && <p role="alert">Не удалось завершить сессию.</p>}

        {import.meta.env.DEV && (
          <div
            className="profile-page__views"
            role="group"
            aria-label="Вид профиля"
          >
            <button
              type="button"
              className="button button--outline"
              aria-pressed={!showDebug}
              onClick={() => setDebugModeSelected(false)}
            >
              Пользовательский вид
            </button>
            <button
              type="button"
              className="button button--outline"
              aria-pressed={showDebug}
              onClick={() => setDebugModeSelected(true)}
            >
              Отладочный вид
            </button>
          </div>
        )}

        <div
          className={
            showDebug
              ? 'profile-page__grid'
              : 'profile-page__grid profile-page__grid--user'
          }
        >
          <section
            className="profile-page__panel"
            aria-labelledby="profile-account-title"
          >
            {showDebug ? (
              <h2 id="profile-account-title">Данные аккаунта</h2>
            ) : (
              <div className="profile-page__identity">
                {account?.avatarUrl ? (
                  <img
                    className="profile-page__avatar"
                    src={account.avatarUrl}
                    alt=""
                  />
                ) : (
                  <span
                    className="profile-page__avatar"
                    aria-hidden="true"
                  >
                    {displayName?.slice(0, 1)}
                  </span>
                )}
                <h2 id="profile-account-title">{displayName}</h2>
              </div>
            )}
            {profile.isPending && <p role="status">Загружаем профиль.</p>}
            {profile.isError && (
              <div className="profile-page__error">
                <p role="alert">Не удалось получить профиль.</p>
                <button
                  className="button button--outline"
                  disabled={profile.isFetching}
                  onClick={() => profile.refetch()}
                  type="button"
                >
                  Повторить запрос
                </button>
              </div>
            )}

            {account &&
              (showDebug ? (
                <ProfileDebugView account={account} />
              ) : (
                <ProfileDetails account={account} />
              ))}
          </section>
          {showDebug && <SessionDetails snapshot={snapshot} />}
        </div>
      </div>
    </main>
  );
}
