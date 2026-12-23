// Модуль MediaDetails.jsx — операции раздела ui.
import { useState } from 'react';
import { StaffIcon } from '@zarya/ui';
import { useDirectory } from '../../useDirectory.js';
import { formats, kinds, scopes, listReferences } from '../api/media.js';
import { MediaDialog } from './MediaDialog.jsx';
import { Preview, MediaPreview } from './Preview.jsx';

/** @typedef {import('../api/media.js').MediaAsset} MediaAsset */
const date = new Intl.DateTimeFormat('ru-RU');
const size = new Intl.NumberFormat('ru-RU', { maximumFractionDigits: 1 });

// MediaDetails — отображает свойства медиафайла.
// Вход: asset; deny; selecting; onDeleted.
// Результат: разметка React для MediaDetails.
/** @param {{asset:MediaAsset,deny:()=>void,selecting:boolean,onDeleted:()=>void}} props */
export function MediaDetails({ asset, deny, selecting, onDeleted }) {
  const { data, error, retry } = useDirectory(listReferences, asset.id, deny);
  const [confirm, setConfirm] = useState(false);
  const [conflict, setConflict] = useState(false);
  const [copied, setCopied] = useState('');
  // copy — копирует выбранные данные.
  // Вход: нет параметров.
  // Результат: Promise — без возвращаемого значения.
  async function copy() {
    try {
      await navigator.clipboard.writeText(asset.url);
      setCopied('Ссылка скопирована');
    } catch {
      setCopied('Скопируйте адрес вручную');
    }
  }
  const bytes = asset.sizeBytes;

  // renderMediaActions — формирует разметку медиатеку Actions.
  // Вход: нет параметров.
  // Результат: результат операции renderMediaActions.
  function renderMediaActions() {
    return (
      <>
        <button
          type="button"
          className="outline"
          onClick={copy}
        >
          Копировать ссылку
        </button>
        {data?.length === 0 && !conflict && (
          <button
            type="button"
            className="plain danger"
            onClick={() => {
              setConfirm(true);
            }}
          >
            Удалить
          </button>
        )}
        {copied && (
          <div className="media-copy">
            <p role="status">{copied}</p>
            <input
              aria-label="Постоянная ссылка"
              readOnly
              value={asset.url}
              onFocus={(event) => {
                event.target.select();
              }}
            />
            <small>Публичная ссылка работает после публикации.</small>
          </div>
        )}
      </>
    );
  }

  return (
    <section
      className="detail media-details"
      aria-label="Сведения об изображении"
    >
      <h2 className="kicker">
        Изображение <StaffIcon name="media" />
      </h2>
      <MediaPreview>
        {' '}
        <Preview
          id={asset.id}
          deny={deny}
          large
        />
      </MediaPreview>
      <h3>{asset.fileName}</h3>
      <div className="props">
        <div>
          <span>Формат</span>
          <b>{formats[asset.mimeType]}</b>
        </div>
        <div>
          <span>Размер</span>
          <b title={bytes + ' байт'}>
            {bytes < 1024 ? bytes + ' Б' : size.format(bytes / 1024) + ' КБ'}
          </b>
        </div>
        <div>
          <span>Загружено</span>
          <b>{date.format(new Date(asset.createdAt))}</b>
        </div>
      </div>
      <div className="media-usage">
        <b>Использование {data && '· ' + data.length}</b>
        {conflict && (
          <p role="alert">Файл уже используется. Удаление отменено.</p>
        )}
        {error && (
          <p role="alert">
            Не удалось проверить связи.{' '}
            <button
              type="button"
              className="plain"
              onClick={retry}
            >
              Повторить
            </button>
          </p>
        )}
        {!data && !error && <small>Проверяем связи…</small>}
        {data?.length === 0 && <small>Связей с материалами нет.</small>}
        {data && data.length > 0 && (
          <ul>
            {data.map(({ kind, scope, resourceId, title }, index) => {
              return (
                <li key={index}>
                  <small>
                    {kinds[kind]} · {scopes[scope]}
                  </small>
                  {title || 'Без названия'} <small>#{resourceId}</small>
                </li>
              );
            })}
          </ul>
        )}
      </div>
      {!selecting && <div className="actions">{renderMediaActions()}</div>}
      {confirm && (
        <MediaDialog
          target={asset}
          deny={deny}
          cancel={() => {
            setConfirm(false);
          }}
          onDeleted={onDeleted}
          onConflict={() => {
            setConfirm(false);
            setConflict(true);
            retry();
          }}
        />
      )}
    </section>
  );
}
