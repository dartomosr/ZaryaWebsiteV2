// Модуль PublicationPage.jsx — операции раздела ui.
import { usePageMetadata } from '../../../shared/lib/usePageMetadata.js';
import { Link, useLocation, useNavigate, useParams } from 'react-router';
import { LOAD_ERROR } from '../../../shared/api/publication.js';
import { usePublication } from '../model/usePublication.js';
import { Discussion } from './Discussion.jsx';
import { NewsContent } from './NewsContent.jsx';
import { UpdateContent } from './UpdateContent.jsx';
import { NewsContinuation } from './NewsContinuation.jsx';
import { UpdateContinuation } from './UpdateContinuation.jsx';
import '@zarya/ui/article.css';

// PublicationPage — отображает страницу материала.
// Вход: collection.
// Результат: разметка React для PublicationPage.
/** @param {{ collection: 'news' | 'updates' }} props */
export function PublicationPage({ collection }) {
  const { id = '' } = useParams();
  const { state } = useLocation();
  const navigate = useNavigate();
  const isNews = collection === 'news';
  const backLabel = isNews ? 'Все новости' : 'Все обновления';
  const query = usePublication(collection, id);
  const item = query.data;
  const section = isNews ? 'Новости' : 'Обновления';
  const fallback = item === null ? 'Публикация не найдена' : section;
  usePageMetadata(
    item?.title ?? fallback,
    item?.summary || item?.title || fallback,
  );
  const Content = isNews ? NewsContent : UpdateContent;
  // returnToFeed — возвращает к списку публикаций.
  // Вход: event — событие интерфейса.
  // Результат: без возвращаемого значения.
  /** @param {import('react').MouseEvent<HTMLAnchorElement>} event */
  function returnToFeed(event) {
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

  const openedFromFeed = isNews
    ? state?.fromNewsFeed === true
    : state?.fromUpdates === true;
  const backLink = (
    <Link
      className="publication-page__back"
      to={'/' + collection}
      onClick={openedFromFeed ? returnToFeed : undefined}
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
              onClick={() => {
                void query.refetch();
              }}
            >
              Повторить попытку
            </button>
          </div>
        )}
        {item === null && <h1>Публикация не найдена</h1>}
        {item && (
          <article className="publication-page__article">
            <Content
              key={id}
              item={item}
              backLink={backLink}
            />
            {!isNews && <UpdateContinuation id={id} />}
          </article>
        )}
        {item && (
          <Discussion
            collection={collection}
            key={collection + '/' + id}
            id={id}
            enabled={item.commentsEnabled === true}
          />
        )}
        {isNews && item && <NewsContinuation id={id} />}
      </div>
    </main>
  );
}
