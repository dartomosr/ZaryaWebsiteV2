import { lazy, Suspense, useState } from 'react';
import { MarkdownEditor, EditorIcon } from '../../../shared/markdown/index.js';
import { fields } from '../model/newsDraft.js';
import { statuses } from '../api/news.js';
import { useNewsEditor } from '../model/useNewsEditor.js';
import { NewsProperties } from './NewsProperties.jsx';
const Preview = lazy(() => import('../NewsPreview.jsx'));
/** @param {import('../model/useNewsEditor.js').EditorProps} props */
export function NewsEditor(props) {
  const { form, change, save, canSave, notice, error, item } =
    useNewsEditor(props);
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
          <button
            className="primary news-save"
            disabled={!canSave}
            type="button"
            aria-keyshortcuts="Control+s"
            title="Ctrl+S"
            onClick={save}
          >
            Сохранить черновик
          </button>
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
