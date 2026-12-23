// Модуль UpdatesPage.jsx — операции раздела updates.
import { useMemo, useState } from 'react';
import { MarkdownEditor } from '../../shared/markdown/index.js';
import { PickerDialog, Preview } from '../../shared/media/index.js';
import {
  fields,
  equal,
  hasEdits,
  issues,
  sections,
  titles,
  limit,
  filled,
} from './model.js';
import { UpdatePreview } from './UpdatePreview.jsx';
import './updates.css';

import { useDraft } from '../../shared/useDraft.js';
import { Schedule } from '../../shared/Schedule.jsx';
import { PublicationActions } from '../../shared/PublicationActions.jsx';
import { PublishButton } from '../../shared/PublishButton.jsx';
import { usePublication } from '../../shared/usePublication.js';
import {
  scheduleUpdate,
  changeUpdateState,
  publishUpdate,
  getUpdate,
  saveUpdate,
  statuses,
} from './api.js';
import { UpdatesList } from './UpdatesList.jsx';
import { useDirectory } from '../../shared/useDirectory.js';
// UpdatesPage — отображает страницу обновлений.
// Вход: route; controls.
// Результат: разметка React для UpdatesPage.
/** @typedef {import('../../shared/useDraft.js').Controls} Controls */
/** @param {Controls & {route:string}} props */
export default function UpdatesPage({ route, ...controls }) {
  if (route === 'updates') {
    return <UpdatesList deny={controls.deny} />;
  }
  if (route === 'updates/new') {
    return <UpdateEditor {...controls} />;
  }
  let id;
  try {
    id = decodeURIComponent(route.slice('updates/'.length));
  } catch {
    return <p role="alert">Некорректный адрес обновления.</p>;
  }
  return (
    <Existing
      id={id}
      {...controls}
    />
  );
}
// Existing — отображает ранее сохранённую запись.
// Вход: id — ключ записи; controls.
// Результат: разметка React для Existing.
/** @param {Controls & {id:string}} props */
function Existing({ id, ...controls }) {
  const { data, error, retry } = useDirectory(getUpdate, id, controls.deny);
  if (data) {
    return (
      <UpdateEditor
        {...controls}
        initial={data}
      />
    );
  }
  return (
    <>
      <a href="#updates">← Все обновления</a>
      {error ? (
        <p role="alert">
          {error}{' '}
          <button
            type="button"
            className="plain"
            onClick={retry}
          >
            Повторить
          </button>
        </p>
      ) : (
        <p role="status">Загрузка обновления…</p>
      )}
    </>
  );
}
// UpdateEditor — отображает редактор выпуска.
// Вход: props — параметры компонента.
// Результат: разметка React для UpdateEditor.
/** @param {Controls & {initial?:Awaited<ReturnType<typeof getUpdate>>}} props */
function UpdateEditor(props) {
  const { deny } = props;
  const site =
    import.meta.env.VITE_WEB_URL ||
    (import.meta.env.DEV ? 'http://127.0.0.1:5173/' : '/');
  const publication = usePublication(
    getUpdate,
    publishUpdate,
    (latest, previous) => {
      const draft = fields(previous);
      // В публичной версии разделы из одних пробелов отсутствуют.
      const sections = Object.fromEntries(
        filled(draft).map(({ key }) => [key, draft.sections[key]]),
      );
      return equal(fields(latest), { ...draft, sections });
    },
  );
  const {
    publish,
    canPublish,
    schedule,
    editorStart,
    stateActions,
    form,
    change,
    save,
    canSave,
    notice,
    error,
    item,
  } = useDraft(props, {
    fields,
    equal,
    save: saveUpdate,
    get: getUpdate,
    schedule: scheduleUpdate,
    changeState: changeUpdateState,
    // ready — проверяет готовность к операции.
    // Вход: form — значения формы.
    // Результат: результат операции ready.
    publication: { ...publication, ready: (form) => !issues(form).length },
    conflict:
      'Обновление изменено в другой вкладке. Скопируйте свои правки и откройте выпуск заново.',
    // valid — проверяет допустимость переданных данных.
    // Вход: form — значения формы.
    // Результат: результат операции valid.
    valid: (form) =>
      sections.every(({ key }) => (form.sections[key]?.length ?? 0) <= limit),
    // hasContent — проверяет наличие содержимое материала.
    // Вход: form — значения формы.
    // Результат: результат операции hasContent.
    hasContent: (form) =>
      Boolean(
        form.version.trim() ||
        form.title.trim() ||
        form.summary.trim() ||
        form.releaseDate ||
        form.coverMediaId ||
        filled(form).length,
      ),
  });
  const initialText = useMemo(
    () => sections.map(({ key }) => editorStart.sections[key] ?? ''),
    [editorStart],
  );
  const [picker, setPicker] = useState(false);
  const [preview, setPreview] = useState(false);
  const errors = issues(form);
  const count = filled(form).length;
  return (
    <section
      inert={stateActions.changing}
      className="md-news update-editor"
    >
      <div className="title">
        <a href="#updates">← Все обновления</a>
        <h1>{item ? 'Редактирование обновления' : 'Новое обновление'}</h1>
        <span>
          {statuses[item?.status ?? 'draft']}
          {item && hasEdits(item) ? ' · Есть правки' : ''}
        </span>
        <span role="status">{notice}</span>
        {(!item || item.status === 'draft' || item.status === 'scheduled') && (
          <Schedule
            title={form.title}
            time={item?.scheduledAt}
            ready={canPublish}
            busy={stateActions.busy}
            schedule={schedule}
            preview={() => setPreview(true)}
          />
        )}
        {item?.status === 'published' && item.published && (
          <PublicationActions
            {...stateActions}
            title={item.published.title}
            hasDraft={Boolean(item.draft)}
          />
        )}
        {item?.status === 'published' && item.published && (
          <a
            href={
              site.replace(/\/?$/, '/') +
              'updates/' +
              encodeURIComponent(item.id)
            }
            target="_blank"
            rel="noopener noreferrer"
          >
            Открыть на сайте ↗
          </a>
        )}
      </div>
      {error && <p role="alert">{error}</p>}
      {item?.status !== 'scheduled' && (
        <MarkdownEditor
          initialText={initialText}
          deny={deny}
          sections={titles}
          onChange={(text, index) => {
            const { key } = sections[index];
            change((current) => ({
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
              <button
                type="button"
                className="news-save"
                disabled={!canSave}
                onClick={save}
              >
                Сохранить черновик
              </button>
              <PublishButton
                kind="update"
                title={form.version + ' · ' + form.title}
                published={item?.status === 'published'}
                returning={item?.status === 'unpublished'}
                coverId={form.coverMediaId}
                deny={props.deny}
                canPublish={canPublish}
                publish={publish}
              />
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
      )}
      {picker && (
        <PickerDialog
          label="Обложка обновления"
          deny={deny}
          close={() => setPicker(false)}
          choose={({ id }) => {
            change({ coverMediaId: id });
            setPicker(false);
          }}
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
