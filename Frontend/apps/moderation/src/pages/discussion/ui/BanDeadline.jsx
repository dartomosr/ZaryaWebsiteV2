// Модуль BanDeadline.jsx — операции раздела ui.
import { useRef, useState } from 'react';
import './deadline.css';

const steps = new Map([
  ['ArrowLeft', -1],
  ['ArrowRight', 1],
  ['ArrowUp', -7],
  ['ArrowDown', 7],
]);
const periods = new Map([
  [1, '1 час'],
  [24, '24 часа'],
  [168, '7 дней'],
]);
const fullDate = new Intl.DateTimeFormat('ru-RU', { dateStyle: 'long' });
const monthTitle = new Intl.DateTimeFormat('ru-RU', {
  month: 'long',
  year: 'numeric',
});
// pad — дополняет число ведущим нулём.
// Вход: n — N.
// Результат: результат операции pad.
/** @param {number} n */
function pad(n) {
  return String(n).padStart(2, '0');
}
// localDay — преобразует дату в местный календарный день.
// Вход: date — дата для преобразования.
// Результат: результат операции localDay.
/** @param {Date} date */
function localDay(date) {
  return [
    date.getFullYear(),
    pad(date.getMonth() + 1),
    pad(date.getDate()),
  ].join('-');
}

// BanDeadline — отображает календарь и время окончания запрета.
// Вход: hidden — признак скрытия.
// Результат: разметка React для BanDeadline.
/** @param {{hidden:boolean}} props */
export function BanDeadline({ hidden }) {
  const [today] = useState(() => new Date());
  const [day, setDay] = useState(today);
  const [time, setTime] = useState('');
  const [hours, setHours] = useState(0);
  const [open, setOpen] = useState(false);
  const trigger = useRef(/** @type {HTMLButtonElement|null} */ (null));
  const [month, setMonth] = useState(today);
  const year = month.getFullYear();
  const index = month.getMonth();
  const start = new Date(year, index, 1);
  const count = new Date(year, index + 1, 0).getDate();
  const tabDay = Math.max(
    start <= today ? today.getDate() : 1,
    Math.min(day.getDate(), count),
  );
  const value = localDay(day) + 'T' + time;
  const date = new Date(value);
  // Не отправляем время, которое браузер перенёс при переходе на летнее время.
  const valid =
    localDay(date) === localDay(day) &&
    pad(date.getHours()) + ':' + pad(date.getMinutes()) === time;

  // move — перемещает фокус по клавишам навигации.
  // Вход: event — событие интерфейса; current — Current.
  // Результат: без возвращаемого значения.
  /** @param {import('react').KeyboardEvent<HTMLButtonElement>} event @param {Date} current */
  function move(event, current) {
    const step = steps.get(event.key);
    if (!step) {
      return;
    }
    event.preventDefault();
    const next = new Date(year, index, current.getDate() + step);
    if (localDay(next) < localDay(today)) {
      return;
    }
    const grid = event.currentTarget.parentElement;
    setMonth(next);
    requestAnimationFrame(() => {
      grid?.querySelectorAll('button')[next.getDate() - 1]?.focus();
    });
  }
  // close — закрывает диалог и завершает выбор.
  // Вход: нет параметров.
  // Результат: без возвращаемого значения.
  function close() {
    setOpen(false);
    trigger.current?.focus();
  }
  // preset — применяет выбранную длительность запрета.
  // Вход: duration — Duration.
  // Результат: без возвращаемого значения.
  /** @param {number} duration */
  function preset(duration) {
    const end = new Date();
    end.setTime(Math.ceil(end.getTime() / 60000) * 60000 + duration * 3600000);
    setHours(duration);
    setDay(end);
    setTime(pad(end.getHours()) + ':' + pad(end.getMinutes()));
    setOpen(false);
  }
  return (
    <div
      hidden={hidden}
      className="deadline"
      onKeyDown={(event) => {
        if (open && event.key === 'Escape') {
          event.preventDefault();
          close();
        }
      }}
    >
      <input
        type="hidden"
        name="expires"
        value={valid ? value : ''}
      />
      <div
        className="deadline-options"
        role="group"
        aria-label="Продолжительность запрета"
      >
        {Array.from(periods, ([duration, label]) => {
          return (
            <button
              type="button"
              key={duration}
              aria-pressed={hours === duration}
              onClick={() => {
                preset(duration);
              }}
            >
              {label}
            </button>
          );
        })}
      </div>
      <div className="deadline-fields">
        <div>
          Дата окончания
          <button
            type="button"
            ref={trigger}
            aria-label={'Дата окончания, ' + fullDate.format(day)}
            aria-expanded={open}
            onClick={() => {
              setMonth(day);
              setOpen(!open);
            }}
          >
            {fullDate.format(day)}
            <span aria-hidden="true">⌄</span>
          </button>
        </div>
        <label>
          Местное время
          <input
            aria-label="Местное время"
            inputMode="numeric"
            placeholder="ЧЧ:ММ"
            maxLength={5}
            value={time}
            onChange={(event) => {
              const digits = event.target.value.replace(/\D/g, '').slice(0, 4);
              if (digits.length > 2) {
                setTime(digits.slice(0, 2) + ':' + digits.slice(2));
              } else {
                setTime(digits);
              }
              setHours(0);
            }}
          />
        </label>
      </div>
      {open && !hidden && (
        <div
          className="deadline-calendar"
          role="group"
          aria-label="Календарь"
        >
          <div className="deadline-month">
            <button
              type="button"
              aria-label="Предыдущий месяц"
              disabled={start <= today}
              onClick={() => {
                setMonth(new Date(year, index - 1, 1));
              }}
            >
              ‹
            </button>
            <strong aria-live="polite">{monthTitle.format(month)}</strong>
            <button
              type="button"
              aria-label="Следующий месяц"
              onClick={() => {
                setMonth(new Date(year, index + 1, 1));
              }}
            >
              ›
            </button>
          </div>
          <div className="deadline-days">
            {['Пн', 'Вт', 'Ср', 'Чт', 'Пт', 'Сб', 'Вс'].map((label) => (
              <span key={label}>{label}</span>
            ))}
            {Array.from({ length: count }, (_, i) => {
              const current = new Date(year, index, i + 1);
              const key = localDay(current);
              let placement;
              if (i === 0) {
                const mondayBasedDay = (start.getDay() + 6) % 7;
                placement = { gridColumnStart: mondayBasedDay + 1 };
              }

              return (
                <button
                  type="button"
                  key={key}
                  style={placement}
                  aria-label={fullDate.format(current)}
                  tabIndex={i + 1 === tabDay ? 0 : -1}
                  onKeyDown={(event) => {
                    move(event, current);
                  }}
                  aria-current={key === localDay(today) ? 'date' : undefined}
                  aria-pressed={key === localDay(day)}
                  disabled={key < localDay(today)}
                  onClick={() => {
                    setDay(current);
                    setHours(0);
                    close();
                  }}
                >
                  {i + 1}
                </button>
              );
            })}
          </div>
        </div>
      )}
    </div>
  );
}
