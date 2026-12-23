// Модуль ThreadContext.jsx — операции раздела ui.
import { useEffect, useState } from 'react';
import { contextPage } from '../api/moderation.js';
import { statuses } from './format.js';

// ThreadContext — отображает контекст сообщения.
// Вход: row; context.
// Результат: разметка React для ThreadContext.
/** @typedef {import('../api/moderation.js').Comment} Comment */
/** @param {{row:Comment,context:import('../api/moderation.js').Entry[]}} props */
export function ThreadContext({ row, context }) {
  const [page, setPage] = useState(1);
  const [reply, setReply] = useState(
    /** @type {{source:Comment,page:number,comments:Comment[],next:number|null,error?:boolean}|null} */ (
      null
    ),
  );
  const related = context.filter(({ comment }) => {
    if (comment.id === row.id) {
      return false;
    }
    return (
      comment.id === row.rootId ||
      comment.id === row.replyToCommentId ||
      comment.rootId === row.id
    );
  });
  let more;
  if (row.rootId) {
    more = !related.some(({ comment }) => comment.id === row.rootId);
  } else {
    more = row.repliesCount > related.length;
  }
  useEffect(() => {
    if (!more) {
      return;
    }
    const controller = new AbortController();
    const { signal } = controller;
    contextPage(row, page, signal)
      .then((data) => {
        if (!signal.aborted) {
          setReply({ ...data, page, source: row });
        }
      })
      .catch(() => {
        if (!signal.aborted) {
          setReply({
            page,
            source: row,
            comments: [],
            next: null,
            error: true,
          });
        }
      });
    return () => {
      controller.abort();
    };
  }, [row, more, page]);
  const result = reply?.source === row && reply.page === page ? reply : null;
  const extra =
    result?.comments.filter(
      (item) => !related.some(({ comment }) => comment.id === item.id),
    ) ?? [];
  if (!more && !related.length) {
    return null;
  }
  return (
    <>
      <div
        className="mod-context"
        aria-label="Контекст обсуждения"
      >
        {related.map(({ comment, moderationStatus }) => {
          return (
            <div key={comment.id}>
              <b>{comment.author.displayName}</b> ·{' '}
              {comment.id === row.replyToCommentId
                ? 'Исходное сообщение'
                : 'В ветке'}
              {moderationStatus !== 'visible' &&
                ' · ' + statuses[moderationStatus]}
              <p>{comment.text ?? 'Текст недоступен'}</p>
            </div>
          );
        })}
        {extra.map((item) => {
          return (
            <div key={item.id}>
              <b>{item.author.displayName}</b> ·{' '}
              {row.rootId ? 'Начало ветки' : 'Ответ'}
              <p>{item.text}</p>
            </div>
          );
        })}
        {more && !result && <small>Загружаем контекст…</small>}
        {more && result && !result.error && !extra.length && (
          <small>Других доступных сообщений на этой странице нет.</small>
        )}
        {result?.error && <small>Не удалось загрузить ветку.</small>}
      </div>
      {more && (
        <div className="mod-context-pages">
          {page > 1 && (
            <button
              className="plain"
              onClick={() => {
                setPage(page - 1);
              }}
            >
              Назад по ветке
            </button>
          )}
          {result?.next && (
            <button
              className="plain"
              onClick={() => {
                setPage(result.next ?? page);
              }}
            >
              Далее по ветке
            </button>
          )}
        </div>
      )}
    </>
  );
}
