import { useState } from 'react';
import { useDiscussionChange } from '../model/useDiscussion.js';

/** @typedef {import('../model/discussion.js').Message} Message */
/** @typedef {import('../model/useDiscussion.js').Access} Access */

/**
 * @param {{
 *   access: Access,
 *   item?: Message,
 *   edit?: boolean,
 *   close?: () => void
 * }} props
 */
export function CommentEditor({ access, item, edit, close }) {
  const [text, setText] = useState((edit && item?.text) || '');
  const change = useDiscussionChange(access.path);
  let label = 'Ваш комментарий';
  if (item) {
    label = edit
      ? 'Изменить комментарий'
      : 'Ответ для ' + item.author.displayName;
  }
  if (!access.canWrite && !item && !text) {
    return null;
  }
  return (
    <form
      onSubmit={(event) => {
        event.preventDefault();
        if (!access.canWrite || !text.trim() || change.isPending) {
          return;
        }
        const body = { text: text.trim() };
        const success = () => {
          setText('');
          close?.();
        };
        if (edit && item) {
          change.mutate(
            {
              method: 'PATCH',
              path: 'comments/' + encodeURIComponent(item.id),
              body,
            },
            { onSuccess: success },
          );
          return;
        }
        change.mutate(
          {
            method: 'POST',
            path: access.path + '/comments',
            body: {
              ...body,
              rootId: item?.rootId ?? item?.id ?? null,
              replyToCommentId: item?.id ?? null,
            },
          },
          { onSuccess: success },
        );
      }}
    >
      <label>
        <span className={item ? undefined : 'discussion__sr'}>{label}</span>
        <textarea
          rows={2}
          placeholder="Напишите комментарий…"
          maxLength={1000}
          value={text}
          disabled={!access.canWrite || change.isPending}
          onChange={(event) => {
            setText(event.target.value);
          }}
        />
      </label>
      <div className="discussion__actions">
        <button
          className="button"
          type="submit"
          disabled={!access.canWrite || !text.trim() || change.isPending}
        >
          {edit ? 'Сохранить' : 'Отправить'}
        </button>
        {close && (
          <button
            type="button"
            disabled={change.isPending}
            onClick={close}
          >
            Отмена
          </button>
        )}
        <small>{text.length} / 1000</small>
      </div>
      {change.error && <p role="alert">{change.error.message}</p>}
    </form>
  );
}
