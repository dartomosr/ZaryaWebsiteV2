import { useRef, useState } from 'react';
import './article-photo.css';

/** @param {import('react').MouseEvent<HTMLDialogElement>} event */
function closeOnBackdrop(event) {
  if (event.target === event.currentTarget) {
    event.currentTarget.close();
    return;
  }

  const image = event.target;
  if (!(image instanceof HTMLImageElement) || !image.naturalWidth) {
    return;
  }

  // The img box also covers the transparent space left by object-fit: contain.
  const bounds = image.getBoundingClientRect();
  const scale = Math.min(
    bounds.width / image.naturalWidth,
    bounds.height / image.naturalHeight,
  );
  const centerX = bounds.left + bounds.width / 2;
  const centerY = bounds.top + bounds.height / 2;
  if (
    Math.abs(event.clientX - centerX) > (image.naturalWidth * scale) / 2 ||
    Math.abs(event.clientY - centerY) > (image.naturalHeight * scale) / 2
  ) {
    event.currentTarget.close();
  }
}

/** @param {{ src?: string, alt?: string, caption?: string, cover?: boolean }} props */
export function ArticlePhoto({ src, alt = '', caption, cover = false }) {
  const trigger = useRef(/** @type {HTMLButtonElement | null} */ (null));
  const dialog = useRef(/** @type {HTMLDialogElement | null} */ (null));
  const [failed, setFailed] = useState(false);
  const [open, setOpen] = useState(false);
  const [isWide, setIsWide] = useState(false);
  const description = caption?.trim();
  const unavailable = !src || failed;
  const label = cover ? 'Открыть обложку' : 'Открыть фото';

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
        <button
          className="article-photo__trigger"
          ref={trigger}
          type="button"
          aria-label={alt ? `${label}: ${alt}` : label}
          aria-haspopup="dialog"
          onClick={() => {
            dialog.current?.showModal();
            setOpen(true);
          }}
        >
          <img
            src={src}
            alt={alt}
            loading={cover ? 'eager' : 'lazy'}
            onLoad={
              cover
                ? ({ currentTarget: image }) => {
                    setIsWide(image.naturalWidth >= image.naturalHeight * 1.65);
                  }
                : undefined
            }
            onError={() => setFailed(true)}
          />
        </button>
      )}
      {description && <figcaption>{description}</figcaption>}
      {!unavailable && (
        <dialog
          ref={dialog}
          className="article-photo-dialog"
          aria-label={cover ? 'Обложка новости' : 'Фотография из статьи'}
          onClick={closeOnBackdrop}
          onClose={() => {
            setOpen(false);
            trigger.current?.focus({ preventScroll: true });
          }}
        >
          <button
            className="button button--outline article-photo-dialog__close"
            type="button"
            onClick={() => dialog.current?.close()}
          >
            Закрыть
          </button>
          {open && (
            <figure className="article-photo-dialog__figure">
              <img
                src={src}
                alt={alt}
              />
              {description && (
                <figcaption className="article-photo-dialog__caption">
                  {description}
                </figcaption>
              )}
            </figure>
          )}
        </dialog>
      )}
    </figure>
  );
}
