import {
  UpdateCard,
  useLatestUpdates,
} from '../../../entities/update/index.js';
import HomeSectionLink from './HomeSectionLink.jsx';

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
          {items.map((item) => (
            <li key={item.id}>
              <UpdateCard item={item} />
            </li>
          ))}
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
            onClick={() => void query.refetch({ cancelRefetch: false })}
          >
            Повторить загрузку обновлений
          </button>
        </div>
      )}
      <HomeSectionLink to="/updates">Все обновления</HomeSectionLink>
    </section>
  );
}
