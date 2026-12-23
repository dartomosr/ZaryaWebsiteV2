// Модуль PublishButton.jsx — операции раздела shared.
import { useRef, useState } from 'react';
import { createPortal } from 'react-dom';
import { Preview as Cover } from './media/index.js';
import './publication.css';
// PublishButton — отображает кнопку выпуска материала.
// Вход: published; returning; title — заголовок; coverId; deny; canPublish; publish; kind.
// Результат: разметка React для PublishButton.
/** @param {{published:boolean,returning:boolean,title:string,coverId:string|null,deny:()=>void,canPublish:boolean,publish:()=>Promise<void>,kind:'news'|'update'}} props */
export function PublishButton({
  published,
  returning,
  title,
  coverId,
  deny,
  canPublish,
  publish,
  kind,
}) {
  const [confirming, setConfirming] = useState(false);
  const dialog = useRef(/** @type {HTMLDialogElement|null} */ (null));
  let action = 'Опубликовать';
  if (returning) {
    action = 'Опубликовать повторно';
  }
  if (published) {
    action = 'Опубликовать изменения';
  }
  const question =
    kind === 'news' ? 'Опубликовать новость?' : 'Опубликовать обновление?';
  const description =
    kind === 'news'
      ? 'Новость станет доступна всем посетителям сайта.'
      : 'Выпуск станет доступен всем посетителям сайта.';
  return (
    <>
      <button
        className="primary"
        type="button"
        disabled={!canPublish}
        onClick={() => {
          setConfirming(true);
          dialog.current?.showModal();
        }}
      >
        {action}
      </button>
      {createPortal(
        <dialog
          ref={dialog}
          onClose={() => setConfirming(false)}
          className="md-dialog news-confirm"
          aria-labelledby="publication-question"
        >
          <h2 id="publication-question">
            {published || returning ? action + '?' : question}
          </h2>
          {confirming && coverId && (
            <Cover
              id={coverId}
              deny={deny}
            />
          )}
          <strong>{title}</strong>
          <p>
            {published || returning
              ? 'Посетители увидят новую версию. Исходная дата публикации и обсуждение сохранятся.'
              : description}
          </p>
          <div>
            <button
              type="button"
              onClick={() => dialog.current?.close()}
            >
              Отмена
            </button>
            <button
              type="button"
              className="primary"
              disabled={!canPublish}
              onClick={() => {
                dialog.current?.close();
                void publish();
              }}
            >
              {action}
            </button>
          </div>
        </dialog>,
        document.body,
      )}
    </>
  );
}
