import { useEffect, useRef, useState } from 'react';
import { Link } from 'react-router';
import { useUpdateDetails } from '../../../../entities/update/index.js';
import { publicationDate } from '../../../../shared/api/publication.js';
import { MarkdownContent } from '../../../../shared/ui/markdown/MarkdownContent.jsx';
import './detailed-update.css';

/** @param {{ id: string }} props */
function UpdateSections({ id }) {
  const { data, isPending, isFetching, refetch } = useUpdateDetails(id);
  if (data) {
    return data.sections.map(({ title, markdown }) => {
      return (
        <section key={title}>
          <h3>{title}</h3>
          <MarkdownContent>{markdown}</MarkdownContent>
        </section>
      );
    });
  }
  if (isPending || isFetching) {
    return <p>Загружаем изменения…</p>;
  }
  return (
    <div
      className="updates-status"
      role="alert"
    >
      Не удалось загрузить изменения.{' '}
      <button
        type="button"
        onClick={() => {
          void refetch();
        }}
      >
        Повторить
      </button>
    </div>
  );
}

/** @param {{ id: string }} props */
function LazyUpdateSections({ id }) {
  const container = useRef(/** @type {HTMLDivElement | null} */ (null));
  const [ready, setReady] = useState(
    typeof IntersectionObserver === 'undefined',
  );

  useEffect(() => {
    if (ready || !container.current) {
      return;
    }
    const observer = new IntersectionObserver(
      ([entry]) => {
        if (entry.isIntersecting) {
          setReady(true);
          observer.disconnect();
        }
      },
      { rootMargin: '480px 0px' },
    );
    observer.observe(container.current);
    return () => {
      observer.disconnect();
    };
  }, [ready]);

  return (
    <div
      ref={container}
      className="detailed-update__sections"
    >
      {ready && <UpdateSections id={id} />}
    </div>
  );
}

/** @param {{item: import('../../../../entities/update/index.js').UpdateListItem, onOpen?: (id:string)=>void}} props */
export function DetailedUpdate({ item, onOpen }) {
  return (
    <article className="detailed-update">
      <header>
        <div>
          <h2>
            <Link
              state={{ fromUpdates: true }}
              onClick={() => {
                return onOpen?.(item.id);
              }}
              to={'/updates/' + encodeURIComponent(item.id)}
            >
              {item.title}
            </Link>
          </h2>
          <p className="detailed-update__summary">{item.summary}</p>
        </div>
        <div className="detailed-update__meta">
          {item.version && <strong>{item.version}</strong>}
          <time dateTime={item.publishedAt}>
            {publicationDate.format(new Date(item.publishedAt))}
          </time>
        </div>
      </header>
      {item.version && <LazyUpdateSections id={item.id} />}
    </article>
  );
}
