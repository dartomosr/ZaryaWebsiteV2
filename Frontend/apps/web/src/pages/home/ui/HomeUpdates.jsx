import { useQuery } from '@tanstack/react-query';
import { getLatestUpdates } from '../api/latestUpdates.js';
import HomeSectionLink from './HomeSectionLink.jsx';

const publicationDate = new Intl.DateTimeFormat('ru-RU', { timeZone: 'UTC' });

export default function HomeUpdates() {
  const query = useQuery({
    queryKey: ['updates', 'latest'],
    queryFn: ({ signal }) => getLatestUpdates(signal),
    staleTime: 60_000,
    retry: false,
    networkMode: 'always',
  });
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
            <li
              className="home-updates__row"
              key={item.id}
            >
              {item.version?.trim() && (
                <strong className="home-updates__version">
                  <span className="home-updates__version-label">Версия </span>
                  {item.version}
                </strong>
              )}
              <div className="home-updates__copy">
                <h3>{item.title}</h3>
                <p>{item.summary}</p>
              </div>
              <time dateTime={item.publishedAt}>
                {publicationDate.format(new Date(item.publishedAt))}
              </time>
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
