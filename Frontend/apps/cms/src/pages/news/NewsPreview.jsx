// Модуль NewsPreview.jsx — операции раздела news.
import { useLayoutEffect, useRef, useState } from 'react';
import { NewsCardView } from '@zarya/ui/news-card';
import { createPortal } from 'react-dom';
import { NewsArticle } from '@zarya/ui/article';
import {
  Deny,
  loadPhoto,
  PreviewMarkdown,
} from '../../shared/markdown/PreviewMarkdown.jsx';
import { useDirectory } from '../../shared/useDirectory.js';
import '@zarya/ui/article-background.css';
import '@zarya/ui/article.css';
import '../../shared/markdown/preview.css';

// NewsPreview — отображает предпросмотр новости.
// Вход: props — параметры компонента.
// Результат: разметка React для NewsPreview.
/** @typedef {{form:import('./api/news.js').Fields,id:string,deny:()=>void,close:()=>void}} Props */
/** @param {Props} props */
export default function NewsPreview(props) {
  if (props.form.coverMediaId) {
    return (
      <WithCover
        {...props}
        media={props.form.coverMediaId}
      />
    );
  }
  return <Display {...props} />;
}
// WithCover — отображает материал с обложкой.
// Вход: props — параметры компонента.
// Результат: разметка React для WithCover.
/** @param {Props & {media:string}} props */
function WithCover(props) {
  const { data, error, retry } = useDirectory(
    loadPhoto,
    props.media,
    props.deny,
  );

  // renderPreviewError — формирует разметку предпросмотр описание ошибки.
  // Вход: нет параметров.
  // Результат: результат операции renderPreviewError.
  function renderPreviewError() {
    if (error) {
      return (
        <button
          type="button"
          className="plain"
          onClick={retry}
        >
          Обложка недоступна. Повторить
        </button>
      );
    }

    return null;
  }

  return (
    <Display
      {...props}
      coverUrl={data}
      feedback={renderPreviewError()}
    />
  );
}
// Display — отображает содержимое материала.
// Вход: form; id — ключ записи; deny; close — закрытие формы; coverUrl; feedback.
// Результат: разметка React для Display.
/** @param {Props & {coverUrl?:string,feedback?:import('react').ReactNode}} props */
function Display({ form, id, deny, close, coverUrl, feedback }) {
  const { title, bodyMarkdown: body, summary } = form;
  const [card, setCard] = useState(false);
  const dialog = useRef(/** @type {HTMLDialogElement|null} */ (null));
  useLayoutEffect(() => {
    const node = dialog.current;
    node?.showModal();
    return () => {
      node?.close();
    };
  }, []);

  // renderPreviewContent — формирует разметку предпросмотр содержимое материала.
  // Вход: нет параметров.
  // Результат: результат операции renderPreviewContent.
  function renderPreviewContent() {
    if (card) {
      return (
        <div className="preview-card">
          <NewsCardView
            item={{ title, summary, id, coverUrl }}
            date={<span>Черновик</span>}
          />
        </div>
      );
    }

    return (
      <div className="publication-page publication-page--news">
        <div className="container publication-page__inner">
          <article className="publication-page__article">
            <Deny.Provider value={deny}>
              <NewsArticle
                item={{ ...form, coverUrl }}
                backLink={
                  <button
                    type="button"
                    className="publication-page__back"
                    onClick={close}
                  >
                    <span aria-hidden="true">←</span> К редактору
                  </button>
                }
                publishedDate={<span>Черновик</span>}
              >
                {body && (
                  <PreviewMarkdown articlePhotos>{body}</PreviewMarkdown>
                )}
              </NewsArticle>
            </Deny.Provider>
          </article>
        </div>
      </div>
    );
  }

  return createPortal(
    <dialog
      ref={dialog}
      className="news-preview"
      aria-label="Предпросмотр новости"
      onCancel={(event) => {
        if (event.target === event.currentTarget) {
          close();
        }
      }}
    >
      <div className="preview-switch md-modes">
        <button
          type="button"
          aria-pressed={!card}
          onClick={() => {
            setCard(false);
          }}
        >
          Статья
        </button>
        <button
          type="button"
          aria-pressed={card}
          onClick={() => {
            setCard(true);
          }}
        >
          Карточка
        </button>
      </div>
      {feedback}
      {renderPreviewContent()}
      <button
        type="button"
        className="news-preview-close"
        aria-label="Закрыть предпросмотр"
        onClick={close}
      >
        ×
      </button>
    </dialog>,
    document.body,
  );
}
