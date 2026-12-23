// Модуль MediaDialog.jsx — операции раздела ui.
import { useLayoutEffect, useRef, useState } from 'react';
import { createPortal } from 'react-dom';
import { AuthError, ProfileAccessError } from '@zarya/auth';
import { fileError, formats, removeMedia, uploadMedia } from '../api/media.js';
import { BlobImage, MediaPreview } from './Preview.jsx';

// MediaDialog — отображает диалог работы с файлами.
// Вход: initialFile; target; deny; cancel — отмена действия; onUploaded; onDeleted; onConflict.
// Результат: разметка React для MediaDialog.
/** @typedef {import('../api/media.js').MediaAsset} MediaAsset */
/** @param {{initialFile?:File,target?:MediaAsset,deny:()=>void,cancel:()=>void,onUploaded?:(asset:MediaAsset)=>void,onDeleted?:()=>void,onConflict?:()=>void}} props */
export function MediaDialog({
  initialFile,
  target,
  deny,
  cancel,
  onUploaded,
  onDeleted,
  onConflict,
}) {
  const dialog = useRef(/** @type {HTMLDialogElement|null} */ (null));
  const busy = useRef(false);
  const [pending, setPending] = useState(false);
  const initialError = initialFile ? fileError(initialFile) : '';
  const [file, setFile] = useState(initialError ? null : (initialFile ?? null));
  const [ready, setReady] = useState(false);
  const [error, setError] = useState(initialError);
  const action = target ? 'Удалить' : 'Загрузить';
  useLayoutEffect(() => {
    const node = dialog.current;
    node?.showModal();
    return () => {
      node?.close();
    };
  }, []);

  // chooseFile — обрабатывает выбор локального файла.
  // Вход: next — следующий обработчик или состояние.
  // Результат: без возвращаемого значения.
  /** @param {File|undefined} next */
  function chooseFile(next) {
    const message = next ? fileError(next) : '';
    setReady(false);
    setError(message);
    setFile(!message && next ? next : null);
  }

  // submit — проверяет поля и отправляет форму.
  // Вход: event — событие интерфейса.
  // Результат: Promise — без возвращаемого значения.
  /** @param {import('react').SubmitEvent<HTMLFormElement>} event */
  async function submit(event) {
    event.preventDefault();
    event.stopPropagation();
    if (busy.current || (!target && (!file || !ready))) {
      return;
    }
    busy.current = true;
    setPending(true);
    setError('');
    try {
      if (target) {
        await removeMedia(target.id);
        onDeleted?.();
      } else if (file) {
        const result = await uploadMedia(file);
        onUploaded?.(result);
      }
    } catch (reason) {
      if (
        reason instanceof ProfileAccessError ||
        (reason instanceof AuthError && [401, 403].includes(reason.status))
      ) {
        deny();
      } else if (
        target &&
        reason instanceof AuthError &&
        reason.status === 409
      ) {
        onConflict?.();
      } else {
        if (reason instanceof AuthError) {
          setError(reason.message);
        } else {
          setError(
            'Нет подтверждения операции. Проверьте медиатеку перед повтором.',
          );
        }
      }
    } finally {
      busy.current = false;
      setPending(false);
    }
  }

  // renderDialogFields — формирует разметку Dialog поля формы.
  // Вход: нет параметров.
  // Результат: результат операции renderDialogFields.
  function renderDialogFields() {
    if (target) {
      return <strong>Восстановить файл после удаления нельзя.</strong>;
    }

    return (
      <>
        <label className="media-file">
          <span className="outline">Выбрать файл</span>
          <span>{file?.name ?? 'Файл не выбран'}</span>
          <input
            type="file"
            aria-label="Выбрать файл"
            accept={Object.keys(formats).join(',')}
            onChange={(event) => {
              chooseFile(event.target.files?.[0]);
            }}
          />
        </label>
        {file && (
          <MediaPreview>
            {' '}
            <BlobImage
              blob={file}
              alt="Предпросмотр загрузки"
              onLoad={() => {
                setReady(true);
              }}
              onError={() => {
                setReady(false);
                setFile(null);
                setError(
                  'Не удалось открыть изображение. Выберите другой файл.',
                );
              }}
            />
          </MediaPreview>
        )}
      </>
    );
  }

  return createPortal(
    <dialog
      ref={dialog}
      className="media-dialog"
      aria-labelledby="media-action"
      onCancel={(event) => {
        event.preventDefault();
        if (!busy.current) {
          cancel();
        }
      }}
    >
      <form onSubmit={submit}>
        <h2 id="media-action">
          {target ? 'Удалить изображение?' : 'Загрузить изображение'}
        </h2>
        <p>
          {target
            ? target.fileName
            : 'JPEG, PNG или WebP до 5 МБ. Загрузка не публикует файл.'}
        </p>
        <fieldset disabled={pending}>
          {renderDialogFields()}
          {error && <p role="alert">{error}</p>}
          <div className="actions">
            <button
              type="button"
              className="plain"
              onClick={cancel}
            >
              Отмена
            </button>
            <button
              type="submit"
              className={target ? 'primary danger' : 'primary'}
              disabled={!target && !ready}
            >
              {pending ? 'Отправляем…' : action}
            </button>
          </div>
        </fieldset>
      </form>
    </dialog>,
    document.body,
  );
}
