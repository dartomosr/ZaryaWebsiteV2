// Модуль UpdateControls.jsx — операции раздела controls.
import { UpdateTopicSelect } from './UpdateTopicSelect.jsx';
const scales = [
  ['all', 'Все'],
  ['release', 'Релизы'],
];

const views = [
  {
    detailed: false,
    label: 'Компактно',
    icon: 'M3 3h18v3H3z M3 10.5h18v3H3z M3 18h18v3H3z',
  },
  {
    detailed: true,
    label: 'Подробно',
    icon: 'M3 3h18v18H3z M6 8h12M6 12h12M6 16h8',
  },
];

// UpdateControls — отображает панель навигации по выпускам.
// Вход: filters; view.
// Результат: разметка React для UpdateControls.
/**
 * @param {{
 *   filters: ReturnType<typeof import('../../model/useUpdateFilters.js').useUpdateFilters>,
 *   view: ReturnType<typeof import('../../model/useUpdateView.js').useUpdateView>
 * }} props
 */
export function UpdateControls({ filters, view }) {
  const {
    scale,
    topic,
    titles,
    input,
    filtered,
    setSearch,
    setScale,
    setTopic,
    reset,
  } = filters;
  const { detailed, changeView } = view;
  return (
    <div
      className="updates-controls"
      aria-label="Фильтры обновлений"
      role="group"
    >
      <div
        className="updates-controls__scale"
        role="group"
        aria-label="Масштаб"
      >
        {scales.map(([value, label]) => {
          return (
            <button
              key={value}
              type="button"
              aria-pressed={scale === value}
              onClick={() => {
                setScale(value);
              }}
            >
              {label}
            </button>
          );
        })}
      </div>
      <UpdateTopicSelect
        titles={titles}
        value={topic}
        onChange={setTopic}
      />
      <label className="updates-controls__search">
        <svg
          aria-hidden="true"
          viewBox="0 0 24 24"
          width="20"
          height="20"
          fill="none"
          stroke="currentColor"
          strokeWidth="2.25"
        >
          <circle
            cx="10"
            cy="10"
            r="6.5"
          />
          <path d="m15 15 6 6" />
        </svg>
        <input
          type="search"
          aria-label="Поиск обновлений"
          placeholder="Версия или текст"
          title="Поиск по версии, заголовку или тексту"
          value={input}
          onChange={(event) => {
            setSearch(event.target.value);
          }}
        />
      </label>
      <button
        className="updates-controls__reset"
        aria-label="Сбросить"
        type="button"
        disabled={!filtered}
        title="Сбросить фильтры и поиск"
        onClick={reset}
      >
        <svg
          aria-hidden="true"
          viewBox="0 0 24 24"
          width="18"
          height="18"
          fill="none"
          stroke="currentColor"
          strokeWidth="2"
        >
          <path d="M4 4v6h6M4 10a8 8 0 1 1 1 7" />
        </svg>
        <span>Сбросить</span>
      </button>
      <div
        className="updates-controls__view"
        role="group"
        aria-label="Вид обновлений"
      >
        {views.map((view) => {
          return (
            <button
              key={view.label}
              type="button"
              aria-pressed={detailed === view.detailed}
              aria-label={view.label}
              title={view.label}
              onClick={() => {
                changeView(view.detailed);
              }}
            >
              <svg
                aria-hidden="true"
                width="22"
                height="22"
                viewBox="0 0 24 24"
                fill="none"
                stroke="currentColor"
                strokeWidth="2"
              >
                <path d={view.icon} />
              </svg>
            </button>
          );
        })}
      </div>
    </div>
  );
}
