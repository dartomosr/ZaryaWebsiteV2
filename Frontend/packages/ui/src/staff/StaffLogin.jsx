// Модуль StaffLogin.jsx — операции раздела staff.
import { useState, useRef } from 'react';
import { QRCodeSVG } from 'qrcode.react';
import { AuthError, ProfileAccessError } from '@zarya/auth';

// StaffLogin — отображает форму служебного входа.
// Вход: auth; mock; access — разрешённые действия.
// Результат: разметка React для StaffLogin.
/** @typedef {import('@zarya/auth').AuthApi} AuthApi */
/** @param {{auth:AuthApi, mock?:import('@zarya/auth').MockAuth, access:ReturnType<typeof import('./useStaffSession.js').useStaffSession>}} props */
export function StaffLogin({ auth, mock: mockAuth, access }) {
  const mock = import.meta.env.DEV ? mockAuth : undefined;
  const { session, error, notice, logout, close } = access;
  const [problem, setProblem] = useState('');
  const busy = useRef(false);
  const [pending, setPending] = useState(false);
  const [setup, setSetup] = useState(
    /** @type {Awaited<ReturnType<AuthApi['setup']>>|null} */ (null),
  );
  const [codes, setCodes] = useState(/** @type {string[]} */ ([]));
  const state = session?.state;
  // submit — проверяет поля и отправляет форму.
  // Вход: event — событие интерфейса.
  // Результат: Promise — без возвращаемого значения.
  /** @param {import('react').SubmitEvent<HTMLFormElement>} event */
  async function submit(event) {
    event.preventDefault();
    if (busy.current) {
      return;
    }
    busy.current = true;
    setPending(true);
    setProblem('');
    const form = new FormData(event.currentTarget);
    const code = String(form.get('code') ?? '').trim();
    try {
      if (state === 'anonymous') {
        if (!mock) {
          await auth.startLogin();
          return;
        }
        mock.startLogin(String(form.get('account')));
      } else if (state === 'two_factor_required') {
        await auth.challenge({
          method:
            form.get('method') === 'recovery_code' ? 'recovery_code' : 'totp',
          code,
        });
      } else if (state === 'two_factor_setup_required' && !codes.length) {
        if (setup) {
          setCodes(await auth.confirm(code));
        } else {
          setSetup(await auth.setup());
        }
        return;
      }
      close();
    } catch (reason) {
      if (reason instanceof ProfileAccessError) {
        close('Сессия истекла. Войдите снова.');
        return;
      }
      if (reason instanceof AuthError) {
        setProblem(reason.message);
      } else {
        setProblem('Не удалось продолжить вход. Повторите попытку.');
      }
    } finally {
      busy.current = false;
      setPending(false);
    }
  }
  let title = 'Доступ закрыт',
    action = 'Проверить снова';
  if (error) {
    title = 'Доступ не подтверждён';
  } else if (!session) {
    return <p role="status">Проверяем доступ…</p>;
  } else if (state === 'anonymous') {
    title = 'Вход';
    action = 'Войти';
  } else if (state === 'two_factor_required') {
    title = 'Подтвердите вход';
    action = 'Подтвердить';
  } else if (state === 'two_factor_setup_required') {
    title = 'Настройка 2FA';
    action = setup ? 'Включить защиту' : 'Получить QR-код';
    if (codes.length) {
      title = 'Сохраните резервные коды';
      action = 'Коды сохранены';
    }
  }

  // renderLoginFields — формирует разметку форму входа поля формы.
  // Вход: нет параметров.
  // Результат: результат операции renderLoginFields.
  function renderLoginFields() {
    if (mock) {
      return (
        <>
          <label>
            Тестовый аккаунт
            <select
              name="account"
              defaultValue="admin"
            >
              {mock.choices().map((item) => {
                return (
                  <option
                    key={item.id}
                    value={item.id}
                  >
                    {item.label} · @{item.id}
                  </option>
                );
              })}
            </select>
          </label>
          <small>{mock.notice}</small>
        </>
      );
    }

    return (
      <p>
        Используйте служебную учётную запись Keycloak. Для входа потребуется
        второй фактор.
      </p>
    );
  }

  return (
    <form
      onSubmit={submit}
      className="staff-login"
    >
      <h1>{title}</h1>
      {notice && <p role="status">{notice}</p>}
      {error && <p role="alert">{error}</p>}
      <fieldset disabled={pending}>
        {state === 'anonymous' && renderLoginFields()}
        {state === 'active' && (
          <p>
            У аккаунта @{session?.user?.username} нет доступа к этому разделу.
            Проверьте роль, подтверждение почты и двухфакторную защиту.
          </p>
        )}
        {state === 'email_verification_required' && (
          <p>Подтвердите почту в личном кабинете сайта и войдите снова.</p>
        )}
        {state === 'two_factor_required' && (
          <label>
            Второй фактор
            <select name="method">
              <option value="totp">Приложение-аутентификатор</option>
              <option value="recovery_code">Резервный код</option>
            </select>
          </label>
        )}
        {state === 'two_factor_setup_required' && !setup && (
          <p>
            Для служебного доступа добавьте аккаунт в приложение-аутентификатор.
          </p>
        )}
        {setup && !codes.length && (
          <>
            <QRCodeSVG
              size={176}
              marginSize={4}
              value={setup.otpauthUrl}
              title="QR-код настройки 2FA"
            />
            <p>Отсканируйте QR-код или введите ключ вручную.</p>
            <code>{setup.secret}</code>
          </>
        )}
        {codes.length > 0 && (
          <>
            <p>
              Эти коды показываются один раз. Каждый действует до первого
              использования.
            </p>
            <div className="codes">
              {codes.map((code) => (
                <code key={code}>{code}</code>
              ))}
            </div>
          </>
        )}
        {(state === 'two_factor_required' || setup) && !codes.length && (
          <>
            <label>
              Код подтверждения
              <input
                name="code"
                autoComplete="one-time-code"
                maxLength={128}
                required
              />
            </label>
            {mock && <small>{mock.factorHint}</small>}
          </>
        )}
        {problem && <p role="alert">{problem}</p>}
        <div className="actions">
          <button
            type="submit"
            className="primary"
          >
            {pending ? 'Подождите…' : action}
          </button>
          {(session || error) && state !== 'anonymous' && !codes.length && (
            <button
              type="button"
              className="plain"
              onClick={logout}
            >
              Выйти
            </button>
          )}
        </div>
      </fieldset>
    </form>
  );
}
