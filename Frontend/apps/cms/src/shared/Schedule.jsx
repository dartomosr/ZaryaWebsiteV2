// Модуль Schedule.jsx — операции раздела shared.
import { useRef, useState } from 'react';
import { createPortal } from 'react-dom';
import './publication.css';

const zone = Intl.DateTimeFormat().resolvedOptions().timeZone;
const format = new Intl.DateTimeFormat('ru-RU', {
  dateStyle: 'medium',
  timeStyle: 'short',
});

// ScheduledTime — отображает местную дату и часовой пояс выпуска.
// Вход: time — срок публикации.
// Результат: разметка React для ScheduledTime.
/** @param {{time:string}} props */
export function ScheduledTime({ time }) {
  return (
    <time dateTime={time}>
      {format.format(new Date(time))} · {zone}
    </time>
  );
}

// localValue — формирует местное время для поля datetime-local.
// Вход: date — дата для преобразования.
// Результат: результат операции localValue.
/** @param {Date} date */
function localValue(date) {
  return new Date(date.getTime() - date.getTimezoneOffset() * 60000)
    .toISOString()
    .slice(0, 16);
}

// Schedule — отображает диалог назначения, переноса и отмены публикации.
// Вход: time — срок публикации; title — заголовок; busy — операция ещё выполняется; ready — данные готовы; schedule — сохраняет выбранный срок; preview — открывает предпросмотр.
// Результат: разметка React для Schedule.
/** @param {{time?:string|null,title:string,busy:boolean,ready:boolean,schedule:(time:string|null)=>Promise<void>,preview:()=>void}} props */
export function Schedule({ time, title, busy, ready, schedule, preview }) {
  const dialog = useRef(/** @type {HTMLDialogElement|null} */ (null));
  const [cancel, setCancel] = useState(false);
  const [value, setValue] = useState('');
  const [error, setError] = useState('');
  const label = time ? 'Перенести' : 'Запланировать';
  const action = cancel ? 'Отменить расписание' : label;
  // open — открывает диалог для текущего объекта.
  // Вход: removing — Removing.
  // Результат: без возвращаемого значения.
  function open(removing = false) {
    setError('');
    setCancel(removing);
    setValue(time ? localValue(new Date(time)) : '');
    dialog.current?.showModal();
  }
  // confirm — проверяет ввод и подтверждает выбранное действие.
  // Вход: нет параметров.
  // Результат: без возвращаемого значения.
  function confirm() {
    let next = null;
    if (!cancel) {
      const date = new Date(value);
      if (
        !Number.isFinite(date.getTime()) ||
        date.getTime() <= Date.now() ||
        localValue(date) !== value
      ) {
        setError('Выберите существующие дату и время в будущем.');
        return;
      }
      if (date.getTime() > Date.now() + 3650 * 86400000) {
        setError(
          'Дата публикации слишком далеко. Выберите срок не более 3650 дней от сегодняшней даты.',
        );
        return;
      }
      if (time && date.getTime() === Date.parse(time)) {
        setError('Укажите новое время публикации.');
        return;
      }
      next = date.toISOString();
    }
    dialog.current?.close();
    void schedule(next);
  }
  return (
    <>
      {time && (
        <div className="schedule-summary">
          <strong>{title}</strong>
          <ScheduledTime time={time} />
          <button
            className="plain"
            type="button"
            onClick={preview}
          >
            Предпросмотр
          </button>
        </div>
      )}
      <button
        type="button"
        className="plain"
        disabled={busy || (!time && !ready)}
        onClick={() => open()}
      >
        {label}
      </button>
      {time && (
        <button
          type="button"
          className="plain"
          disabled={busy}
          onClick={() => open(true)}
        >
          Отменить расписание
        </button>
      )}
      {createPortal(
        <dialog
          className="md-dialog news-confirm schedule-dialog"
          ref={dialog}
          aria-labelledby="schedule-question"
        >
          <h2 id="schedule-question">{action}?</h2>
          <strong>{title}</strong>
          {time && (
            <p>
              Текущий срок · <ScheduledTime time={time} />
            </p>
          )}
          {cancel ? (
            <p>
              Материал останется в черновиках. Автоматической публикации не
              будет.
            </p>
          ) : (
            <>
              <p>
                {time
                  ? 'Сначала отменим прежнее расписание. Если новый срок не удастся установить, проверьте состояние черновика.'
                  : 'CMS сохранит правки. Материал появится на сайте в выбранное время. До этого для редактирования потребуется отменить расписание.'}
              </p>
              <label>
                Дата и время публикации · {zone}
                <input
                  type="datetime-local"
                  value={value}
                  onChange={(event) => {
                    setValue(event.target.value);
                    setError('');
                  }}
                />
              </label>
              {error && <p role="alert">{error}</p>}
            </>
          )}
          <div>
            <button
              type="button"
              onClick={() => dialog.current?.close()}
            >
              Назад
            </button>
            <button
              type="button"
              className="primary"
              disabled={busy}
              onClick={confirm}
            >
              {action}
            </button>
          </div>
        </dialog>,
        document.body,
      )}
    </>
  );
}
