// Модуль AccessForms.jsx — операции раздела ui.
import { useState } from 'react';
import {
  AccountForm,
  NewPassword,
  accountApi,
  field,
  newPassword,
} from '../../../entities/session/index.js';

// Registration — отображает форму создания аккаунта.
// Вход: back — возврат к предыдущему экрану; registered — обработка регистрации.
// Результат: разметка React для Registration.
/** @param {{back:()=>void,registered:(login:string)=>void}} props */
export function Registration({ back, registered }) {
  return (
    <AccountForm
      submit="Зарегистрироваться"
      cancel={back}
      onSave={async (data) => {
        const username = field(data, 'username').trim();
        const displayName = field(data, 'displayName').trim();
        if (!/^[A-Za-z0-9_]{3,30}$/.test(username)) {
          throw new Error(
            'Логин должен содержать от 3 до 30 латинских букв, цифр или знаков подчёркивания.',
          );
        }
        if (field(data, 'email').trim().length > 320) {
          throw new Error(
            'Адрес электронной почты не должен превышать 320 символов.',
          );
        }
        if (displayName.length < 3 || displayName.length > 30) {
          throw new Error(
            'Укажите имя длиной от 3 до 30 символов без пробелов по краям.',
          );
        }
        await accountApi.register({
          username,
          displayName,
          email: field(data, 'email').trim(),
          password: newPassword(data),
        });
        registered(username);
      }}
    >
      <label>
        Логин
        <input
          name="username"
          autoComplete="username"
          pattern="[A-Za-z0-9_]{3,30}"
          required
          maxLength={30}
        />
      </label>
      <small>
        От 3 до 30 латинских букв, цифр или знаков подчёркивания. Логин нельзя
        изменить.
      </small>
      <label>
        Отображаемое имя
        <input
          name="displayName"
          required
          minLength={3}
          maxLength={30}
          autoComplete="nickname"
        />
      </label>
      <label>
        Электронная почта
        <input
          type="email"
          name="email"
          autoComplete="email"
          required
        />
      </label>
      <NewPassword />
    </AccountForm>
  );
}

// Recovery — отображает форму восстановления доступа.
// Вход: back — возврат к предыдущему экрану; done — уведомление об успехе; hint.
// Результат: разметка React для Recovery.
/** @param {{back:()=>void,done:(message:string)=>void,hint?:string}} props */
export function Recovery({ back, done, hint }) {
  const [password, setPassword] = useState(true);
  return (
    <div className="account-form">
      <p>
        Обратитесь к администрации ЗАРИ. Укажите логин и сообщите, что потеряли
        доступ к паролю или приложению-аутентификатору. Не отправляйте пароль и
        коды защиты.
      </p>
      <p>
        После проверки администрация отправит письмо на почту аккаунта. Введите
        одноразовый токен из письма.
      </p>
      <AccountForm
        key={String(password)}
        submit={password ? 'Сменить пароль' : 'Подтвердить восстановление'}
        cancel={back}
        onSave={async (data) => {
          const token = field(data, 'token').trim();
          if (password) {
            await accountApi.resetPassword(token, newPassword(data));
            done(
              'Пароль изменён. Войдите заново. Настройки двухфакторной защиты сохранены.',
            );
          } else {
            const status = await accountApi.recoverFactor(token);
            if (status === 'two_factor_setup_required') {
              done(
                'Войдите заново и настройте второй фактор для служебного доступа.',
              );
            } else {
              done('Второй фактор сброшен. Войдите заново.');
            }
          }
        }}
      >
        <label>
          Что нужно восстановить
          <select
            value={password ? 'password' : 'factor'}
            onChange={(event) => {
              setPassword(event.target.value === 'password');
            }}
          >
            <option value="password">Пароль</option>
            <option value="factor">
              Доступ без приложения-аутентификатора
            </option>
          </select>
        </label>
        <label>
          Токен из письма
          <input
            name="token"
            autoComplete="off"
            required
          />
        </label>
        {hint && <small>{hint}</small>}
        {password && <NewPassword />}
      </AccountForm>
    </div>
  );
}

// Verification — отображает подтверждение почты.
// Вход: back — возврат к предыдущему экрану; verified; resend; hint.
// Результат: разметка React для Verification.
/** @param {{back:()=>void,verified:()=>void,resend:boolean,hint?:string}} props */
export function Verification({ back, verified, resend, hint }) {
  const [sent, setSent] = useState(false);
  return (
    <div className="account-form">
      <AccountForm
        submit="Подтвердить почту"
        cancel={back}
        onSave={async (data) => {
          await accountApi.verify(field(data, 'token').trim());
          verified();
        }}
      >
        <label>
          Токен из письма
          <input
            name="token"
            autoComplete="off"
            required
          />
        </label>
        {hint && <small>{hint}</small>}
      </AccountForm>
      {resend && (
        <AccountForm
          submit="Отправить письмо повторно"
          onSave={async () => {
            await accountApi.resend();
            setSent(true);
          }}
        >
          {sent && <p role="status">Письмо отправлено.</p>}
        </AccountForm>
      )}
    </div>
  );
}
