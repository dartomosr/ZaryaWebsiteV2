// Модуль MediaPicker.jsx — операции раздела ui.
import { useState } from 'react';
import { StaffIcon } from '@zarya/ui';
import { formats } from '../api/media.js';
import { useMedia } from '../model/useMedia.js';
import { MediaDetails } from './MediaDetails.jsx';
import { MediaDialog } from './MediaDialog.jsx';
import { Preview } from './Preview.jsx';
import './media.css';

// MediaPicker — отображает выбор файла из медиатеки.
// Вход: deny; onChoose; onClose — закрытие окна.
// Результат: разметка React для MediaPicker.
/** @param {{deny:()=>void,onClose?:()=>void,onChoose?:(asset:import('../api/media.js').MediaAsset)=>void}} props */
export function MediaPicker({ deny, onChoose, onClose }) {
  const [upload, setUpload] = useState(false);
  const {
    page,
    search,
    setSearch,
    format,
    setFormat,
    select,
    notice,
    clearNotice,
    data,
    error,
    retry,
    filtered,
    active,
    navigate,
    onUploaded,
    onDeleted,
  } = useMedia(deny);

  // renderPickerHeading — формирует разметку Picker Heading.
  // Вход: нет параметров.
  // Результат: результат операции renderPickerHeading.
  function renderPickerHeading() {
    if (onChoose) {
      return <h2 className="poster">Выбор изображения</h2>;
    }

    return (
      <h1>
        Медиатека
        {data && (
          <span
            className="count"
            aria-label="На странице"
          >
            {data.items.length}
          </span>
        )}
      </h1>
    );
  }

  return (
    <div className="media-library">
      <div className="title">
        {renderPickerHeading()}
        <button
          type="button"
          className="primary media-add"
          onClick={() => {
            setUpload(true);
          }}
        >
          Загрузить
        </button>
      </div>
      <div className="media-content">
        {notice && (
          <p
            role="status"
            className="feedback"
          >
            {notice}
          </p>
        )}
        {error && (
          <div role="alert">
            {error}{' '}
            <button
              type="button"
              className="plain"
              onClick={retry}
            >
              Повторить
            </button>
          </div>
        )}
        {!data && !error && <p role="status">Загружаем медиатеку…</p>}
        {data && (
          <>
            <div className="filters">
              <label className="search">
                <StaffIcon name="search" />
                <input
                  type="search"
                  aria-label="Имя файла на странице"
                  placeholder="Имя файла на странице"
                  value={search}
                  onChange={(event) => {
                    setSearch(event.target.value);
                    clearNotice();
                  }}
                />
              </label>
              <div
                className="sort"
                role="group"
                aria-label="Формат на странице"
              >
                {Object.entries({ '': 'Все', ...formats }).map(
                  ([type, label]) => {
                    return (
                      <button
                        type="button"
                        key={type}
                        aria-pressed={type === format}
                        onClick={() => {
                          setFormat(type);
                          clearNotice();
                        }}
                      >
                        {label}
                      </button>
                    );
                  },
                )}
              </div>
            </div>
            <div className="split media-split">
              <div>
                {filtered.length === 0 && (
                  <p>
                    {data.items.length
                      ? 'На странице нет подходящих файлов.'
                      : 'Изображений нет.'}
                  </p>
                )}
                <div className="media-grid">
                  {filtered.map((item) => {
                    return (
                      <button
                        type="button"
                        className="media-tile"
                        key={item.id}
                        title={item.fileName}
                        aria-pressed={item.id === active?.id}
                        aria-label={item.fileName}
                        onClick={() => {
                          select(item.id);
                          clearNotice();
                        }}
                      >
                        <span className="media-thumb">
                          <Preview
                            id={item.id}
                            deny={deny}
                          />
                        </span>
                        <span className="media-caption">
                          <b>{item.fileName}</b>
                          {item.id === active?.id && (
                            <span aria-hidden="true">✓</span>
                          )}
                        </span>
                      </button>
                    );
                  })}
                </div>
                <div className="footer">
                  <span>
                    Показано {filtered.length} из {data.items.length} на
                    странице
                  </span>
                  <div className="page">
                    {page > 1 && (
                      <button
                        type="button"
                        className="plain"
                        onClick={() => {
                          navigate(page - 1);
                        }}
                      >
                        Назад
                      </button>
                    )}
                    Страница <b>{page}</b>
                    {data.nextPage && (
                      <button
                        type="button"
                        className="plain"
                        onClick={() => {
                          navigate(data.nextPage ?? page);
                        }}
                      >
                        Далее
                      </button>
                    )}
                  </div>
                </div>
              </div>
              {active && (
                <MediaDetails
                  key={active.id}
                  asset={active}
                  deny={deny}
                  selecting={Boolean(onChoose)}
                  onDeleted={onDeleted}
                />
              )}
            </div>
          </>
        )}
      </div>
      {onChoose && (
        <div className="media-confirm">
          {active && <span title={active.fileName}>{active.fileName}</span>}
          {onClose && (
            <button
              type="button"
              className="plain"
              onClick={onClose}
            >
              Отмена
            </button>
          )}
          <button
            type="button"
            className="primary"
            disabled={!active}
            onClick={() => {
              if (active) {
                onChoose(active);
              }
            }}
          >
            Выбрать изображение
          </button>
        </div>
      )}
      {upload && (
        <MediaDialog
          deny={deny}
          cancel={() => {
            setUpload(false);
          }}
          onUploaded={(asset) => {
            setUpload(false);
            onUploaded(asset);
          }}
        />
      )}
    </div>
  );
}
