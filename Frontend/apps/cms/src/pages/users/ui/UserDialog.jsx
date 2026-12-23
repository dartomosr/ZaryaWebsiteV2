// Модуль UserDialog.jsx — операции раздела ui.
import { useState, useRef, useLayoutEffect } from 'react';
import { roleNames, AuthError, ProfileAccessError } from '@zarya/auth';
import { changeRole, recover, transfer } from '../api/directory.js';
// UserDialog — отображает диалог управления профилем.
// Вход: user — данные пользователя; access — разрешённые действия; roles; action — команда; cancel — отмена действия; notify; onRole.
// Результат: разметка React для UserDialog.
/** @typedef {import('../api/directory.js').Entry} Entry */
/** @param {{user:Entry,access:import('@zarya/ui').StaffContext,roles:string[],action:string,cancel:()=>void,notify:(message:string)=>void,onRole:(user:Entry)=>void}} props */
export function UserDialog({
  user,
  access,
  roles,
  action,
  cancel,
  notify,
  onRole,
}) {
  const dialog = useRef(/** @type {HTMLDialogElement|null} */ (null));
  const busy = useRef(false);
  const [pending, setPending] = useState(false);
  const [error, setError] = useState('');
  const [role, setRole] = useState(roles[0]);
  const [factor, setFactor] = useState(false);
  const canRecoverFactor =
    user.twoFactorEnabled &&
    user.role !== 'owner' &&
    (user.role === 'user' || access.user.role === 'owner');
  const staffProof = factor && user.role !== 'user';
  useLayoutEffect(() => {
    const node = dialog.current;
    node?.showModal();
    return () => {
      node?.close();
    };
  }, []);

  // submit — проверяет поля и отправляет форму.
  // Вход: event — событие интерфейса.
  // Результат: Promise — без возвращаемого значения.
  /** @param {import('react').SubmitEvent<HTMLFormElement>} event */
  async function submit(event) {
    event.preventDefault();
    if (busy.current) {
      return;
    }
    const fields = new FormData(event.currentTarget);
    const code = String(fields.get('code') ?? '').trim();
    busy.current = true;
    setPending(true);
    setError('');
    try {
      if (action === 'role') {
        onRole(await changeRole(user.id, role));
      } else if (action === 'transfer') {
        await transfer(user.id, String(fields.get('password')), code);
        access.close(
          'Владение передано @' +
            user.username +
            '. Теперь вы обычный пользователь. Сеанс завершён.',
        );
        return;
      } else {
        if (!fields.has('verified')) {
          return;
        }
        await recover(
          user.id,
          factor,
          staffProof ? { method: 'totp', code } : undefined,
        );
        notify(
          'Запрос на восстановление ' +
            (factor ? '2FA' : 'пароля') +
            ' для @' +
            user.username +
            ' принят.',
        );
      }
      cancel();
    } catch (reason) {
      if (
        reason instanceof ProfileAccessError ||
        (reason instanceof AuthError && reason.status === 401)
      ) {
        access.close('Сессия истекла. Войдите снова.');
        return;
      }
      if (reason instanceof AuthError && reason.status === 403) {
        await access.refresh();
      }
      if (reason instanceof AuthError) {
        setError(reason.message);
      } else {
        setError(
          'Нет подтверждения операции. Проверьте состояние аккаунта перед повтором.',
        );
      }
    } finally {
      busy.current = false;
      setPending(false);
    }
  }
  let title = 'Изменить роль',
    label = 'Сохранить роль';
  if (action === 'transfer') {
    title = 'Передать владение';
    label = 'Подтвердить передачу';
  }
  if (action === 'recovery') {
    title = 'Восстановить доступ';
    label = 'Запросить ссылку';
  }
  return (
    <dialog
      ref={dialog}
      aria-labelledby="dialog-title"
      onCancel={(event) => {
        event.preventDefault();
        if (!busy.current) {
          cancel();
        }
      }}
    >
      <form onSubmit={submit}>
        <h2 id="dialog-title">{title}</h2>
        <p>
          {user.displayName} · @{user.username}
        </p>
        <fieldset disabled={pending}>
          {action === 'role' && (
            <>
              <label>
                Новая роль
                <select
                  value={role}
                  onChange={(event) => {
                    setRole(event.target.value);
                  }}
                >
                  {roles.map((value) => {
                    return (
                      <option
                        key={value}
                        value={value}
                      >
                        {roleNames[value]}
                      </option>
                    );
                  })}
                </select>
              </label>
              <p>
                Текущая роль «{roleNames[user.role]}» будет заменена.
                Пользователю потребуется войти заново.
              </p>
              {role !== 'user' && !user.twoFactorEnabled && (
                <p>Служебный доступ откроется только после настройки 2FA.</p>
              )}
            </>
          )}
          {action === 'transfer' && (
            <>
              <p className="warning">
                Вы станете обычным пользователем и потеряете доступ к CMS и
                модерации. Служебные сеансы обоих аккаунтов завершатся.
              </p>
              <small>
                Ваши ключи аварийного доступа и ссылки восстановления утратят
                силу. Новому владельцу потребуется собственный аварийный ключ.
              </small>
              <label>
                Ваш пароль
                <input
                  type="password"
                  autoComplete="current-password"
                  name="password"
                  required
                />
              </label>
            </>
          )}
          {action === 'recovery' && (
            <>
              <label>
                Что восстановить
                <select
                  value={factor ? 'factor' : 'password'}
                  onChange={(event) => {
                    setFactor(event.target.value === 'factor');
                  }}
                >
                  <option value="password">Пароль</option>
                  {canRecoverFactor && (
                    <option value="factor">Второй фактор</option>
                  )}
                </select>
              </label>
              <p>
                Одноразовая ссылка придёт на {user.email}. Запрос не отключает
                двухфакторную защиту.
              </p>
              {user.role === 'owner' && (
                <small>
                  Для восстановления 2FA владельца предусмотрена отдельная
                  аварийная процедура.
                </small>
              )}
              <label className="check">
                <input
                  type="checkbox"
                  name="verified"
                  required
                />
                Я проверил, что пользователь контролирует эту почту.
              </label>
            </>
          )}
          {(staffProof || action === 'transfer') && (
            <label>
              Ваш код из приложения
              <input
                name="code"
                autoComplete="one-time-code"
                inputMode="numeric"
                minLength={6}
                maxLength={12}
                required
              />
            </label>
          )}
          {action === 'transfer' && (
            <label className="check">
              <input
                type="checkbox"
                required
              />
              Я согласен передать владение @{user.username} и потерять свои
              полномочия.
            </label>
          )}
          {error && <p role="alert">{error}</p>}
          <div className="actions">
            <button
              type="submit"
              className="primary"
            >
              {pending ? 'Подождите…' : label}
            </button>
            <button
              type="button"
              className="plain"
              onClick={cancel}
            >
              Отмена
            </button>
          </div>
        </fieldset>
      </form>
    </dialog>
  );
}
