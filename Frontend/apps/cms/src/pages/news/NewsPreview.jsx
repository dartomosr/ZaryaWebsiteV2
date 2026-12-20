import {
  createContext,
  useContext,
  useLayoutEffect,
  useRef,
  useState,
} from 'react';
import { NewsCardView } from '@zarya/ui/news-card';
import { createPortal } from 'react-dom';
import { ArticlePhoto, createMarkdown, NewsArticle } from '@zarya/ui/article';
import { getPreview } from '../../shared/media/index.js';
import { mediaId } from '../../shared/markdown/index.js';
import { useDirectory } from '../../shared/useDirectory.js';
import '@zarya/ui/article-background.css';
import '@zarya/ui/article.css';
import './preview.css';

const Deny = createContext(/** @type {()=>void} */ (() => {}));

/** @param {import('@zarya/ui/article').ArticleImageProps} props */
function PreviewImage(props) {
  const id = props.src && mediaId(props.src);
  if (!id) {
    return <span>{props.alt || 'Фото недоступно'}</span>;
  }
  return (
    <ProtectedImage
      key={id}
      id={id}
      {...props}
    />
  );
}

/** @param {string} id @param {AbortSignal} signal */
async function loadPhoto(id, signal) {
  const blob = await getPreview(id, signal);
  signal.throwIfAborted();
  const url = URL.createObjectURL(blob);
  signal.addEventListener(
    'abort',
    () => {
      URL.revokeObjectURL(url);
    },
    {
      once: true,
    },
  );
  return url;
}

/** @param {import('@zarya/ui/article').ArticleImageProps & {id:string}} props */
function ProtectedImage({ id, alt, title, standalone }) {
  const deny = useContext(Deny);
  const { data: url, error, retry } = useDirectory(loadPhoto, id, deny);
  if (error) {
    return (
      <button
        type="button"
        className="plain"
        onClick={retry}
      >
        Фото недоступно. Повторить
      </button>
    );
  }
  if (!url) {
    return <span role="status">Загрузка фото…</span>;
  }
  if (standalone) {
    return (
      <ArticlePhoto
        src={url}
        alt={alt}
        caption={title}
      />
    );
  }
  return (
    <img
      src={url}
      alt={alt}
      title={title}
    />
  );
}

const PreviewMarkdown = createMarkdown(PreviewImage, ({ children, title }) => (
  <a title={title}>{children}</a>
));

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
/** @param {Props & {media:string}} props */
function WithCover(props) {
  const { data, error, retry } = useDirectory(
    loadPhoto,
    props.media,
    props.deny,
  );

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
