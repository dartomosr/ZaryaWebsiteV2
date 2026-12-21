import { lazy, Suspense, useState, useRef } from 'react';
import { MarkdownEditor, EditorIcon } from '../../../shared/markdown/index.js';
import { Preview as Cover } from '../../../shared/media/index.js';
import { fields } from '../model/newsDraft.js';
import { statuses } from '../api/news.js';
import { useNewsEditor } from '../model/useNewsEditor.js';
import { NewsProperties } from './NewsProperties.jsx';
const Preview = lazy(() => import('../NewsPreview.jsx'));
/** @param {import('../model/useNewsEditor.js').EditorProps} props */
export function NewsEditor(props) {
  const {
    form,
    change,
    save,
    canSave,
    publish,
    missing,
    canPublish,
    notice,
    error,
    item,
  } = useNewsEditor(props);
  const [confirming, setConfirming] = useState(false);
  const dialog = useRef(/** @type {HTMLDialogElement|null} */ (null));
  const site =
    import.meta.env.VITE_WEB_URL ||
    (import.meta.env.DEV ? 'http://127.0.0.1:5173/' : '/');
  const action = item?.published ? 'Опубликовать изменения' : 'Опубликовать';
  const [preview, setPreview] = useState(false);
  const { title, bodyMarkdown: body } = form;
  const content = (title ? '# ' + title + '\n\n' : '') + body;
  function download() {
    const link = document.createElement('a');
    link.href = URL.createObjectURL(
      new Blob([content], { type: 'text/markdown;charset=utf-8' }),
    );
    link.download = 'news.md';
    link.click();
    setTimeout(() => {
      URL.revokeObjectURL(link.href);
    }, 1000);
  }
  return (
    <section className="md-news">
      <div className="title">
        <a href="#news">← Все новости</a>
        <span>
          {statuses[item?.status ?? 'draft']}
          {item?.published && item.draft ? ' · Есть правки' : ''}
        </span>
        <span role="status">{notice}</span>
        {item?.published && (
          <a
            href={
              site.replace(/\/?$/, '/') + 'news/' + encodeURIComponent(item.id)
            }
            target="_blank"
            rel="noopener noreferrer"
          >
            Открыть на сайте ↗
          </a>
        )}
      </div>
      {error && <p role="alert">{error}</p>}
      <MarkdownEditor
        deny={props.deny}
        initialText={fields(props.initial?.item).bodyMarkdown}
        onTitle={(value) => {
          change({ title: value });
        }}
        onChange={(value) => {
          change({ bodyMarkdown: value });
        }}
        download={
          <button
            type="button"
            disabled={!content}
            onClick={download}
          >
            <EditorIcon name="export" />
            Скачать .md
          </button>
        }
        preview={
          <button
            type="button"
            className="md-preview-action"
            disabled={
              !content.trim() && !form.coverMediaId && !form.summary.trim()
            }
            onClick={() => {
              setPreview(true);
            }}
          >
            <EditorIcon name="eye" />
            Предпросмотр
          </button>
        }
        properties={
          <NewsProperties
            form={form}
            change={change}
            deny={props.deny}
          />
        }
        hint={
          <div className="news-actions">
            {missing.length > 0 && (
              <p>Для публикации заполните {missing.join(', ')}.</p>
            )}
            <button
              className="news-save"
              disabled={!canSave}
              type="button"
              aria-keyshortcuts="Control+s"
              title="Ctrl+S"
              onClick={save}
            >
              Сохранить черновик
            </button>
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
          </div>
        }
      >
        <label className="md-title">
          Заголовок
          <input
            maxLength={200}
            value={title}
            onChange={(event) => {
              change({ title: event.target.value });
            }}
          />
        </label>
      </MarkdownEditor>
      <dialog
        ref={dialog}
        onClose={() => setConfirming(false)}
        className="md-dialog news-confirm"
        aria-labelledby="publication-question"
      >
        <h2 id="publication-question">
          {item?.published
            ? 'Опубликовать изменения?'
            : 'Опубликовать новость?'}
        </h2>
        {confirming && form.coverMediaId && (
          <Cover
            id={form.coverMediaId}
            deny={props.deny}
          />
        )}
        <strong>{title}</strong>
        <p>
          {item?.published
            ? 'Посетители увидят новую версию. Исходная дата публикации, комментарии и реакции сохранятся.'
            : 'Новость станет доступна всем посетителям сайта.'}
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
      </dialog>
      {preview && (
        <Suspense fallback={<p role="status">Загрузка предпросмотра…</p>}>
          <Preview
            form={form}
            id={item?.id ?? 'new'}
            deny={props.deny}
            close={() => {
              setPreview(false);
            }}
          />
        </Suspense>
      )}
      <p
        className="md-count"
        role={body.length > 100000 ? 'alert' : undefined}
      >
        {body.length} / 100 000 символов
      </p>
    </section>
  );
}
