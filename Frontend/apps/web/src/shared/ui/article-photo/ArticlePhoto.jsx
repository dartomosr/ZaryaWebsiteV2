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

  return (
    <figure
      className="article-photo"
      data-wide={cover ? isWide : undefined}
    >
      {unavailable ? (
        <p className="article-photo__unavailable">{alt || 'Фото недоступно'}</p>
      ) : (
        <div className="article-photo__frame">
          <button
            className="article-photo__trigger"
            ref={register}
            type="button"
            aria-label={alt ? label + ': ' + alt : label}
            aria-haspopup="dialog"
            onClick={(event) => gallery?.open(event.currentTarget)}
          >
            <img
              src={src}
              alt={alt}
              loading={cover ? 'eager' : 'lazy'}
              onLoad={
                cover
                  ? ({ currentTarget: image }) => {
                      setIsWide(
                        image.naturalWidth >= image.naturalHeight * 1.65,
                      );
                    }
                  : undefined
              }
              onError={() => setFailed(true)}
            />
          </button>
        </div>
      )}
      {description && <figcaption>{description}</figcaption>}
    </figure>
  );
}
