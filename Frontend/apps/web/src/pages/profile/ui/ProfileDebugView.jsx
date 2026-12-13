import { ProfileFields } from './ProfileFields.jsx';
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

/** @param {{ path: string, data: unknown }} props */
function ResponseJson({ path, data }) {
  return (
    <details className="profile-page__response">
      <summary>Ответ {path}</summary>
      <pre>{JSON.stringify(data, null, 2)}</pre>
    </details>
  );
}

/** @param {{ account: import('../../../entities/session/index.js').UserProfile }} props */
export function ProfileDebugView({ account }) {
  return (
    <>
      <ProfileFields
        fields={[
          ['ID пользователя', account.id],
          ['Логин', account.username],
          ['Отображаемое имя', account.displayName],
          ['Электронная почта', account.email],
          ['Почта подтверждена', account.emailVerified],
          ['Ожидает подтверждения', account.pendingEmail],
          ['Роль', account.role],
          ['Двухфакторная проверка', account.twoFactorEnabled],
          ['Аватар', account.avatarUrl],
          ['Дата создания', displayDate(account.createdAt)],
        ]}
      />
      <ResponseJson
        path="/api/me"
        data={account}
      />
    </>
  );
}
/** @param {{ snapshot: import('../../../entities/session/index.js').Session }} props */
export function SessionDetails({ snapshot }) {
  const { capabilities } = snapshot;
  return (
    <section
      className="profile-page__panel"
      aria-labelledby="profile-session-title"
    >
      <h2 id="profile-session-title">Сессия и права</h2>
      <ProfileFields
        fields={[
          ['Статус', snapshot.state],
          ['Действует до', displayDate(snapshot.expiresAt)],
          ['Следующий шаг', snapshot.nextStep],
          ['Комментарии', capabilities.canComment],
          ['Реакции', capabilities.canReact],
          ['Доступ в CMS', capabilities.canUseCms],
          ['Модерация', capabilities.canModerate],
          ['Управление пользователями', capabilities.canManageUsers],
        ]}
      />
      <ResponseJson
        path="/api/auth/session"
        data={snapshot}
      />
    </section>
  );
}
