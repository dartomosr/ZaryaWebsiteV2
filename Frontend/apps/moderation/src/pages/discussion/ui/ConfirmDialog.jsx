import { useLayoutEffect, useRef, useState } from 'react';
import { AuthError, ProfileAccessError } from '@zarya/auth';
import { apply } from '../api/moderation.js';

const labels = {
  hide: ['Скрыть комментарий', 'Скрыть', 'Комментарий скрыт.'],
  restore: [
    'Восстановить комментарий',
    'Восстановить',
    'Комментарий восстановлен.',
  ],
  ban: ['Запрет на комментирование', 'Выдать запрет', 'Запрет установлен.'],
  remove: ['Снять запрет', 'Снять запрет', 'Запрет снят.'],
};
/** @typedef {import('../api/moderation.js').Action} Action */
/** @param {{action:Action,stale:boolean,access:import('@zarya/ui').StaffContext,cancel:()=>void,done:(message:string)=>void}} props */
export function ConfirmDialog({ action, stale, access, cancel, done }) {
  const modal = useRef(/** @type {HTMLDialogElement|null} */ (null));
  const busy = useRef(false);
  const [pending, setPending] = useState(false);
  const [error, setError] = useState('');
  const [permanent, setPermanent] = useState(false);
  const [heading, button, success] = labels[action.kind];
  useLayoutEffect(() => {
    const node = modal.current;
    node?.showModal();
    return () => node?.close();
  }, []);

  /** @param {import('react').SubmitEvent<HTMLFormElement>} event */
  async function submit(event) {
    event.preventDefault();
    if (busy.current || stale) {
      return;
    }
    const fields = new FormData(event.currentTarget);
    const reason = String(fields.get('reason') ?? '').trim() || null;
    let expiresAt = null;
    let command = action;
    if (action.kind === 'ban') {
      const userId = action.userId || String(fields.get('userId') ?? '').trim();
      if (!userId || userId === '.' || userId === '..') {
        setError('Введите ID пользователя.');
        return;
      }
      command = { ...action, userId };
      if (!permanent) {
        const time = Date.parse(String(fields.get('expires')));
        if (!(time > Date.now())) {
          setError('Укажите дату и время в будущем.');
          return;
        }
        expiresAt = new Date(time).toISOString();
      }
    }
    busy.current = true;
    setPending(true);
    setError('');
    try {
      await apply(command, reason, expiresAt);
      done(success);
    } catch (reason) {
      if (
        reason instanceof ProfileAccessError ||
        (reason instanceof AuthError && [401, 403].includes(reason.status))
      ) {
        access.deny();
        return;
      }
      if (reason instanceof AuthError && [409, 404].includes(reason.status)) {
        done('Действие не выполнено. Данные изменились или больше недоступны.');
        return;
      }
      setError(
        reason instanceof AuthError
          ? reason.message
          : 'Нет подтверждения операции. Проверьте список перед повтором.',
      );
    } finally {
      busy.current = false;
      setPending(false);
    }
  }
  return (
    <dialog
      className="mod-dialog"
      aria-labelledby="confirm-title"
      ref={modal}
      onCancel={(event) => {
        event.preventDefault();
        if (!busy.current) {
          cancel();
        }
      }}
    >
      {stale ? (
        <>
          <p role="alert">
            Запись изменилась или недоступна. Проверьте список.
          </p>
          <button
            className="plain"
            onClick={cancel}
          >
            Закрыть
          </button>
        </>
      ) : (
        <form onSubmit={submit}>
          <h2 id="confirm-title">{heading}</h2>
          <fieldset disabled={pending}>
            {(action.kind === 'hide' || action.kind === 'restore') && (
              <>
                <strong>{action.item.comment.author.displayName}</strong>
                <p className="mod-quote">{action.item.comment.text}</p>
                <p>
                  {action.kind === 'hide'
                    ? 'Текст исчезнет с сайта. Ответы в ветке сохранятся.'
                    : 'Текст снова станет доступен читателям.'}
                </p>
              </>
            )}
            {action.kind === 'ban' && (
              <>
                {action.userId ? (
                  <p>
                    <strong>{action.name}</strong> · {action.userId}
                  </p>
                ) : (
                  <label>
                    ID пользователя
                    <input
                      name="userId"
                      required
                      maxLength={128}
                    />
                  </label>
                )}
                <label>
                  Срок
                  <select
                    value={permanent ? 'permanent' : 'temporary'}
                    onChange={(event) =>
                      setPermanent(event.target.value === 'permanent')
                    }
                  >
                    <option value="temporary">Временный</option>
                    <option value="permanent">Бессрочный</option>
                  </select>
                </label>
                {!permanent && (
                  <label>
                    До какого времени (местное время)
                    <input
                      required
                      type="datetime-local"
                      name="expires"
                    />
                  </label>
                )}
                <small>
                  Запрет заменит действующее ограничение. Пользователь сможет
                  читать обсуждения и удалять свои сообщения. Писать, отвечать и
                  редактировать будет нельзя.
                </small>
              </>
            )}
            {action.kind === 'remove' && (
              <p>
                Пользователь {action.item.userId} снова сможет писать
                комментарии, отвечать и редактировать свои сообщения.
              </p>
            )}
            {(action.kind === 'hide' || action.kind === 'ban') && (
              <label>
                Причина (необязательно)
                <textarea
                  rows={3}
                  name="reason"
                  maxLength={1000}
                />
              </label>
            )}
            {error && <p role="alert">{error}</p>}
            <div className="actions">
              <button
                type="submit"
                className="primary"
              >
                {pending ? 'Подождите…' : button}
              </button>
              <button
                type="button"
                className="plain"
                onClick={cancel}
              >
                Отмена
              </button>
            </div>
          </fieldset>
        </form>
      )}
    </dialog>
  );
}
