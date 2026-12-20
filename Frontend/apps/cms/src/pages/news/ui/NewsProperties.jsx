import { useLayoutEffect, useRef, useState } from 'react';
import { MediaPicker, Preview } from '../../../shared/media/index.js';
import { firstParagraph } from '../model/newsDraft.js';
/** @typedef {Pick<ReturnType<typeof import('../model/useNewsEditor.js').useNewsEditor>,'form'|'change'> & {deny:()=>void}} Props */
/** @param {Props} props */
export function NewsProperties({ form, change, deny }) {
  const [picker, setPicker] = useState(false);
  const [message, setMessage] = useState('');
  const { coverMediaId, coverAlt, coverCaption, summary, bodyMarkdown } = form;
  async function fill() {
    const text = await firstParagraph(bodyMarkdown);
    if (!text) {
      setMessage('В статье нет текстового абзаца.');
      return;
    }
    if (!summary || window.confirm('Заменить текущий анонс первым абзацем?')) {
      change({ summary: text });
      setMessage('');
    }
  }
  return (
    <div className="news-properties">
      <strong>Обложка</strong>
      <button
        type="button"
        className="news-cover"
        onClick={() => {
          setPicker(true);
        }}
      >
        {coverMediaId && (
          <Preview
            id={coverMediaId}
            deny={deny}
          />
        )}
        {coverMediaId ? 'Заменить фото' : '＋ Выбрать фото'}
      </button>
      {coverMediaId && (
        <>
          <button
            type="button"
            onClick={() => {
              change({
                coverMediaId: null,
                coverAlt: '',
                coverCaption: '',
              });
            }}
          >
            Снять обложку
          </button>
          <details>
            <summary>Описание и подпись</summary>
            <label>
              Описание обложки
              <input
                value={coverAlt}
                onChange={(event) => {
                  change({ coverAlt: event.target.value });
                }}
              />
            </label>
            <label>
              Подпись обложки
              <input
                value={coverCaption}
                onChange={(event) => {
                  change({ coverCaption: event.target.value });
                }}
              />
            </label>
          </details>
        </>
      )}
      <label>
        Анонс
        <textarea
          rows={4}
          maxLength={1000}
          value={summary}
          onChange={(event) => {
            change({ summary: event.target.value });
          }}
        />
      </label>
      <small>{summary.length} / 1000</small>
      <button
        type="button"
        disabled={!bodyMarkdown.trim()}
        onClick={fill}
      >
        Из первого абзаца
      </button>
      {message && <p role="status">{message}</p>}
      {picker && (
        <CoverPicker
          deny={deny}
          close={() => {
            setPicker(false);
          }}
          choose={(id) => {
            if (id !== coverMediaId) {
              change({ coverMediaId: id, coverAlt: '', coverCaption: '' });
            }
            setPicker(false);
          }}
        />
      )}
    </div>
  );
}
/** @param {{deny:()=>void,close:()=>void,choose:(id:string)=>void}} props */
function CoverPicker({ deny, close, choose }) {
  const ref = useRef(/** @type {HTMLDialogElement|null} */ (null));
  useLayoutEffect(() => {
    const dialog = ref.current;
    dialog?.showModal();
    return () => {
      dialog?.close();
    };
  }, []);
  return (
    <dialog
      ref={ref}
      className="md-dialog"
      aria-label="Обложка новости"
      onCancel={close}
    >
      <button
        type="button"
        className="plain"
        onClick={close}
      >
        Закрыть
      </button>
      <MediaPicker
        deny={deny}
        onChoose={(asset) => {
          choose(asset.id);
        }}
      />
    </dialog>
  );
}
