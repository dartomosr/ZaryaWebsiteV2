// Модуль ConfirmDialog.jsx — операции раздела ui.
import { useLayoutEffect, useRef, useState } from 'react';
import { AuthError, ProfileAccessError } from '@zarya/auth';
import { BanDeadline } from './BanDeadline.jsx';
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
// ConfirmDialog — отображает подтверждение решения модератора.
// Вход: action — команда; stale — устаревшее состояние; access — разрешённые действия; cancel — отмена действия; done — уведомление об успехе.
// Результат: разметка React для ConfirmDialog.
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
    return () => {
      node?.close();
    };
  }, []);

  // submit — проверяет поля и отправляет форму.
  // Вход: event — событие интерфейса.
  // Результат: Promise — без возвращаемого значения.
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
        if (time > Date.now() + 3650 * 86400000) {
          setError(
            'Выберите срок до 3650 дней или установите бессрочный запрет.',
          );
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
      if (reason instanceof AuthError) {
        setError(reason.message);
      } else {
        setError(
          'Нет подтверждения операции. Проверьте список перед повтором.',
        );
      }
    } finally {
      busy.current = false;
      setPending(false);
    }
  }

  // renderConfirmation — формирует разметку подтверждение действия.
  // Вход: нет параметров.
  // Результат: результат операции renderConfirmation.
  function renderConfirmation() {
    if (stale) {
      return (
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
      );
    }

    // renderBanTarget — формирует разметку Ban Target.
    // Вход: нет параметров.
    // Результат: результат операции renderBanTarget.
    function renderBanTarget() {
      if (action.kind !== 'ban') {
        return null;
      }
      if (action.userId) {
        return (
          <p>
            <strong>{action.name}</strong> · {action.userId}
          </p>
        );
      }

      return (
        <label>
          ID пользователя
          <input
            name="userId"
            required
            maxLength={128}
          />
        </label>
      );
    }

    return (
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
              {renderBanTarget()}
              <label>
                Срок
                <select
                  value={permanent ? 'permanent' : 'temporary'}
                  onChange={(event) => {
                    setPermanent(event.target.value === 'permanent');
                  }}
                >
                  <option value="temporary">Временный</option>
                  <option value="permanent">Бессрочный</option>
                </select>
              </label>
              <BanDeadline hidden={permanent} />
              <small>
                Запрет заменит действующее ограничение. Пользователь сможет
                читать обсуждения и удалять свои сообщения. Писать, отвечать и
                редактировать будет нельзя.
              </small>
            </>
          )}
          {action.kind === 'remove' && (
            <p>
              Пользователь {action.item.userId} снова сможет писать комментарии,
              отвечать и редактировать свои сообщения.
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
              className={
                action.kind === 'ban' || action.kind === 'hide'
                  ? 'primary danger'
                  : 'primary'
              }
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
    );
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
      {renderConfirmation()}
    </dialog>
  );
}
