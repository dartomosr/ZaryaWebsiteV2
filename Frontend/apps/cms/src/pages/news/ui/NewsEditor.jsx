// Модуль NewsEditor.jsx — операции раздела ui.
import { lazy, Suspense, useState } from 'react';
import { MarkdownEditor, EditorIcon } from '../../../shared/markdown/index.js';
import { Schedule } from '../../../shared/Schedule.jsx';
import { PublicationActions } from '../../../shared/PublicationActions.jsx';
import { PublishButton } from '../../../shared/PublishButton.jsx';
import { statuses } from '../api/news.js';
import { useNewsEditor } from '../model/useNewsEditor.js';
import { NewsProperties } from './NewsProperties.jsx';
const Preview = lazy(() => import('../NewsPreview.jsx'));
// NewsEditor — отображает форму редактирования новости.
// Вход: props — параметры компонента.
// Результат: разметка React для NewsEditor.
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
    schedule,
    editorStart,
    stateActions,
    notice,
    error,
    item,
  } = useNewsEditor(props);
  const site =
    import.meta.env.VITE_WEB_URL ||
    (import.meta.env.DEV ? 'http://127.0.0.1:5173/' : '/');

  const [preview, setPreview] = useState(false);
  const { title, bodyMarkdown: body } = form;
  const content = (title ? '# ' + title + '\n\n' : '') + body;
  // download — инициирует скачивание файла.
  // Вход: нет параметров.
  // Результат: без возвращаемого значения.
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
    <section
      inert={stateActions.changing}
      className="md-news"
    >
      <div className="title">
        <a href="#news">← Все новости</a>
        <span>
          {statuses[item?.status ?? 'draft']}
          {item?.published && item.draft ? ' · Есть правки' : ''}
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
      {item?.status !== 'scheduled' && (
        <MarkdownEditor
          deny={props.deny}
          initialText={editorStart.bodyMarkdown}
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
              <PublishButton
                kind="news"
                title={title}
                published={item?.status === 'published'}
                returning={item?.status === 'unpublished'}
                coverId={form.coverMediaId}
                deny={props.deny}
                canPublish={canPublish}
                publish={publish}
              />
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
      )}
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
