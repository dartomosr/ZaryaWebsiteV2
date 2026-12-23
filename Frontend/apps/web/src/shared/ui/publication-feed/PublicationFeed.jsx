// Модуль PublicationFeed.jsx — операции раздела publication-feed.
import { LOAD_ERROR } from '../../api/publication.js';
import { StarAction } from '../star-action/index.js';
import './publication-feed.css';

// PublicationFeed — отображает ленту публикаций.
// Вход: title — заголовок; description; feedLabel; loadingMessage; emptyMessage; loadLabel; actionVariant; endMessage; hasItems; loading — признак загрузки; error — сведения об ошибке; hasMore; loadMore; children — вложенные элементы.
// Результат: разметка React для PublicationFeed.
/**
 * @param {{
 *   title: string,
 *   description: string,
 *   feedLabel: string,
 *   loadingMessage: string,
 *   emptyMessage: string,
 *   loadLabel: string,
 *   actionVariant?: 'button' | 'star',
 *   endMessage?: string,
 *   hasItems: boolean,
 *   loading: boolean,
 *   error: boolean,
 *   hasMore: boolean,
 *   loadMore: () => void,
 *   children: import('react').ReactNode,
 * }} props
 */
export function PublicationFeed({
  title,
  description,
  feedLabel,
  loadingMessage,
  emptyMessage,
  loadLabel,
  actionVariant = 'button',
  endMessage,
  hasItems,
  loading,
  error,
  hasMore,
  loadMore,
  children,
}) {
  let buttonText = hasItems ? 'Показать ещё' : loadLabel;
  if (error) {
    buttonText = 'Повторить попытку';
  }

  // renderLoadAction — формирует разметку Load команду.
  // Вход: нет параметров.
  // Результат: результат операции renderLoadAction.
  function renderLoadAction() {
    if (actionVariant === 'star') {
      return (
        <StarAction
          onClick={loadMore}
          disabled={loading}
        >
          {buttonText}
        </StarAction>
      );
    }

    return (
      <button
        type="button"
        className="button zarya-button"
        disabled={loading}
        onClick={loadMore}
      >
        {buttonText}
      </button>
    );
  }

  return (
    <main
      id="content"
      className="publication-feed"
      tabIndex={-1}
    >
      <header className="publication-feed__masthead">
        <div className="container">
          <h1>{title}</h1>
          <p>{description}</p>
        </div>
      </header>
      <section
        className="container publication-feed__feed"
        aria-label={feedLabel}
      >
        {hasItems && children}
        {loading && (
          <p
            className="state-message"
            role="status"
          >
            {loadingMessage}
          </p>
        )}
        {!loading && !error && !hasItems && (
          <p className="state-message">{emptyMessage}</p>
        )}
        {error && (
          <p
            className="state-message state-message--error"
            role="alert"
          >
            {LOAD_ERROR}
          </p>
        )}
        {hasMore && (
          <div
            className={`publication-feed__actions publication-feed__actions--${actionVariant}`}
          >
            {renderLoadAction()}
          </div>
        )}
        {endMessage && hasItems && !hasMore && !loading && !error && (
          <p
            className="publication-feed__end"
            role="status"
          >
            {endMessage}
          </p>
        )}
      </section>
    </main>
  );
}
