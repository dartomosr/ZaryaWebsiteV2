import { useQuery } from '@tanstack/react-query';
import { useState } from 'react';
import { Navigate } from 'react-router';
import { StatusPage } from '../../../shared/ui/status-page/StatusPage.jsx';
import { profileQuery } from '../model/profile-query.js';
import { sessionQuery } from '../model/session-query.js';
import { useLogout } from '../model/useLogout.js';
import './profile-page.css';

const dateFormat = new Intl.DateTimeFormat('ru-RU', {
  dateStyle: 'medium',
  timeStyle: 'short',
  timeZone: 'UTC',
});

/** @param {string | null | undefined} value */
function displayDate(value) {
  if (!value || !Number.isFinite(Date.parse(value))) {
    return value;
  }
  return `${dateFormat.format(new Date(value))} UTC`;
}

/** @param {string | boolean | null | undefined} value */
function displayValue(value) {
  if (typeof value === 'boolean') {
    return value ? 'Да' : 'Нет';
  }
  if (value === undefined) {
    return 'Поле отсутствует';
  }
  return value ?? 'Не задано';
}

/** @param {{ fields: Array<[string, string | boolean | null | undefined]> }} props */
function Fields({ fields }) {
  return (
    <dl className="profile-page__fields">
      {fields.map(([label, value]) => (
        <div key={label}>
          <dt>{label}</dt>
          <dd>{displayValue(value)}</dd>
        </div>
      ))}
    </dl>
  );
}

/** @param {{ path: string, data: unknown }} props */
function ResponseJson({ path, data }) {
  return (
    <details className="profile-page__response">
      <summary>Ответ {path}</summary>
      <pre>{JSON.stringify(data, null, 2)}</pre>
    </details>
  );
}

/** @param {{ signOut?: () => void }} props */
export function ProfilePage({ signOut }) {
  const [debugModeSelected, setDebugModeSelected] = useState(false);
  const showDebug = import.meta.env.DEV && debugModeSelected;
  const session = useQuery(sessionQuery);
  const active = session.data?.state === 'active' && Boolean(session.data.user);
  const profile = useQuery({
    ...profileQuery,
    enabled: active,
  });
  const logout = useLogout(signOut);

  if (session.isSuccess && !active) {
    return (
      <Navigate
        to="/login"
        replace
      />
    );
  }

  if (!active) {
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
            onClick={() => session.refetch()}
            type="button"
          >
            Повторить запрос
          </button>
        )}
      </StatusPage>
    );
  }

  const snapshot = session.data;
  const account = profile.data;
  const capabilities = snapshot?.capabilities;
  const displayName = account?.displayName ?? snapshot?.user?.displayName;

  return (
    <main
      id="content"
      className="profile-page"
      tabIndex={-1}
    >
      <div className="container">
        <header className="profile-page__header">
          <div>
            <h1>Профиль</h1>
          </div>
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

        {session.isError && (
          <div className="profile-page__error">
            <p role="alert">Не удалось обновить сессию.</p>
            <button
              className="button button--outline"
              disabled={session.isFetching}
              onClick={() => session.refetch()}
              type="button"
            >
              Повторить запрос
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
            {profile.isSuccess && showDebug && (
              <>
                <Fields
                  fields={[
                    ['ID пользователя', account?.id],
                    ['Логин', account?.username],
                    ['Отображаемое имя', account?.displayName],
                    ['Электронная почта', account?.email],
                    ['Почта подтверждена', account?.emailVerified],
                    ['Ожидает подтверждения', account?.pendingEmail],
                    ['Роль', account?.role],
                    ['Двухфакторная проверка', account?.twoFactorEnabled],
                    ['Аватар', account?.avatarUrl],
                    ['Дата создания', displayDate(account?.createdAt)],
                  ]}
                />
                <ResponseJson
                  path="/api/me"
                  data={account}
                />
              </>
            )}
            {profile.isSuccess && !showDebug && (
              <Fields
                fields={[
                  ['Логин', account?.username],
                  ['Электронная почта', account?.email],
                  ['Почта подтверждена', account?.emailVerified],
                  ['Двухфакторная проверка', account?.twoFactorEnabled],
                ]}
              />
            )}
          </section>

          {showDebug && (
            <section
              className="profile-page__panel"
              aria-labelledby="profile-session-title"
            >
              <h2 id="profile-session-title">Сессия и права</h2>
              <Fields
                fields={[
                  ['Статус', snapshot?.state],
                  ['Действует до', displayDate(snapshot?.expiresAt)],
                  ['Следующий шаг', snapshot?.nextStep],
                  ['Комментарии', capabilities?.canComment],
                  ['Реакции', capabilities?.canReact],
                  ['Доступ в CMS', capabilities?.canUseCms],
                  ['Модерация', capabilities?.canModerate],
                  ['Управление пользователями', capabilities?.canManageUsers],
                ]}
              />
              <ResponseJson
                path="/api/auth/session"
                data={snapshot}
              />
            </section>
          )}
        </div>
      </div>
    </main>
  );
}
