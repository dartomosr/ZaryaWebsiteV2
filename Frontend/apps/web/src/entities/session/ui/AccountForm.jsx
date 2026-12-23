// Модуль AccountForm.jsx — операции раздела ui.
import { useRef, useState } from 'react';
import { ProfileAccessError } from '../api/session.js';
import { useAccountRefresh } from '../model/useAccountRefresh.js';

// field — извлекает строковое значение поля формы.
// Вход: data — данные для обработки; name — имя поля или ресурса.
// Результат: результат операции field.
/** @param {FormData} data @param {string} name */
export function field(data, name) {
  return String(data.get(name) ?? '');
}

// proof — собирает способ и код подтверждения доступа.
// Вход: data — данные для обработки.
// Результат: объект с полями method, code.
/** @param {FormData} data @returns {import('../api/account.js').Proof} */
export function proof(data) {
  return {
    method:
      field(data, 'method') === 'recovery_code' ? 'recovery_code' : 'totp',
    code: field(data, 'code').trim(),
  };
}

// newPassword — проверяет совпадение паролей, длину, наличие буквы и цифры.
// Вход: data — данные для обработки.
// Результат: проверенный пароль либо исключение с причиной отказа.
/** @param {FormData} data */
export function newPassword(data) {
  const password = field(data, 'newPassword');
  if (password !== field(data, 'repeat')) {
    throw new Error('Пароли не совпадают.');
  }
  if (
    password.length < 8 ||
    password.length > 128 ||
    !/\p{L}/u.test(password) ||
    !/[0-9]/.test(password)
  ) {
    throw new Error(
      'Пароль должен содержать от 8 до 128 символов, хотя бы одну букву и цифру от 0 до 9.',
    );
  }
  return password;
}

// NewPassword — отображает поля нового пароля и его повтора.
// Вход: нет параметров.
// Результат: разметка React для NewPassword.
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

// CurrentPassword — отображает поле текущего пароля.
// Вход: нет параметров.
// Результат: разметка React для CurrentPassword.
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

// ProofFields — отображает выбор способа и кода подтверждения.
// Вход: нет параметров.
// Результат: разметка React для ProofFields.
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

// AccountForm — отображает форму аккаунта с блокировкой повторной отправки.
// Вход: children — вложенные элементы; submit — подпись кнопки; cancel — отмена действия; onSave — отправка формы; danger — признак необратимого действия.
// Результат: разметка React для AccountForm.
/**
 * @param {{children?:import('react').ReactNode,submit:string,cancel?:()=>void,onSave:(data:FormData)=>Promise<unknown>,danger?:boolean}} props
 */
export function AccountForm({ children, submit, cancel, onSave, danger }) {
  const [error, setError] = useState('');
  const [pending, setPending] = useState(false);
  const busy = useRef(false);
  const refresh = useAccountRefresh();
  // save — сохраняет внесённые изменения.
  // Вход: event — событие интерфейса.
  // Результат: Promise — без возвращаемого значения.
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
      onInvalidCapture={(event) => {
        const input = event.target;
        if (!(input instanceof HTMLInputElement)) {
          return;
        }
        const label = input.labels?.[0]?.textContent?.trim() || 'Поле';
        if (input.validity.valueMissing) {
          setError('Заполните поле «' + label + '».');
        } else if (input.type === 'email') {
          setError('Введите адрес вида name@example.com, до 320 символов.');
        } else if (input.name === 'username') {
          setError(
            'Логин должен содержать от 3 до 30 латинских букв, цифр или знаков подчёркивания.',
          );
        } else {
          setError(label + '. ' + input.validationMessage);
        }
      }}
      onInput={() => setError('')}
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
