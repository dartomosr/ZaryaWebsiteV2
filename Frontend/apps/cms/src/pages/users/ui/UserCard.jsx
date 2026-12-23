// Модуль UserCard.jsx — операции раздела ui.
import { useState } from 'react';
import { availableRoles, roleNames } from '@zarya/auth';
import { StaffIcon, StaffIdentity } from '@zarya/ui';
import { useDirectory } from '../../../shared/useDirectory.js';
import { getUser } from '../api/directory.js';
import { UserDialog } from './UserDialog.jsx';
// restriction — определяет действующий запрет.
// Вход: user — данные пользователя.
// Результат: результат операции restriction.
/** @typedef {import('../api/directory.js').Entry} Entry */
/** @param {Entry} user */
function restriction(user) {
  if (user.commentingRestriction === 'none') {
    return 'Нет';
  }
  if (user.commentingRestriction === 'permanent') {
    return 'Бессрочный';
  }
  if (user.commentingBanEndsAt) {
    return 'До ' + new Date(user.commentingBanEndsAt).toLocaleString('ru-RU');
  }

  return 'Временный';
}

// UserCard — отображает карточку пользователя.
// Вход: id — ключ записи; access — разрешённые действия; notify; onRole.
// Результат: разметка React для UserCard.
/** @param {{id:string,access:import('@zarya/ui').StaffContext,notify:(message:string)=>void,onRole:(user:Entry)=>void}} props */
export function UserCard({ id, access, notify, onRole }) {
  const {
    data: user,
    error,
    update,
    retry,
  } = useDirectory(getUser, id, access.deny);
  const [action, setAction] = useState('');
  if (error) {
    return (
      <div
        role="alert"
        className="detail"
      >
        {error}{' '}
        <button
          className="plain"
          onClick={retry}
        >
          Повторить
        </button>
      </div>
    );
  }
  if (!user) {
    return <p role="status">Загружаем карточку…</p>;
  }
  const roles = availableRoles(access.user.role, user);
  const self = access.user.id === id;
  const owner = access.user.role === 'owner';
  const canTransfer =
    owner &&
    !self &&
    user.role !== 'owner' &&
    user.emailVerified &&
    user.twoFactorEnabled;

  // renderRecoveryAction — формирует разметку Recovery команду.
  // Вход: нет параметров.
  // Результат: результат операции renderRecoveryAction.
  const renderRecoveryAction = () => {
    if (user.emailVerified) {
      return (
        <button
          className="outline"
          onClick={() => {
            setAction('recovery');
          }}
        >
          Восстановить доступ
        </button>
      );
    }

    return (
      <small>
        Для назначения роли и восстановления доступа нужно подтвердить почту.
      </small>
    );
  };

  return (
    <section
      className="detail"
      aria-label="Карточка пользователя"
    >
      <h2 className="kicker">
        Карточка пользователя <StaffIcon name="users" />
      </h2>
      <StaffIdentity user={user} />
      <div className="props">
        <div>
          <span>Роль</span>
          <b>{roleNames[user.role]}</b>
        </div>
        <div>
          <span>Электронная почта</span>
          <b>{user.email}</b>
        </div>
        <div>
          <span>Статус почты</span>
          <b>{user.emailVerified ? 'Подтверждена' : 'Не подтверждена'}</b>
        </div>
        <div>
          <span>Двухфакторная защита</span>
          <b>{user.twoFactorEnabled ? 'Включена' : 'Выключена'}</b>
        </div>
        <div>
          <span>Запрет комментариев</span>
          <b>{restriction(user)}</b>
        </div>
      </div>
      {self && (
        <small>
          Это ваша учётная запись. Для изменения профиля перейдите на сайт.
        </small>
      )}
      {!self && (
        <div className="actions">
          {roles.length > 0 && (
            <button
              className="primary"
              onClick={() => {
                setAction('role');
              }}
            >
              Изменить роль
            </button>
          )}
          {renderRecoveryAction()}
          {canTransfer && (
            <button
              className="plain"
              onClick={() => {
                setAction('transfer');
              }}
            >
              Передать владение
            </button>
          )}
          {owner && !canTransfer && (
            <small>
              Передача владения доступна после подтверждения почты и настройки
              2FA.
            </small>
          )}
        </div>
      )}
      {action && (
        <UserDialog
          user={user}
          access={access}
          action={action}
          roles={roles}
          cancel={() => {
            setAction('');
          }}
          onRole={(changed) => {
            update(changed);
            onRole(changed);
          }}
          notify={notify}
        />
      )}
    </section>
  );
}
