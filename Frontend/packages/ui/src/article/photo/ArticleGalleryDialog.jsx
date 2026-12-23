// Модуль ArticleGalleryDialog.jsx — операции раздела photo.
import { useRef, useState } from 'react';
import { GalleryStarfield } from './GalleryStarfield.jsx';

// isBackdropClick — проверяет условие Backdrop Click.
// Вход: event — событие интерфейса.
// Результат: результат операции isBackdropClick.
/** @param {import('react').MouseEvent<HTMLDialogElement>} event */
function isBackdropClick(event) {
  if (event.target === event.currentTarget) {
    return true;
  }

  const image = event.target;
  if (!(image instanceof HTMLImageElement) || !image.naturalWidth) {
    return false;
  }

  // The img box also covers the transparent space left by object-fit: contain.
  const bounds = image.getBoundingClientRect();
  const scale = Math.min(
    bounds.width / image.naturalWidth,
    bounds.height / image.naturalHeight,
  );
  const centerX = bounds.left + bounds.width / 2;
  const centerY = bounds.top + bounds.height / 2;
  return (
    Math.abs(event.clientX - centerX) > (image.naturalWidth * scale) / 2 ||
    Math.abs(event.clientY - centerY) > (image.naturalHeight * scale) / 2
  );
}

// ArticleGalleryDialog — отображает полноэкранный просмотр галереи.
// Вход: allowDownload; dialog; photo — данные фотографии; session; index; total; direction; move; restoreFocus.
// Результат: разметка React для ArticleGalleryDialog.
/**
 * @param {{
 *   dialog: import('react').RefObject<HTMLDialogElement | null>,
 *   photo?: import('./ArticleGallery.jsx').Photo,
 *   allowDownload:boolean,
 *   session: number,
 *   index: number,
 *   total: number,
 *   direction: number,
 *   move: (step: -1 | 1) => void,
 *   restoreFocus: () => void,
 * }} props
 */
export function ArticleGalleryDialog({
  allowDownload,
  dialog,
  photo,
  session,
  index,
  total,
  direction,
  move,
  restoreFocus,
}) {
  const swipe = useRef(
    /** @type {{ id: number, x: number, y: number } | null} */ (null),
  );
  const swiped = useRef(false);

  return (
    <dialog
      ref={dialog}
      className="article-photo-dialog"
      aria-label="Просмотр фотографий"
      onClose={restoreFocus}
      onKeyDown={(event) => {
        if (event.key === 'ArrowLeft' || event.key === 'ArrowRight') {
          event.preventDefault();
          move(event.key === 'ArrowLeft' ? -1 : 1);
        }
      }}
      onPointerDown={(event) => {
        swiped.current = false;
        if (event.pointerType === 'touch' && !event.isPrimary) {
          swipe.current = null;
        }
      }}
      onClick={(event) => {
        if (!swiped.current && isBackdropClick(event)) {
          event.currentTarget.close();
        }
      }}
    >
      {photo && <GalleryStarfield />}
      <div
        className="article-photo-dialog__counter"
        role="status"
        aria-atomic="true"
      >
        {photo && (
          <>
            <strong>{index + 1}</strong>
            <span> / {total}</span>
          </>
        )}
      </div>
      <button
        className="article-photo-dialog__button article-photo-dialog__close"
        type="button"
        aria-label="Закрыть"
        onClick={() => {
          dialog.current?.close();
        }}
      >
        <span aria-hidden="true" />
      </button>
      {total > 1 && (
        <button
          className="article-photo-dialog__button article-photo-dialog__previous"
          type="button"
          aria-label="Предыдущий кадр"
          aria-disabled={index === 0}
          onClick={() => {
            move(-1);
          }}
        >
          <span aria-hidden="true" />
        </button>
      )}
      <div
        className="article-photo-dialog__stage"
        onPointerDown={(event) => {
          if (
            event.target instanceof Element &&
            event.target.closest('[data-zoomed]')
          ) {
            return;
          }
          if (event.pointerType === 'touch' && event.isPrimary) {
            swipe.current = {
              id: event.pointerId,
              x: event.clientX,
              y: event.clientY,
            };
          }
        }}
        onPointerCancel={() => {
          swipe.current = null;
        }}
        onPointerUp={(event) => {
          const start = swipe.current;
          if (!start || start.id !== event.pointerId) {
            return;
          }
          swipe.current = null;
          const horizontal = event.clientX - start.x;
          const vertical = event.clientY - start.y;
          if (
            Math.abs(horizontal) >= 48 &&
            Math.abs(horizontal) > Math.abs(vertical) * 1.35
          ) {
            swiped.current = true;
            move(horizontal < 0 ? 1 : -1);
          }
        }}
      >
        {photo && (
          <GalleryFrame
            key={`${session}:${photo.id}:${photo.src}`}
            allowDownload={allowDownload}
            photo={photo}
            direction={direction}
          />
        )}
      </div>
      {total > 1 && (
        <button
          className="article-photo-dialog__button article-photo-dialog__next"
          type="button"
          aria-label="Следующий кадр"
          aria-disabled={index === total - 1}
          onClick={() => {
            move(1);
          }}
        >
          <span aria-hidden="true" />
        </button>
      )}
    </dialog>
  );
}

// GalleryFrame — отображает кадр галереи.
// Вход: photo — данные фотографии; direction; allowDownload.
// Результат: разметка React для GalleryFrame.
/**
 * @param {{
 *   allowDownload:boolean,
 *   photo: import('./ArticleGallery.jsx').Photo,
 *   direction: number,
 * }} props
 */
function GalleryFrame({ photo, direction, allowDownload }) {
  const [zoomed, setZoomed] = useState(false);
  const viewport = useRef(/** @type {HTMLDivElement|null} */ (null));

  const [failed, setFailed] = useState(false);

  const image = (
    <img
      src={photo.src}
      alt={photo.alt}
      draggable={false}
      onError={() => {
        setFailed(true);
      }}
    />
  );
  let content = image;
  if (failed) {
    content = (
      <p
        className="article-photo-dialog__error"
        role="status"
      >
        Не удалось загрузить фото
      </p>
    );
  } else if (allowDownload) {
    content = (
      <div
        ref={viewport}
        className="article-photo-dialog__viewport"
        data-zoomed={zoomed || undefined}
      >
        {image}
      </div>
    );
  }

  // renderCaption — формирует разметку Caption.
  // Вход: нет параметров.
  // Результат: результат операции renderCaption.
  function renderCaption() {
    if (allowDownload) {
      return (
        <figcaption className="article-photo-dialog__tools">
          <span>{photo.alt}</span>
          {!failed && (
            <button
              type="button"
              onClick={() => {
                const box = viewport.current;
                setZoomed(!zoomed);
                if (box && !zoomed) {
                  requestAnimationFrame(() => {
                    box.scrollLeft = (box.scrollWidth - box.clientWidth) / 2;
                    box.scrollTop = (box.scrollHeight - box.clientHeight) / 2;
                  });
                }
              }}
            >
              {zoomed ? 'Вписать' : 'Увеличить'}
            </button>
          )}
          <a
            href={photo.src}
            download
          >
            Скачать
          </a>
        </figcaption>
      );
    }

    return (
      photo.caption && (
        <figcaption className="article-photo-dialog__caption">
          {photo.caption}
        </figcaption>
      )
    );
  }

  return (
    <figure
      className="article-photo-dialog__figure"
      data-direction={direction}
    >
      {content}
      {renderCaption()}
    </figure>
  );
}
