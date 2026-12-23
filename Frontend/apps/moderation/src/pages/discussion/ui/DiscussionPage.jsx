// Модуль DiscussionPage.jsx — операции раздела ui.
import { useState } from 'react';
import { StaffIcon } from '@zarya/ui';
import { useModeration } from '../model/useModeration.js';
import { Comments } from './Comments.jsx';
import { Bans } from './Bans.jsx';
import { ConfirmDialog } from './ConfirmDialog.jsx';
import './discussion.css';

const filters = { all: 'Все', visible: 'Видимые', hidden: 'Скрытые' };
// DiscussionPage — отображает панель управления обсуждениями.
// Вход: props — параметры компонента.
// Результат: разметка React для DiscussionPage.
/** @param {import('../model/useModeration.js').Params} props */
export function DiscussionPage(props) {
  const { page, filter, data, loading, error, navigate, reload } =
    useModeration(props);
  const [search, setSearch] = useState('');
  const [message, setMessage] = useState('');
  const [action, open] = useState(
    /** @type {import('../api/moderation.js').Action|null} */ (null),
  );
  const stale = action && !isCurrent(action, data);
  const isComments = props.section === 'comments';
  const query = search.trim().toLowerCase();
  const comments =
    data?.comments.filter(({ comment }) => {
      return [comment.author.displayName, comment.text].some((s) =>
        s?.toLowerCase().includes(query),
      );
    }) ?? [];
  const bans =
    data?.bans.filter((ban) => {
      return [ban.userId, ban.reason].some((s) =>
        s?.toLowerCase().includes(query),
      );
    }) ?? [];
  const count = isComments ? data?.comments.length : data?.bans.length;
  const placeholder = isComments
    ? 'Текст или автор на странице'
    : 'ID или причина на странице';

  // changePage — изменяет страницу.
  // Вход: number — Number; value — проверяемое значение.
  // Результат: без возвращаемого значения.
  /** @param {number} number @param {string} [value] */
  function changePage(number, value) {
    setMessage('');
    setSearch('');
    navigate(number, value);
  }
  let empty = isComments
    ? 'Нет комментариев с таким статусом.'
    : 'Действующих запретов нет.';
  if (query) {
    empty = 'На странице совпадений нет.';
  }

  // renderSectionControls — формирует разметку Section Controls.
  // Вход: нет параметров.
  // Результат: результат операции renderSectionControls.
  function renderSectionControls() {
    if (isComments) {
      return (
        <div
          role="group"
          aria-label="Статус комментария"
        >
          {Object.entries(filters).map(([key, title]) => {
            return (
              <button
                key={key}
                aria-pressed={key === filter}
                onClick={() => {
                  changePage(1, key);
                }}
              >
                {title}
              </button>
            );
          })}
        </div>
      );
    }

    return (
      <button
        className="primary"
        onClick={() => {
          open({ kind: 'ban', userId: '' });
        }}
      >
        Выдать запрет
      </button>
    );
  }

  return (
    <>
      <div className="title">
        <h1>
          {isComments ? 'Комментарии' : 'Запреты'}
          {count !== undefined && <span className="mod-count">{count}</span>}
        </h1>
        <small>
          {isComments
            ? 'Обсуждения публикаций'
            : 'Ограничения на комментирование'}
        </small>
      </div>
      <div className="mod-filters">
        <label>
          <StaffIcon name="search" />
          <input
            type="search"
            aria-label={placeholder}
            placeholder={placeholder}
            value={search}
            onChange={(event) => {
              setSearch(event.target.value);
            }}
          />
        </label>
        {renderSectionControls()}
      </div>
      {message && (
        <p
          className="mod-feedback"
          role="status"
        >
          {message}
        </p>
      )}
      {loading && !data && <p role="status">Загружаем список…</p>}
      {error && (
        <p role="alert">
          {error}{' '}
          <button
            className="plain"
            onClick={reload}
          >
            Повторить
          </button>
        </p>
      )}
      {data && (
        <>
          {comments.length > 0 && (
            <Comments
              items={comments}
              context={data.comments}
              open={open}
            />
          )}
          {bans.length > 0 && (
            <Bans
              items={bans}
              open={open}
            />
          )}
          {!comments.length && !bans.length && <p>{empty}</p>}
          <div className="mod-footer">
            <span>
              Показано {comments.length + bans.length} из {count} на странице
            </span>
            <button
              onClick={reload}
              disabled={loading}
            >
              {loading ? 'Обновляем…' : 'Обновить'}
            </button>
            <div>
              {page > 1 && (
                <button
                  onClick={() => {
                    changePage(page - 1);
                  }}
                >
                  Назад
                </button>
              )}
              Страница <b>{page}</b>
              {data.nextPage && (
                <button
                  onClick={() => {
                    changePage(data.nextPage ?? page);
                  }}
                >
                  Далее
                </button>
              )}
            </div>
          </div>
        </>
      )}
      {action && (
        <ConfirmDialog
          action={action}
          stale={Boolean(stale)}
          access={props.access}
          cancel={() => {
            open(null);
          }}
          done={(text) => {
            open(null);
            setMessage(text);
            reload();
          }}
        />
      )}
    </>
  );
}

// isCurrent — проверяет условие Current.
// Вход: action — выбранное действие; data — данные для обработки.
// Результат: результат операции isCurrent.
/** @param {import('../api/moderation.js').Action} action @param {import('../api/moderation.js').Page|undefined} data */
function isCurrent(action, data) {
  if (!data) {
    return false;
  }
  if (action.kind === 'ban') {
    return (
      !action.name ||
      data.comments.some(({ comment }) => comment.author.id === action.userId)
    );
  }
  if (action.kind === 'remove') {
    return data.bans.some((item) => {
      return (
        item.userId === action.item.userId &&
        item.restrictedAt === action.item.restrictedAt
      );
    });
  }
  return data.comments.some((item) => {
    return (
      item.comment.id === action.item.comment.id &&
      item.comment.text === action.item.comment.text &&
      item.moderationStatus === action.item.moderationStatus
    );
  });
}
