import { Fragment } from 'react';
import { useQuery } from '@tanstack/react-query';
import { Link, useLocation, useNavigate, useParams } from 'react-router';
import { getNewsPublication } from '../../../entities/news/index.js';
import { getUpdatePublication } from '../../../entities/update/index.js';
import {
  LOAD_ERROR,
  publicationDate,
} from '../../../shared/api/publication.js';
import {
  ArticleGallery,
  ArticlePhoto,
} from '../../../shared/ui/article-photo/index.js';
import { MarkdownContent } from '../../../shared/ui/markdown/MarkdownContent.jsx';
import { formatArticleText } from '../../../shared/ui/markdown/article-typography.js';
import { NewsContinuation } from './NewsContinuation.jsx';
import { UpdateContinuation } from './UpdateContinuation.jsx';
import './publication-page.css';

/**
 * @typedef {{
 *   title: string,
 *   summary: string,
 *   publishedAt: string,
 *   coverUrl: string | null,
 *   coverAlt?: string,
 *   coverCaption?: string,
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
  const isNews = collection === 'news';
  const getPublication = isNews ? getNewsPublication : getUpdatePublication;
  const backLabel = isNews ? 'Все новости' : 'Все обновления';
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
  const body = item?.bodyMarkdown;
  const ArticleMedia = isNews ? ArticleGallery : Fragment;
  const publishedDate = item && (
    <time dateTime={item.publishedAt}>
      {publicationDate.format(new Date(item.publishedAt))}
    </time>
  );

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

  const openedFromNewsFeed = isNews && state?.fromNewsFeed === true;
  const backLink = (
    <Link
      className="publication-page__back"
      to={'/' + collection}
      onClick={openedFromNewsFeed ? returnToNewsFeed : undefined}
    >
      <span aria-hidden="true">←</span> {backLabel}
    </Link>
  );

  return (
    <main
      id="content"
      className={
        isNews
          ? 'publication-page publication-page--news'
          : 'publication-page publication-page--update'
      }
      tabIndex={-1}
    >
      <div className="container publication-page__inner">
        {!item && backLink}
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
            <ArticleMedia key={id}>
              <header className="publication-page__header">
                {!isNews && backLink}
                <h1>{formatArticleText(item.title)}</h1>
                {!isNews && (
                  <p className="publication-page__meta">
                    {item.version && <span>Версия {item.version}</span>}
                    <span>Опубликовано {publishedDate}</span>
                    {item.releaseDate && (
                      <span>
                        Выпуск{' '}
                        <time dateTime={item.releaseDate}>
                          {publicationDate.format(new Date(item.releaseDate))}
                        </time>
                      </span>
                    )}
                  </p>
                )}
                {isNews && (
                  <div className="publication-page__navigation">
                    {backLink}
                    {publishedDate}
                  </div>
                )}
                {isNews && item.coverUrl && (
                  <ArticlePhoto
                    key={item.coverUrl}
                    src={item.coverUrl}
                    alt={item.coverAlt}
                    caption={
                      item.coverCaption && formatArticleText(item.coverCaption)
                    }
                    cover
                  />
                )}
                {(!isNews || !body) && (
                  <p className="publication-page__summary">
                    {formatArticleText(item.summary)}
                  </p>
                )}
              </header>
              {!isNews && item.coverUrl && (
                <PublicationCover
                  key={item.coverUrl}
                  src={item.coverUrl}
                />
              )}
              {body && (
                <MarkdownContent articlePhotos={isNews}>{body}</MarkdownContent>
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
            </ArticleMedia>
            {!isNews && <UpdateContinuation id={id} />}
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
