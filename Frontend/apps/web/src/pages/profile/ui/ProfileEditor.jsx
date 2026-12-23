// Модуль ProfileEditor.jsx — операции раздела ui.
import { useEffect, useState } from 'react';
import {
  AccountForm,
  accountApi,
  field,
} from '../../../entities/session/index.js';
import { Avatar } from '../../../shared/ui/avatar/Avatar.jsx';

// ProfileEditor — отображает изменение имени и аватара.
// Вход: account — данные профиля; done — уведомление об успехе; cancel — отмена действия.
// Результат: разметка React для ProfileEditor.
/** @param {{account:import('../../../entities/session/index.js').UserProfile,done:(message:string)=>void,cancel:()=>void}} props */
export function ProfileEditor({ account, done, cancel }) {
  const [file, setFile] = useState(/** @type {File|null} */ (null));
  const [remove, setRemove] = useState(false);
  const [error, setError] = useState('');
  const [url, setUrl] = useState('');
  useEffect(() => {
    return () => {
      if (url) {
        URL.revokeObjectURL(url);
      }
    };
  }, [url]);
  let resetLabel = remove ? 'Вернуть аватар' : 'Удалить аватар';
  if (file || error) {
    resetLabel = 'Сбросить выбор';
  }
  // selectFile — проверяет выбранный файл перед предпросмотром.
  // Вход: input — входные данные.
  // Результат: без возвращаемого значения.
  /** @param {HTMLInputElement} input */
  function selectFile(input) {
    const next = input.files?.[0];
    if (!next) {
      return;
    }
    input.value = '';
    if (
      !['image/jpeg', 'image/webp', 'image/png'].includes(next.type) ||
      next.size > 2 * 1024 * 1024 ||
      !next.size
    ) {
      setError('Выберите непустое изображение JPEG, PNG или WebP до 2 МиБ.');
      return;
    }
    setError('');
    setUrl(URL.createObjectURL(next));
    setFile(next);
    setRemove(false);
  }
  return (
    <AccountForm
      submit="Сохранить"
      cancel={cancel}
      onSave={async (data) => {
        if (error) {
          throw new Error('Исправьте выбор аватара.');
        }
        const name = field(data, 'displayName').trim();
        if (name.length < 3 || name.length > 30) {
          throw new Error('Введите имя от 3 до 30 символов.');
        }
        if (name !== account.displayName) {
          await accountApi.rename(account.id, name);
        }
        if (file || remove) {
          try {
            await accountApi.avatar(account.id, file);
          } catch (reason) {
            if (name !== account.displayName) {
              throw new Error(
                'Имя сохранено. Не удалось обновить аватар. Повторите попытку.',
                { cause: reason },
              );
            }
            throw reason;
          }
        }
        done('Профиль сохранён.');
      }}
    >
      <div className="profile-picture">
        <Avatar
          name={account.displayName}
          url={remove ? null : (file && url) || account.avatarUrl}
          className="profile-page__avatar"
        />
        <div>
          <label className="account-link upload">
            Загрузить аватар
            <input
              type="file"
              accept="image/png,image/jpeg,image/webp"
              onChange={(event) => {
                selectFile(event.currentTarget);
              }}
            />
          </label>
          <small>JPEG, PNG или WebP до 2 МиБ</small>
          {error && <p role="alert">{error}</p>}
          {(account.avatarUrl || file || error) && (
            <button
              className="account-link"
              type="button"
              onClick={() => {
                setUrl('');
                setFile(null);
                setError('');
                setRemove(!file && !error && !remove);
              }}
            >
              {resetLabel}
            </button>
          )}
        </div>
      </div>
      <label>
        Отображаемое имя
        <input
          name="displayName"
          defaultValue={account.displayName}
          required
          minLength={3}
          maxLength={30}
          autoComplete="nickname"
        />
      </label>
      <small>Логин @{account.username} останется прежним.</small>
    </AccountForm>
  );
}
