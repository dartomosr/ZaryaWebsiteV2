// Модуль UsersPage.jsx — операции раздела ui.
import { useState } from 'react';
import { StaffIdentity, StaffIcon } from '@zarya/ui';
import { roleNames } from '@zarya/auth';
import { listUsers } from '../api/directory.js';
import { useDirectory } from '../../../shared/useDirectory.js';
import { UserCard } from './UserCard.jsx';
import './users.css';

// UsersPage — отображает каталог пользователей.
// Вход: access — доступные действия.
// Результат: разметка React для UsersPage.
/** @param {import('@zarya/ui').StaffContext} access */
export function UsersPage(access) {
  const [page, setPage] = useState(1);
  const [search, setSearch] = useState('');
  const [group, setGroup] = useState('Все');
  const [selected, select] = useState('');
  const [notice, setNotice] = useState('');
  const { data, error, retry, update } = useDirectory(
    listUsers,
    page,
    access.deny,
  );
  const items = data?.items ?? [];
  const query = search.trim().toLowerCase().replace(/^@/, '');
  const filtered = items.filter((item) => {
    if (group === 'Обычные' && item.role !== 'user') {
      return false;
    }
    if (group === 'Сотрудники' && item.role === 'user') {
      return false;
    }
    return (
      item.displayName.toLowerCase().includes(query) ||
      item.username.toLowerCase().includes(query)
    );
  });
  const id =
    filtered.find((item) => item.id === selected)?.id ?? filtered[0]?.id;
  // navigate — переходит к выбранному элементу.
  // Вход: value — проверяемое значение.
  // Результат: без возвращаемого значения.
  /** @param {number} value */
  function navigate(value) {
    setPage(value);
    setSearch('');
    setGroup('Все');
    select('');
    setNotice('');
  }

  // renderDirectory — формирует разметку каталог.
  // Вход: нет параметров.
  // Результат: результат операции renderDirectory.
  function renderDirectory() {
    if (!data || !id) {
      return <p>Пользователи не найдены.</p>;
    }

    return (
      <div className="split">
        <div className="list">
          {filtered.map((item) => {
            return (
              <button
                className="summary"
                key={item.id}
                aria-pressed={id === item.id}
                onClick={() => {
                  select(item.id);
                  setNotice('');
                }}
              >
                <StaffIdentity user={item} />
                <span className="mute">{roleNames[item.role]}</span>
                <StaffIcon name="next" />
              </button>
            );
          })}
        </div>
        <UserCard
          key={id}
          id={id}
          access={access}
          notify={setNotice}
          onRole={(changed) => {
            update({
              ...data,
              items: items.map((item) => {
                if (item.id === changed.id) {
                  return changed;
                }

                return item;
              }),
            });
            setNotice(
              'Роль @' +
                changed.username +
                ' изменена. Новая роль: ' +
                roleNames[changed.role] +
                '.',
            );
          }}
        />
      </div>
    );
  }

  return (
    <>
      <div className="title">
        <h1>
          Пользователи
          {data && (
            <span
              className="count"
              aria-label="На странице"
            >
              {items.length}
            </span>
          )}
        </h1>
        <small>Управление доступом</small>
      </div>
      {error && (
        <div role="alert">
          {error}{' '}
          <button
            className="plain"
            onClick={retry}
          >
            Повторить
          </button>
        </div>
      )}
      {!data && !error && <p role="status">Загружаем пользователей…</p>}
      {data && (
        <>
          <div className="filters">
            <label className="search">
              <StaffIcon name="search" />
              <input
                type="search"
                aria-label="Имя или логин на странице"
                placeholder="Имя или логин на странице"
                value={search}
                onChange={(event) => {
                  setSearch(event.target.value);
                  setNotice('');
                }}
              />
            </label>
            <div
              className="sort"
              role="group"
              aria-label="Роли на странице"
            >
              {['Все', 'Обычные', 'Сотрудники'].map((type) => {
                return (
                  <button
                    key={type}
                    onClick={() => {
                      setGroup(type);
                      setNotice('');
                    }}
                    aria-pressed={type === group}
                  >
                    {type}
                  </button>
                );
              })}
            </div>
          </div>
          {notice && (
            <p
              className="feedback"
              role="status"
            >
              {notice}
            </p>
          )}
          {renderDirectory()}
          <div className="footer">
            <span>
              Показано {filtered.length} из {items.length} на странице
            </span>
            <div className="page">
              {page > 1 && (
                <button
                  className="plain"
                  onClick={() => {
                    navigate(page - 1);
                  }}
                >
                  Назад
                </button>
              )}
              Страница <b>{page}</b>
              {data.nextPage && (
                <button
                  className="plain"
                  onClick={() => {
                    navigate(data.nextPage ?? page);
                  }}
                >
                  Далее
                </button>
              )}
            </div>
          </div>
        </>
      )}
    </>
  );
}
