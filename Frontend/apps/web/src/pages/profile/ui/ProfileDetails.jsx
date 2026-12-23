// Модуль ProfileDetails.jsx — операции раздела ui.
import { useState } from 'react';
import { Avatar } from '../../../shared/ui/avatar/Avatar.jsx';
import {
  AccountForm,
  CurrentPassword,
  NewPassword,
  ProofFields,
  TwoFactor,
  accountApi,
  field,
  newPassword,
  proof,
  useAccountRefresh,
} from '../../../entities/session/index.js';
import { ProfileEditor } from './ProfileEditor.jsx';
import { AccountRemoval } from './AccountRemoval.jsx';

// ProfileDetails — отображает сведения об аккаунте.
// Вход: account — данные профиля; hint; mock.
// Результат: разметка React для ProfileDetails.
/** @param {{account:import('../../../entities/session/index.js').UserProfile,hint?:string,mock:boolean}} props */
export function ProfileDetails({ account, hint, mock }) {
  const [panel, setPanel] = useState('');
  const [notice, setNotice] = useState('');
  const refresh = useAccountRefresh();
  const name = account.displayName || account.username;
  // open — открывает диалог для текущего объекта.
  // Вход: next — следующий обработчик или состояние.
  // Результат: без возвращаемого значения.
  /** @param {string} next */
  function open(next) {
    setNotice('');
    setPanel(next);
  }
  // cancel — отменяет текущую операцию.
  // Вход: нет параметров.
  // Результат: без возвращаемого значения.
  function cancel() {
    open('');
    void refresh();
  }
  // done — завершает действие и сообщает результат.
  // Вход: message — пояснение для получателя.
  // Результат: без возвращаемого значения.
  /** @param {string} message */
  function done(message) {
    setNotice(message);
    setPanel('');
    void refresh();
  }
  // action — обрабатывает команду интерфейса.
  // Вход: next — следующий обработчик или состояние; label — Label; style — Style.
  // Результат: результат операции action.
  /** @param {string} next @param {string} label @param {string} [style] */
  function action(next, label, style = 'account-link') {
    return (
      <button
        type="button"
        className={style}
        aria-expanded={panel === next}
        disabled={Boolean(panel)}
        onClick={() => {
          open(next);
        }}
      >
        {label}
      </button>
    );
  }
  let protection = account.twoFactorEnabled ? 'Включена' : 'Отключена';
  if (!mock) {
    protection = account.twoFactorEnabled
      ? 'Вход с OTP'
      : 'OTP при входе не подтверждён';
  }

  // renderProfile — формирует разметку профиль.
  // Вход: нет параметров.
  // Результат: результат операции renderProfile.
  function renderProfile() {
    if (panel === 'profile') {
      return (
        <ProfileEditor
          account={account}
          done={done}
          cancel={cancel}
        />
      );
    }

    return (
      <section
        className="account-page__highlight"
        aria-labelledby="profile-name"
      >
        <Avatar
          className="profile-page__avatar"
          name={name}
          url={account.avatarUrl}
        />
        <div>
          <h2 id="profile-name">{name}</h2>
          <p className="profile-page__username">@{account.username}</p>
        </div>
        {action('profile', 'Изменить профиль', 'button button--outline')}
      </section>
    );
  }

  // renderSecurityActions — формирует разметку Security Actions.
  // Вход: нет параметров.
  // Результат: результат операции renderSecurityActions.
  function renderSecurityActions() {
    if (account.twoFactorEnabled) {
      return (
        <>
          {action('rotate', 'Заменить коды')}
          {account.role === 'user' && action('disable', 'Отключить')}
        </>
      );
    }

    return action('setup', 'Настроить');
  }

  // renderRemoval — формирует разметку Removal.
  // Вход: нет параметров.
  // Результат: результат операции renderRemoval.
  function renderRemoval() {
    if (account.role === 'owner') {
      return (
        <div className="account-form">
          <p>Сначала передайте владение другому пользователю.</p>
          <button
            type="button"
            className="account-link"
            onClick={cancel}
          >
            Закрыть
          </button>
        </div>
      );
    }

    return (
      <AccountRemoval
        twoFactor={account.twoFactorEnabled}
        done={() => {
          void refresh();
        }}
        cancel={cancel}
        hint={hint}
      />
    );
  }

  return (
    <>
      {notice && (
        <p
          role="status"
          className="account-note"
        >
          {notice}
        </p>
      )}
      {renderProfile()}
      <section
        className="profile-page__security"
        aria-labelledby="profile-security"
      >
        <h2 id="profile-security">Безопасность</h2>
        <dl>
          <div>
            <dt>Электронная почта</dt>
            <dd>
              {account.email || 'Не указана'}
              {account.email && (
                <span className="profile-page__verification">
                  {account.emailVerified ? 'Подтверждена' : 'Не подтверждена'}
                </span>
              )}
            </dd>
          </div>
          <div>
            <dt>Пароль</dt>
            <dd>{action('password', 'Изменить')}</dd>
          </div>
        </dl>
        {panel === 'password' && (
          <AccountForm
            submit="Изменить пароль"
            cancel={cancel}
            onSave={async (data) => {
              await accountApi.password(
                field(data, 'password'),
                newPassword(data),
                account.twoFactorEnabled ? proof(data) : undefined,
              );
              done('Пароль изменён. Настройки двухфакторной защиты сохранены.');
            }}
          >
            <CurrentPassword />
            <NewPassword />
            {account.twoFactorEnabled && <ProofFields />}
            {hint && <small>{hint}</small>}
          </AccountForm>
        )}
        <dl>
          <div>
            <dt>Двухфакторная защита</dt>
            <dd>
              <span>{protection}</span>
              {renderSecurityActions()}
            </dd>
          </div>
        </dl>
        {(panel === 'setup' || panel === 'disable' || panel === 'rotate') && (
          <TwoFactor
            mode={panel}
            cancel={cancel}
            hint={hint}
            done={() => {
              done('Настройки защиты обновлены.');
            }}
          />
        )}
        <dl>
          <div>
            <dt>Восстановление доступа</dt>
            <dd>{action('help', 'Как вернуть доступ')}</dd>
          </div>
        </dl>
        {panel === 'help' && (
          <div className="account-form">
            <p>
              Если потеряете пароль или телефон, обратитесь к администрации ЗАРИ
              и укажите логин. После проверки получите письмо. На странице входа
              выберите «Не могу войти» и введите токен из письма. Смена пароля
              не отключает второй фактор.
            </p>
            <button
              type="button"
              className="account-link"
              onClick={cancel}
            >
              Закрыть
            </button>
          </div>
        )}
      </section>
      <section className="profile-page__security">
        <div className="profile-management">
          <h2>Управление аккаунтом</h2>
          {panel !== 'delete' && action('delete', 'Открыть →')}
        </div>
        {panel === 'delete' && renderRemoval()}
      </section>
    </>
  );
}
