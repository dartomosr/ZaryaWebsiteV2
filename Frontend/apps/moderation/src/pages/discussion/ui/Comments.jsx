// Модуль Comments.jsx — операции раздела ui.
import { AuthError } from '@zarya/auth';
import { ThreadContext } from './ThreadContext.jsx';
import { useState, useEffect } from 'react';
import { StaffIcon } from '@zarya/ui';
import { date, statuses } from './format.js';
import { materialPath, publicationTitle } from '../api/moderation.js';

// Comments — отображает список комментариев.
// Вход: items — коллекция для отображения; context; open.
// Результат: разметка React для Comments.
/** @typedef {import('../api/moderation.js').Entry} Entry */
/** @param {{items:Entry[],context:Entry[],open:import('./format.js').Open}} props */
export function Comments({ items, context, open }) {
  const [selected, select] = useState('');
  const item = items.find((row) => row.comment.id === selected) ?? items[0];
  const { comment, moderationStatus, hiddenAt, hiddenReason } = item;
  const author = comment.author;
  const path = materialPath(comment);

  // renderModerationAction — формирует разметку Moderation команду.
  // Вход: нет параметров.
  // Результат: результат операции renderModerationAction.
  function renderModerationAction() {
    if (moderationStatus === 'visible') {
      return (
        <button
          className="outline"
          onClick={() => {
            open({ kind: 'hide', item });
          }}
        >
          Скрыть комментарий
        </button>
      );
    }

    return (
      <button
        className="primary"
        onClick={() => {
          open({ kind: 'restore', item });
        }}
      >
        Восстановить
      </button>
    );
  }

  return (
    <div className="split">
      <div className="mod-list">
        {items.map(({ comment: row, moderationStatus: status }) => {
          return (
            <button
              key={row.id}
              aria-pressed={comment.id === row.id}
              onClick={() => {
                select(row.id);
              }}
            >
              <span className="mod-summary">
                <span>
                  <strong>{row.author.displayName}</strong>
                  <small>{date(row.createdAt)}</small>
                </span>
                <span className="mod-preview">
                  {status !== 'visible' && <b>{statuses[status]} · </b>}
                  {row.text ?? 'Текст недоступен'}
                </span>
              </span>
              <StaffIcon name="next" />
            </button>
          );
        })}
      </div>
      <section
        className="detail mod-card"
        aria-label="Выбранный комментарий"
      >
        <h2 className="kicker">
          {comment.rootId ? 'Ответ' : 'Комментарий'}
          <StaffIcon name="comments" />
        </h2>
        <div className="person">
          <span
            className="avatar"
            aria-hidden="true"
          >
            {author.displayName[0]}
          </span>
          <span>
            <b>{author.displayName}</b>
            <small>
              {date(comment.createdAt, true)}
              {comment.editedAt && ' · изменено'}
            </small>
          </span>
        </div>
        <p className="mod-text">{comment.text ?? 'Текст недоступен'}</p>
        <div className="mod-meta">
          <Publication
            key={path}
            path={path}
            comment={comment}
          />{' '}
          · {statuses[moderationStatus]}
        </div>
        {hiddenAt && (
          <p className="mod-reason">
            Скрыт {date(hiddenAt, true)}.{' '}
            {hiddenReason || 'Причина не указана.'}
          </p>
        )}
        <ThreadContext
          key={comment.id}
          row={comment}
          context={context}
        />
        {moderationStatus !== 'author_removed' && (
          <div className="actions">
            {renderModerationAction()}
            {author.id && !author.deleted && (
              <button
                className="plain danger"
                onClick={() => {
                  if (author.id) {
                    open({
                      kind: 'ban',
                      userId: author.id,
                      name: author.displayName,
                    });
                  }
                }}
              >
                Запретить комментировать
              </button>
            )}
          </div>
        )}
      </section>
    </div>
  );
}

// Publication — отображает материал обсуждения.
// Вход: path — путь запроса; comment.
// Результат: разметка React для Publication.
/** @param {{path:string,comment:Entry["comment"]}} props */
function Publication({ path, comment }) {
  const [title, setTitle] = useState(/** @type {string|null} */ (''));
  useEffect(() => {
    const controller = new AbortController();
    publicationTitle(path, controller.signal)
      .then((value) => {
        if (!controller.signal.aborted) {
          setTitle(value);
        }
      })
      .catch((error) => {
        if (
          !controller.signal.aborted &&
          error instanceof AuthError &&
          error.status === 404
        ) {
          setTitle(null);
        }
      });
    return () => {
      controller.abort();
    };
  }, [path, comment]);
  if (title === null) {
    return <span>Материал недоступен на сайте</span>;
  }
  const site =
    import.meta.env.VITE_WEB_URL ||
    (import.meta.env.DEV ? 'http://127.0.0.1:5173/' : '/');
  return (
    <span>
      {comment.materialType === 'news' ? 'Новость' : 'Обновление'} ·{' '}
      <a
        href={site.replace(/\/?$/, '/') + path}
        target="_blank"
        rel="noopener noreferrer"
      >
        {title || 'Открыть на сайте'} <StaffIcon name="back" />
      </a>
    </span>
  );
}
