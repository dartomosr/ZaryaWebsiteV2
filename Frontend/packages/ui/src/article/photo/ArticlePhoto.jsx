import { useCallback, useContext, useId, useState } from 'react';
import { ArticleGallery, ArticleGalleryContext } from './ArticleGallery.jsx';

/** @typedef {{ src?: string, alt?: string, caption?: string, cover?: boolean }} ArticlePhotoProps */

/** @param {ArticlePhotoProps} props */
export function ArticlePhoto(props) {
  const gallery = useContext(ArticleGalleryContext);
  if (gallery) {
    return <ArticlePhotoFigure {...props} />;
  }

  return (
    <ArticleGallery>
      <ArticlePhotoFigure {...props} />
    </ArticleGallery>
  );
}

/** @param {ArticlePhotoProps} props */
function ArticlePhotoFigure({ src, alt = '', caption, cover = false }) {
  const gallery = useContext(ArticleGalleryContext);
  const id = useId();
  const [failed, setFailed] = useState(false);
  const [isWide, setIsWide] = useState(false);
  const description = caption?.trim();
  const unavailable = !src || failed;
  const label = cover ? 'Открыть обложку' : 'Открыть фото';
  const register = useCallback(
    /** @param {HTMLButtonElement | null} button */
    (button) => {
      if (button && src) {
        return gallery?.register(button, {
          id,
          src,
          alt,
          caption: description,
        });
      }
    },
    [gallery, id, src, alt, description],
  );

  if (unavailable && !alt && !description) {
    return null;
  }

  /** @param {import('react').SyntheticEvent<HTMLImageElement>} event */
  function measureCover({ currentTarget: image }) {
    setIsWide(image.naturalWidth >= image.naturalHeight * 1.65);
  }

  function renderPhoto() {
    if (unavailable) {
      return (
        <p className="article-photo__unavailable">{alt || 'Фото недоступно'}</p>
      );
    }

    return (
      <button
        className="article-photo__trigger"
        ref={register}
        type="button"
        aria-label={alt ? label + ': ' + alt : label}
        aria-haspopup="dialog"
        onClick={(event) => {
          gallery?.open(event.currentTarget);
        }}
      >
        <span className="article-photo__frame">
          <img
            src={src}
            alt={alt}
            loading={cover ? 'eager' : 'lazy'}
            onLoad={cover ? measureCover : undefined}
            onError={() => {
              setFailed(true);
            }}
          />
        </span>
      </button>
    );
  }

  return (
    <figure
      className="article-photo"
      data-wide={cover ? isWide : undefined}
    >
      {renderPhoto()}
      {description && <figcaption>{description}</figcaption>}
    </figure>
  );
}
