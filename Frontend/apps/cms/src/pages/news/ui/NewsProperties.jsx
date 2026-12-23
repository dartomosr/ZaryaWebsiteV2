// Модуль NewsProperties.jsx — операции раздела ui.
import { useState } from 'react';
import { PickerDialog, Preview } from '../../../shared/media/index.js';
import { firstParagraph } from '../model/newsDraft.js';
// NewsProperties — отображает свойства новости.
// Вход: form; change; deny.
// Результат: разметка React для NewsProperties.
/** @typedef {Pick<ReturnType<typeof import('../model/useNewsEditor.js').useNewsEditor>,'form'|'change'> & {deny:()=>void}} Props */
/** @param {Props} props */
export function NewsProperties({ form, change, deny }) {
  const [picker, setPicker] = useState(false);
  const [message, setMessage] = useState('');
  const { coverMediaId, coverAlt, coverCaption, summary, bodyMarkdown } = form;
  // fill — заполняет данные формы.
  // Вход: нет параметров.
  // Результат: Promise — без возвращаемого значения.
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
        {coverMediaId ? (
          'Заменить фото'
        ) : (
          <span className="media-add">Выбрать фото</span>
        )}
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
        <PickerDialog
          label="Обложка новости"
          deny={deny}
          close={() => {
            setPicker(false);
          }}
          choose={({ id }) => {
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
