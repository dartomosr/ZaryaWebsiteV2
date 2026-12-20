import { useRef, useState } from 'react';
import { ProfileAccessError } from '../api/session.js';
import { useAccountRefresh } from '../model/useAccountRefresh.js';

/** @param {FormData} data @param {string} name */
export function field(data, name) {
  return String(data.get(name) ?? '');
}

/** @param {FormData} data @returns {import('../api/account.js').Proof} */
export function proof(data) {
  return {
    method:
      field(data, 'method') === 'recovery_code' ? 'recovery_code' : 'totp',
    code: field(data, 'code').trim(),
  };
}

/** @param {FormData} data */
export function newPassword(data) {
  const password = field(data, 'newPassword');
  if (password !== field(data, 'repeat')) {
    throw new Error('Пароли не совпадают.');
  }
  if (
    password.length < 8 ||
    !/\p{L}/u.test(password) ||
    !/[0-9]/.test(password)
  ) {
    throw new Error('Введите не менее 8 символов, включая букву и цифру.');
  }
  return password;
}

export function NewPassword() {
  return (
    <>
      <label>
        Новый пароль
        <input
          type="password"
          autoComplete="new-password"
          name="newPassword"
          minLength={8}
          maxLength={128}
          required
        />
      </label>
      <small>От 8 до 128 символов, включая букву и цифру.</small>
      <label>
        Повторите пароль
        <input
          type="password"
          name="repeat"
          autoComplete="new-password"
          maxLength={128}
          required
        />
      </label>
    </>
  );
}

export function CurrentPassword() {
  return (
    <label>
      Текущий пароль
      <input
        name="password"
        type="password"
        autoComplete="current-password"
        required
      />
    </label>
  );
}

export function ProofFields() {
  return (
    <>
      <label>
        Способ подтверждения
        <select name="method">
          <option value="totp">Приложение-аутентификатор</option>
          <option value="recovery_code">Резервный код</option>
        </select>
      </label>
      <label>
        Код подтверждения
        <input
          name="code"
          autoComplete="one-time-code"
          maxLength={128}
          required
        />
      </label>
    </>
  );
}

/**
 * @param {{children?:import('react').ReactNode,submit:string,cancel?:()=>void,onSave:(data:FormData)=>Promise<unknown>,danger?:boolean}} props
 */
export function AccountForm({ children, submit, cancel, onSave, danger }) {
  const [error, setError] = useState('');
  const [pending, setPending] = useState(false);
  const busy = useRef(false);
  const refresh = useAccountRefresh();
  /** @param {import('react').SubmitEvent<HTMLFormElement>} event */
  async function save(event) {
    event.preventDefault();
    if (busy.current) {
      return;
    }
    busy.current = true;
    setPending(true);
    setError('');
    try {
      await onSave(new FormData(event.currentTarget));
    } catch (reason) {
      if (reason instanceof ProfileAccessError) {
        await refresh();
      }
      if (
        reason instanceof Error &&
        !(reason instanceof TypeError || reason instanceof SyntaxError)
      ) {
        setError(reason.message);
      } else {
        setError('Не удалось получить ответ сервера. Попробуйте ещё раз.');
      }
    } finally {
      busy.current = false;
      setPending(false);
    }
  }
  return (
    <form
      className="account-form"
      onSubmit={save}
      aria-busy={pending}
    >
      <fieldset disabled={pending}>
        {children}
        {error && <p role="alert">{error}</p>}
        <div className="account-actions">
          <button
            type="submit"
            className={danger ? 'button account-danger' : 'button'}
          >
            {pending ? 'Подождите…' : submit}
          </button>
          {cancel && (
            <button
              className="account-link"
              type="button"
              onClick={cancel}
            >
              Отмена
            </button>
          )}
        </div>
      </fieldset>
    </form>
  );
}
