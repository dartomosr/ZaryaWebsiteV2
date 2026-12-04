import { useRef, useState } from 'react';
import { useQuery } from '@tanstack/react-query';
import { Link, useLocation, useNavigate, useParams } from 'react-router';
import { getNewsPublication } from '../../../entities/news/index.js';
import { getUpdatePublication } from '../../../entities/update/index.js';
import {
  LOAD_ERROR,
  publicationDate,
} from '../../../shared/api/publication.js';
import { MarkdownContent } from '../../../shared/ui/markdown/MarkdownContent.jsx';
import { newsBody } from '../model/newsBody.js';
import { NewsContinuation } from './NewsContinuation.jsx';
import './publication-page.css';

/**
 * @typedef {{
 *   title: string,
 *   summary: string,
 *   publishedAt: string,
 *   coverUrl: string | null,
 *   version?: string | null,
 *   releaseDate?: string | null,
 *   bodyMarkdown?: string,
 *   sections?: { title: string, markdown: string }[],
 * }} Publication
 */

/** @param {{ collection: 'news' | 'updates' }} props */
export function PublicationPage({ collection }) {
  const { id = '' } = useParams();
  const { state } = useLocation();
  const navigate = useNavigate();
  const getPublication =
    collection === 'news' ? getNewsPublication : getUpdatePublication;
  const backLabel = collection === 'news' ? 'Все новости' : 'Все обновления';
  const query = useQuery(
    /** @type {import('@tanstack/react-query').UseQueryOptions<Publication | null>} */ ({
      queryKey: [collection, 'publication', id],
      queryFn: ({ signal }) => getPublication(id, signal),
      staleTime: 60_000,
      retry: false,
      networkMode: 'always',
    }),
  );
  const item = query.data;
  const isNews = collection === 'news';
  const body = isNews && item ? newsBody(item) : item?.bodyMarkdown;

  /** @param {import('react').MouseEvent<HTMLAnchorElement>} event */
  function returnToNewsFeed(event) {
    if (
      event.defaultPrevented ||
      event.button !== 0 ||
      event.metaKey ||
      event.ctrlKey ||
      event.shiftKey ||
      event.altKey
    ) {
      return;
    }

    event.preventDefault();
    void navigate(-1);
  }

  const openedFromNewsFeed =
    collection === 'news' && state?.fromNewsFeed === true;

  return (
    <main
      id="content"
      className={
        isNews ? 'publication-page publication-page--news' : 'publication-page'
      }
      tabIndex={-1}
    >
      <div className="container publication-page__inner">
        <Link
          className="publication-page__back"
          to={'/' + collection}
          onClick={openedFromNewsFeed ? returnToNewsFeed : undefined}
        >
          <span aria-hidden="true">←</span> {backLabel}
        </Link>
        {query.isPending && <p role="status">Загрузка публикации…</p>}
        {query.isError && !item && (
          <div className="state-message state-message--error">
            <p role="alert">{LOAD_ERROR}</p>
            <button
              type="button"
              className="button button--outline"
              onClick={() => void query.refetch()}
            >
              Повторить попытку
            </button>
          </div>
        )}
        {item === null && <h1>Публикация не найдена</h1>}
        {item && (
          <article className="publication-page__article">
            <header className="publication-page__header">
              <p className="publication-page__meta">
                {item.version && <span>Версия {item.version}</span>}
                <span>
                  {!isNews && 'Опубликовано '}
                  <time dateTime={item.publishedAt}>
                    {publicationDate.format(new Date(item.publishedAt))}
                  </time>
                </span>
                {item.releaseDate && (
                  <span>
                    Выпуск{' '}
                    <time dateTime={item.releaseDate}>
                      {publicationDate.format(new Date(item.releaseDate))}
                    </time>
                  </span>
                )}
              </p>
              {isNews && item.coverUrl && (
                <NewsCover
                  key={item.coverUrl}
                  src={item.coverUrl}
                />
              )}
              <h1>{item.title}</h1>
              {(!isNews || !body) && (
                <p className="publication-page__summary">{item.summary}</p>
              )}
            </header>
            {!isNews && item.coverUrl && (
              <PublicationCover
                key={item.coverUrl}
                src={item.coverUrl}
              />
            )}
            {body && (
              <MarkdownContent wideMedia={isNews}>{body}</MarkdownContent>
            )}
            {item.sections?.map(({ title, markdown }) => (
              <section
                key={title}
                className="publication-page__section"
              >
                <h2>{title}</h2>
                <MarkdownContent>{markdown}</MarkdownContent>
              </section>
            ))}
          </article>
        )}
        {isNews && item && <NewsContinuation id={id} />}
      </div>
    </main>
  );
}

/** @param {{ src: string }} props */
function PublicationCover({ src }) {
  return (
    <img
      className="publication-page__cover"
      src={src}
      alt=""
      onError={(event) => {
        event.currentTarget.hidden = true;
      }}
    />
  );
}

/** @param {{ src: string }} props */
function NewsCover({ src }) {
  const triggerRef = useRef(/** @type {HTMLButtonElement | null} */ (null));
  const dialogRef = useRef(/** @type {HTMLDialogElement | null} */ (null));
  const [isWide, setIsWide] = useState(false);
  const [failed, setFailed] = useState(false);

  if (failed) {
    return null;
  }

  return (
    <>
      <button
        ref={triggerRef}
        type="button"
        className="publication-page__cover-trigger"
        data-wide={isWide}
        aria-label="Открыть обложку на весь экран"
        aria-haspopup="dialog"
        onClick={() => dialogRef.current?.showModal()}
      >
        <img
          src={src}
          alt=""
          onLoad={({ currentTarget: image }) => {
            setIsWide(image.naturalWidth >= image.naturalHeight * 1.65);
          }}
          onError={() => setFailed(true)}
        />
      </button>
      <dialog
        ref={dialogRef}
        className="publication-cover-dialog"
        aria-label="Обложка новости"
        onClose={() => triggerRef.current?.focus({ preventScroll: true })}
      >
        <form method="dialog">
          <button
            type="submit"
            className="button button--outline"
          >
            Закрыть
          </button>
        </form>
        <img
          src={src}
          alt=""
        />
      </dialog>
    </>
  );
}
