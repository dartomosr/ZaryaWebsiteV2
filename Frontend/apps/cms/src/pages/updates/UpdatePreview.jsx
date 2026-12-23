// Модуль UpdatePreview.jsx — операции раздела updates.
import { useLayoutEffect, useRef } from 'react';
import { createPortal } from 'react-dom';
import {
  ArticleGallery,
  ArticlePhoto,
  formatArticleText,
} from '@zarya/ui/article';
import {
  Deny,
  PreviewMarkdown,
  loadPhoto,
} from '../../shared/markdown/PreviewMarkdown.jsx';
import { useDirectory } from '../../shared/useDirectory.js';
import { filled } from './model.js';
import '@zarya/ui/article-background.css';
import '@zarya/ui/article.css';
import '../../shared/markdown/preview.css';

// Cover — отображает обложку.
// Вход: id — ключ записи; deny.
// Результат: разметка React для Cover.
/** @param {{id:string,deny:()=>void}} props */
function Cover({ id, deny }) {
  const { data, error, retry } = useDirectory(loadPhoto, id, deny);
  if (error) {
    return (
      <button
        type="button"
        onClick={retry}
      >
        Обложка недоступна. Повторить
      </button>
    );
  }
  if (!data) {
    return <span role="status">Загрузка обложки…</span>;
  }
  return (
    <ArticlePhoto
      cover
      src={data}
    />
  );
}

// UpdatePreview — отображает предпросмотр выпуска.
// Вход: form; deny; close — закрытие формы.
// Результат: разметка React для UpdatePreview.
/** @param {{form:import('./model.js').Update,deny:()=>void,close:()=>void}} props */
export function UpdatePreview({ form, deny, close }) {
  const dialog = useRef(/** @type {HTMLDialogElement|null} */ (null));
  useLayoutEffect(() => {
    const node = dialog.current;
    node?.showModal();
    return () => node?.close();
  }, []);
  return createPortal(
    <dialog
      ref={dialog}
      className="news-preview"
      aria-label="Предпросмотр обновления"
      onCancel={(event) => {
        if (event.target === event.currentTarget) {
          close();
        }
      }}
    >
      <div className="publication-page">
        <div className="container publication-page__inner">
          <article className="publication-page__article">
            <header className="publication-page__header">
              <button
                type="button"
                className="publication-page__back"
                onClick={close}
              >
                ← К редактору
              </button>
              <h1>{formatArticleText(form.title) || 'Без названия'}</h1>
              <p className="publication-page__meta">
                {form.version && <span>Версия {form.version}</span>}
                <span>Черновик</span>
                {form.releaseDate && (
                  <span>
                    Выпуск{' '}
                    <time dateTime={form.releaseDate}>
                      {new Date(form.releaseDate).toLocaleDateString('ru-RU', {
                        timeZone: 'UTC',
                        dateStyle: 'long',
                      })}
                    </time>
                  </span>
                )}
              </p>
              {form.summary && (
                <p className="publication-page__summary">
                  {formatArticleText(form.summary)}
                </p>
              )}
            </header>
            <ArticleGallery>
              {form.coverMediaId && (
                <Cover
                  id={form.coverMediaId}
                  deny={deny}
                />
              )}
              <Deny.Provider value={deny}>
                {filled(form).map(({ key, title }) => (
                  <section
                    key={key}
                    className="publication-page__section"
                  >
                    <h2>{title}</h2>
                    <PreviewMarkdown articlePhotos>
                      {form.sections[key]}
                    </PreviewMarkdown>
                  </section>
                ))}
              </Deny.Provider>
            </ArticleGallery>
          </article>
        </div>
      </div>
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
