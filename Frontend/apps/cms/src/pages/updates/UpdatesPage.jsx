import { useLayoutEffect, useState } from 'react';
import { MarkdownEditor } from '../../shared/markdown/index.js';
import { PickerDialog, Preview } from '../../shared/media/index.js';
import {
  emptyUpdate,
  issues,
  sections,
  titles,
  limit,
  filled,
} from './model.js';
import { UpdatePreview } from './UpdatePreview.jsx';
import './updates.css';

/** @param {{deny:()=>void,unsavedRef:import('react').RefObject<boolean>}} props */
export default function UpdatesPage({ deny, unsavedRef }) {
  const [form, setForm] = useState(emptyUpdate);
  const [picker, setPicker] = useState(false);
  const [preview, setPreview] = useState(false);
  const errors = issues(form);
  const count = filled(form).length;
  const dirty = Boolean(
    form.version ||
    form.title ||
    form.summary ||
    form.releaseDate ||
    form.coverMediaId ||
    Object.values(form.sections).some(Boolean),
  );
  useLayoutEffect(() => {
    if (!dirty) {
      return;
    }
    /** @param {BeforeUnloadEvent} event */
    function warn(event) {
      event.preventDefault();
      event.returnValue = true;
    }
    unsavedRef.current = true;
    window.addEventListener('beforeunload', warn);
    return () => {
      unsavedRef.current = false;
      window.removeEventListener('beforeunload', warn);
    };
  }, [dirty, unsavedRef]);
  /** @param {Partial<typeof form>} patch */
  function change(patch) {
    setForm((current) => ({ ...current, ...patch }));
  }

  return (
    <section className="md-news update-editor">
      <div className="title">
        <h1>Новое обновление</h1>
        <span>Без сохранения</span>
      </div>
      <MarkdownEditor
        deny={deny}
        sections={titles}
        onChange={(text, index) => {
          const { key } = sections[index];
          setForm((current) => ({
            ...current,
            sections: { ...current.sections, [key]: text },
          }));
        }}
        renderSection={(index, field) => {
          const { key, title } = sections[index];
          const text = form.sections[key] ?? '';
          return (
            <details
              key={key}
              open
              className="update-section"
            >
              <summary>
                <span>{title}</span>
                <small className={text.length > limit ? 'over-limit' : ''}>
                  {text.trim()
                    ? text.length.toLocaleString('ru-RU') + ' / 30 000'
                    : 'Пусто'}
                </small>
              </summary>
              {field}
            </details>
          );
        }}
        preview={
          <button
            type="button"
            onClick={() => setPreview(true)}
          >
            Предпросмотр
          </button>
        }
        properties={
          <div className="news-properties">
            <strong>Обложка</strong>
            <button
              type="button"
              className="news-cover"
              onClick={() => setPicker(true)}
            >
              {form.coverMediaId && (
                <Preview
                  id={form.coverMediaId}
                  deny={deny}
                />
              )}
              {form.coverMediaId ? (
                'Заменить фото'
              ) : (
                <span className="media-add">Выбрать фото</span>
              )}
            </button>
            {form.coverMediaId && (
              <button
                type="button"
                onClick={() => change({ coverMediaId: null })}
              >
                Снять обложку
              </button>
            )}
            <label>
              Дата выхода
              <input
                type="date"
                value={form.releaseDate}
                onChange={(event) =>
                  change({ releaseDate: event.target.value })
                }
              />
            </label>
          </div>
        }
        hint={
          <div
            className="update-status"
            role="status"
          >
            <strong>Заполнено разделов {count} из 4</strong>
            {errors.map((error) => (
              <p key={error}>{error}</p>
            ))}
          </div>
        }
      >
        <div className="update-fields">
          <label className="md-title">
            Версия
            <input
              required
              maxLength={80}
              value={form.version}
              onChange={(event) => change({ version: event.target.value })}
            />
          </label>
          <label className="md-title">
            Название обновления
            <input
              required
              maxLength={200}
              value={form.title}
              onChange={(event) => change({ title: event.target.value })}
            />
          </label>
          <label>
            Краткое описание
            <textarea
              required
              rows={2}
              maxLength={1000}
              value={form.summary}
              onChange={(event) => change({ summary: event.target.value })}
            />
          </label>
        </div>
      </MarkdownEditor>
      {picker && (
        <PickerDialog
          label="Обложка обновления"
          deny={deny}
          close={() => setPicker(false)}
          choose={({ id }) => change({ coverMediaId: id })}
        />
      )}
      {preview && (
        <UpdatePreview
          form={form}
          deny={deny}
          close={() => setPreview(false)}
        />
      )}
    </section>
  );
}
