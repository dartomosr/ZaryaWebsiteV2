// Модуль ArticleGallery.jsx — операции раздела photo.
import { createContext, useCallback, useMemo, useRef, useState } from 'react';
import { ArticleGalleryDialog } from './ArticleGalleryDialog.jsx';
import './article-photo.css';
import './article-photo-dialog.css';

/** @typedef {{ id: string, src: string, alt: string, caption?: string }} Photo */
/** @typedef {Map<HTMLButtonElement, Photo>} PhotoTriggers */
/** @typedef {{ trigger: HTMLButtonElement, photo: Photo }} Frame */
/** @typedef {{ register: (trigger: HTMLButtonElement, photo: Photo) => () => void, open: (trigger: HTMLButtonElement) => void }} Gallery */

export const ArticleGalleryContext = createContext(
  /** @type {Gallery | null} */ (null),
);

// orderedFrames — упорядочивает кадры галереи.
// Вход: photos — Photos.
// Результат: результат операции orderedFrames.
/** @param {PhotoTriggers} photos */
function orderedFrames(photos) {
  // Markdown can mount after the cover. Read the actual article order.
  return [...photos]
    .sort(([first], [second]) => {
      if (
        first.compareDocumentPosition(second) & Node.DOCUMENT_POSITION_PRECEDING
      ) {
        return 1;
      }

      return -1;
    })
    .map(([trigger, photo]) => ({ trigger, photo }));
}

// ArticleGallery — отображает галерею статьи.
// Вход: children — вложенные элементы; allowDownload.
// Результат: разметка React для ArticleGallery.
/** @param {{ allowDownload?: boolean, children: import('react').ReactNode }} props */
export function ArticleGallery({ children, allowDownload = false }) {
  const photos = useRef(/** @type {PhotoTriggers} */ (new Map()));
  const dialog = useRef(/** @type {HTMLDialogElement | null} */ (null));
  const opener = useRef(/** @type {HTMLButtonElement | null} */ (null));
  const syncPending = useRef(false);
  const [view, setView] = useState({
    frames: /** @type {Frame[]} */ ([]),
    index: 0,
    direction: 0,
    session: 0,
  });

  // syncOpenGallery — согласует открытый просмотр со списком доступных кадров.
  // Вход: нет параметров.
  // Результат: изменение состояния галереи.
  const syncOpenGallery = useCallback(() => {
    if (!dialog.current?.open || syncPending.current) {
      return;
    }

    syncPending.current = true;
    // Callback refs can detach and reattach during the same commit.
    queueMicrotask(() => {
      syncPending.current = false;
      const currentDialog = dialog.current;
      if (!currentDialog?.open) {
        return;
      }

      const frames = orderedFrames(photos.current);
      if (frames.length === 0) {
        currentDialog.close();
        return;
      }

      setView((current) => {
        const selected = current.frames[current.index]?.photo;
        const index = frames.findIndex(
          ({ photo }) => photo.id === selected?.id,
        );
        if (index >= 0) {
          return { ...current, frames, index };
        }
        return {
          ...current,
          frames,
          index: Math.min(current.index, frames.length - 1),
          direction: 0,
        };
      });
    });
  }, []);

  // register — связывает кнопку с фотографией и обновляет галерею.
  // Вход: trigger — кнопка, photo — данные снимка.
  // Результат: функция удаления связи.
  /** @type {Gallery['register']} */
  const register = useCallback(
    (trigger, photo) => {
      photos.current.set(trigger, photo);
      syncOpenGallery();

      return () => {
        photos.current.delete(trigger);
        syncOpenGallery();
      };
    },
    [syncOpenGallery],
  );

  // open — находит выбранный кадр и открывает диалог галереи.
  // Вход: trigger — кнопка выбранного изображения.
  // Результат: обновлённое состояние просмотра.
  /** @type {Gallery['open']} */
  const open = useCallback((trigger) => {
    if (!dialog.current || dialog.current.open) {
      return;
    }

    const frames = orderedFrames(photos.current);
    const index = frames.findIndex((entry) => entry.trigger === trigger);
    if (index < 0) {
      return;
    }

    opener.current = trigger;
    setView((current) => {
      return {
        frames,
        index,
        direction: 0,
        session: current.session + 1,
      };
    });
    dialog.current.showModal();
  }, []);
  const gallery = useMemo(() => ({ register, open }), [register, open]);

  // move — перемещает фокус по клавишам навигации.
  // Вход: step — Step.
  // Результат: значение для вызывающего кода.
  /** @param {-1 | 1} step */
  function move(step) {
    setView((current) => {
      const index = current.index + step;
      if (index < 0 || index >= current.frames.length) {
        return current;
      }
      return { ...current, index, direction: step };
    });
  }

  const { frames, index, direction, session } = view;
  const frame = frames[index];

  // restoreFocus — восстанавливает Focus.
  // Вход: нет параметров.
  // Результат: без возвращаемого значения.
  function restoreFocus() {
    if (opener.current?.isConnected) {
      opener.current.focus({ preventScroll: true });
      return;
    }
    if (frame?.trigger.isConnected) {
      frame.trigger.focus({ preventScroll: true });
      return;
    }
    dialog.current?.closest('main')?.focus({ preventScroll: true });
  }

  return (
    <ArticleGalleryContext.Provider value={gallery}>
      {children}
      <ArticleGalleryDialog
        allowDownload={allowDownload}
        dialog={dialog}
        photo={frame?.photo}
        session={session}
        index={index}
        total={frames.length}
        direction={direction}
        move={move}
        restoreFocus={restoreFocus}
      />
    </ArticleGalleryContext.Provider>
  );
}
