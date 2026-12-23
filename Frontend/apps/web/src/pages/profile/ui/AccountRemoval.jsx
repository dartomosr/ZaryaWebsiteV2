// Модуль AccountRemoval.jsx — операции раздела ui.
import { useState } from 'react';
import {
  AccountForm,
  CurrentPassword,
  ProofFields,
  accountApi,
  field,
  proof,
} from '../../../entities/session/index.js';

// AccountRemoval — отображает форму удаления аккаунта.
// Вход: twoFactor; done — уведомление об успехе; cancel — отмена действия; hint.
// Результат: разметка React для AccountRemoval.
/** @param {{twoFactor:boolean,done:()=>void,cancel:()=>void,hint?:string}} props */
export function AccountRemoval({ twoFactor, done, cancel, hint }) {
  const [choice, setChoice] = useState('');
  if (!choice) {
    return (
      <AccountForm
        key="choose"
        submit="Продолжить"
        cancel={cancel}
        onSave={async (data) => {
          setChoice(field(data, 'comments'));
        }}
      >
        <h3>Удаление аккаунта</h3>
        <p>
          Аккаунт и реакции будут удалены без возможности восстановления. Чужие
          ответы останутся в обсуждениях.
        </p>
        <label>
          Что сделать с вашими комментариями?
          <select
            name="comments"
            required
            defaultValue=""
          >
            <option
              value=""
              disabled
            >
              Выберите действие
            </option>
            <option value="keep_anonymized">Оставить текст без имени</option>
            <option value="erase_text">Удалить текст</option>
          </select>
        </label>
      </AccountForm>
    );
  }
  return (
    <AccountForm
      key="confirm"
      submit="Удалить аккаунт навсегда"
      cancel={cancel}
      danger
      onSave={async (data) => {
        await accountApi.remove(
          field(data, 'password'),
          choice,
          twoFactor ? proof(data) : undefined,
        );
        done();
      }}
    >
      <h3>Подтвердите удаление</h3>
      <p>
        {choice === 'erase_text'
          ? 'Текст ваших комментариев будет удалён.'
          : 'Комментарии останутся без имени.'}{' '}
        Отменить удаление аккаунта будет невозможно.
      </p>
      <CurrentPassword />
      {twoFactor && <ProofFields />}
      {hint && <small>{hint}</small>}
      <label className="account-confirm">
        <input
          type="checkbox"
          required
        />
        Я понимаю последствия и хочу удалить аккаунт
      </label>
    </AccountForm>
  );
}
