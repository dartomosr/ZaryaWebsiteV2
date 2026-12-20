import { lazy, Suspense, useLayoutEffect, useState } from 'react';
import { MarkdownEditor, EditorIcon } from '../../shared/markdown/index.js';

const Preview = lazy(() => import('./NewsPreview.jsx'));
/** @param {import('@zarya/ui').StaffContext & {unsavedRef:import('react').RefObject<boolean>}} access */
export function NewsPage({ deny, unsavedRef }) {
  const [preview, setPreview] = useState(false);
  const [title, setTitle] = useState('');
  const [body, setBody] = useState('');
  const [saved, setSaved] = useState('');
  const content = (title ? '# ' + title + '\n\n' : '') + body;
  const dirty = content !== saved;
  useLayoutEffect(() => {
    if (!dirty) {
      return;
    }
    /** @param {BeforeUnloadEvent} e */
    function warn(e) {
      e.preventDefault();
      e.returnValue = true;
    }
    unsavedRef.current = true;
    window.addEventListener('beforeunload', warn);
    return () => {
      unsavedRef.current = false;
      window.removeEventListener('beforeunload', warn);
    };
  }, [dirty, unsavedRef]);
  function download() {
    const link = document.createElement('a');
    link.href = URL.createObjectURL(
      new Blob([content], { type: 'text/markdown;charset=utf-8' }),
    );
    link.download = 'news.md';
    link.click();
    setTimeout(() => URL.revokeObjectURL(link.href), 1000);
    setSaved(content);
  }
  return (
    <section className="md-news">
      <div className="title">
        <h1>Новости</h1>
      </div>
      <MarkdownEditor
        deny={deny}
        onTitle={setTitle}
        onChange={setBody}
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
            disabled={!content.trim()}
            onClick={() => setPreview(true)}
          >
            <EditorIcon name="eye" />
            Предпросмотр
          </button>
        }
        hint={<p>Перед выходом скачайте статью в .md.</p>}
      >
        <label className="md-title">
          Заголовок
          <input
            maxLength={200}
            value={title}
            onChange={(event) => setTitle(event.target.value)}
          />
        </label>
      </MarkdownEditor>
      {preview && (
        <Suspense fallback={<p role="status">Загрузка предпросмотра…</p>}>
          <Preview
            title={title}
            body={body}
            deny={deny}
            close={() => setPreview(false)}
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
