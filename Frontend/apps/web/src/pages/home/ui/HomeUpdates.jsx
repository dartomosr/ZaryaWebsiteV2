// Модуль HomeUpdates.jsx — операции раздела ui.
import {
  UpdateCard,
  useLatestUpdates,
} from '../../../entities/update/index.js';
import { StarAction } from '../../../shared/ui/star-action/index.js';

// HomeUpdates — отображает последние обновления.
// Вход: нет параметров.
// Результат: разметка React для HomeUpdates.
export default function HomeUpdates() {
  const query = useLatestUpdates();
  const items = query.data ?? [];

  return (
    <section
      className="container home-updates"
      aria-labelledby="updates-title"
      aria-busy={query.isFetching}
    >
      <h2
        className="home-section-heading"
        id="updates-title"
      >
        Обновления
      </h2>

      {items.length > 0 && (
        <ul className="home-updates__list">
          {items.map((item) => {
            return (
              <li key={item.id}>
                <UpdateCard
                  item={item}
                  variant="accented"
                />
              </li>
            );
          })}
        </ul>
      )}
      {query.isFetching && items.length === 0 && (
        <p
          className="state-message"
          role="status"
        >
          Загрузка обновлений…
        </p>
      )}
      {query.isSuccess && !query.isFetching && items.length === 0 && (
        <p className="state-message">Опубликованных обновлений пока нет.</p>
      )}
      {query.isError && !query.isFetching && (
        <div className="state-message state-message--error">
          <p role="alert">Не удалось загрузить обновления.</p>
          <button
            className="button button--outline"
            type="button"
            onClick={() => {
              void query.refetch({ cancelRefetch: false });
            }}
          >
            Повторить загрузку обновлений
          </button>
        </div>
      )}
      <StarAction
        to="/updates"
        reverseStars
      >
        Все обновления
      </StarAction>
    </section>
  );
}
