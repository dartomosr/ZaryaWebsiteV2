// Модуль TwoFactor.jsx — операции раздела ui.
import { useState } from 'react';
import { QRCodeSVG } from 'qrcode.react';
import { accountApi } from '../api/account.js';
import {
  AccountForm,
  field,
  CurrentPassword,
  ProofFields,
  proof,
} from './AccountForm.jsx';

// TwoFactor — отображает настройку второго фактора.
// Вход: mode — режим работы; done — уведомление об успехе; cancel — отмена действия; hint.
// Результат: разметка React для TwoFactor.
/** @param {{mode:'setup'|'rotate'|'disable',done:()=>void,cancel:()=>void,hint?:string}} props */
export function TwoFactor({ mode, done, cancel, hint }) {
  const [setup, setSetup] = useState(
    /** @type {Awaited<ReturnType<typeof accountApi.setup>>|null} */ (null),
  );
  const [codes, setCodes] = useState(/** @type {string[]} */ ([]));
  if (codes.length) {
    return (
      <div
        className="account-form"
        role="status"
      >
        <h3>Сохраните резервные коды</h3>
        <p>
          Каждый код можно использовать один раз. После закрытия этот список
          больше не появится.
        </p>
        <div className="account-codes">
          {codes.map((code) => (
            <code key={code}>{code}</code>
          ))}
        </div>
        <button
          className="button"
          type="button"
          onClick={done}
        >
          Коды сохранены
        </button>
      </div>
    );
  }
  if (mode !== 'setup') {
    return (
      <AccountForm
        cancel={cancel}
        submit={mode === 'disable' ? 'Отключить защиту' : 'Заменить коды'}
        onSave={async (data) => {
          const password = field(data, 'password');
          if (mode === 'disable') {
            await accountApi.disable(password, proof(data));
            done();
          } else {
            setCodes(await accountApi.rotate(password, proof(data)));
          }
        }}
      >
        {mode === 'rotate' && (
          <p>Прежние резервные коды перестанут действовать.</p>
        )}
        <CurrentPassword />
        <ProofFields />
        {hint && <small>{hint}</small>}
      </AccountForm>
    );
  }
  if (!setup) {
    return (
      <AccountForm
        key="start"
        cancel={cancel}
        submit="Получить QR-код"
        onSave={async () => {
          setSetup(await accountApi.setup());
        }}
      >
        <p>
          Откройте приложение-аутентификатор на телефоне. Добавьте аккаунт по
          QR-коду или введите ключ вручную.
        </p>
      </AccountForm>
    );
  }
  return (
    <AccountForm
      key="confirm"
      cancel={cancel}
      submit="Включить защиту"
      onSave={async (data) => {
        setCodes(await accountApi.confirm(field(data, 'code').trim()));
      }}
    >
      <div className="account-qr">
        <QRCodeSVG
          size={176}
          marginSize={4}
          value={setup.otpauthUrl}
          title="QR-код настройки двухфакторной защиты"
        />
        <div>
          <p>
            Отсканируйте код в приложении-аутентификаторе или введите ключ
            вручную.
          </p>
          <code>{setup.secret}</code>
          <small>Никому не передавайте этот ключ.</small>
        </div>
      </div>
      <label>
        Код из приложения
        <input
          name="code"
          required
          minLength={6}
          maxLength={12}
          inputMode="numeric"
          autoComplete="one-time-code"
        />
      </label>
      {hint && <small>{hint}</small>}
    </AccountForm>
  );
}
