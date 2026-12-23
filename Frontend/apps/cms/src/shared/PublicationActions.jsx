// Модуль PublicationActions.jsx — операции раздела shared.
import { useRef, useState } from 'react';
import { createPortal } from 'react-dom';

// PublicationActions — отображает действия с публикацией.
// Вход: title — заголовок; hasDraft; dirty; busy — операция ещё выполняется; changeState.
// Результат: разметка React для PublicationActions.
/** @param {{title:string,hasDraft:boolean,dirty:boolean,busy:boolean,changeState:(action:'unpublish'|'discard')=>Promise<void>}} props */
export function PublicationActions({
  title,
  hasDraft,
  dirty,
  busy,
  changeState,
}) {
  const dialog = useRef(/** @type {HTMLDialogElement|null} */ (null));
  const [discard, setDiscard] = useState(false);
  const label = discard ? 'Отбросить правки' : 'Снять с публикации';
  // open — открывает диалог для текущего объекта.
  // Вход: discard — Discard.
  // Результат: без возвращаемого значения.
  function open(discard = false) {
    setDiscard(discard);
    dialog.current?.showModal();
  }
  return (
    <>
      <div className="publication-actions">
        {hasDraft && (
          <button
            className="plain"
            type="button"
            disabled={busy}
            onClick={() => open(true)}
          >
            Отбросить правки
          </button>
        )}
        <button
          type="button"
          className="plain"
          disabled={busy}
          onClick={() => open()}
        >
          Снять с публикации
        </button>
      </div>
      {createPortal(
        <dialog
          className="md-dialog news-confirm"
          ref={dialog}
          aria-labelledby="publication-action"
        >
          <h2 id="publication-action">{label}?</h2>
          <strong>{title}</strong>
          {discard ? (
            <p>
              Сохранённый черновик будет удалён. В редакторе откроется версия с
              сайта. Отменить это действие нельзя.
            </p>
          ) : (
            <p>
              Материал исчезнет из ленты и станет недоступен по ссылке. Редакции
              и обсуждение сохранятся. Материал можно опубликовать снова.
            </p>
          )}
          {dirty && (
            <p>
              {discard
                ? 'Несохранённые изменения тоже будут потеряны.'
                : 'Несохранённые изменения останутся только в этой вкладке.'}
            </p>
          )}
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
              disabled={busy}
              onClick={() => {
                dialog.current?.close();
                void changeState(discard ? 'discard' : 'unpublish');
              }}
            >
              {label}
            </button>
          </div>
        </dialog>,
        document.body,
      )}
    </>
  );
}
