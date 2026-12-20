import { useLayoutEffect, useRef, useState } from 'react';
import { FormatToolbar } from './FormatToolbar.jsx';
import { EditorIcon } from './EditorIcon.jsx';
import { undo, redo, undoDepth, redoDepth } from '@codemirror/commands';
import { MediaDialog, MediaPicker } from '../media/index.js';
import { insertPhoto, replaceArticle, splitArticle } from './commands.js';
import { createEditor, mode, sourceMode, visualMode } from './editor.js';
import './markdown.css';

/** @typedef {import('@codemirror/view').EditorView} View */
/** @typedef {import('../media/index.js').MediaAsset} Asset */
/** @typedef {{children?:import("react").ReactNode,preview?:import("react").ReactNode,download?:import("react").ReactNode,properties?:import("react").ReactNode,hint?:import("react").ReactNode,initialText?:string,deny:()=>void,onChange:(text:string)=>void,onTitle?:(title:string)=>void}} Props */

/** @param {Props} props */
export function MarkdownEditor({
  children,
  preview,
  download,
  properties,
  hint,
  initialText = '',
  deny,
  onChange,
  onTitle,
}) {
  const host = useRef(/** @type {HTMLDivElement|null} */ (null));
  const editor = useRef(/** @type {View|null} */ (null));
  const callbacks = useRef({ deny, onChange });
  const [history, setHistory] = useState({ undo: false, redo: false });
  const [toolbar, setToolbar] = useState(
    /** @type {{view:View,keyboard:boolean}|null} */ (null),
  );
  const [source, setSource] = useState(false);
  const [picker, setPicker] = useState(/** @type {boolean|Asset} */ (false));
  const [upload, setUpload] = useState(/** @type {File|null} */ (null));
  const [error, setError] = useState('');
  const file = useRef(/** @type {HTMLInputElement|null} */ (null));
  useLayoutEffect(() => {
    callbacks.current = { deny, onChange };
  }, [deny, onChange]);
  useLayoutEffect(() => {
    if (!host.current) {
      return;
    }
    const view = createEditor(
      host.current,
      initialText,
      (text) => {
        callbacks.current.onChange(text);
      },
      () => {
        callbacks.current.deny();
      },
      (update) => {
        if (update.docChanged) {
          setHistory({
            undo: undoDepth(update.state) > 0,
            redo: redoDepth(update.state) > 0,
          });
        }
        if (update.selectionSet || update.docChanged) {
          const selected = !update.state.selection.main.empty;
          if (selected && update.view.hasFocus) {
            setToolbar({ view: update.view, keyboard: false });
          } else {
            setToolbar(null);
          }
        }
      },
    );
    editor.current = view;
    return () => {
      view.destroy();
      editor.current = null;
    };
  }, [initialText]);

  /** @param {(v:View)=>void} action */
  function run(action) {
    const view = editor.current;
    if (view) {
      action(view);
      view.focus();
    }
  }
  function format() {
    const view = editor.current;
    if (view) {
      view.focus();
      view.dispatch({ scrollIntoView: true });
      setToolbar({ view, keyboard: true });
    }
  }
  /** @param {boolean} next */
  function switchMode(next) {
    setSource(next);
    run((v) => {
      let extension;
      if (next) {
        extension = sourceMode;
      } else {
        extension = visualMode(() => {
          callbacks.current.deny();
        });
      }
      v.dispatch({ effects: mode.reconfigure(extension) });
    });
  }
  /** @param {File} input */
  async function load(input) {
    const view = editor.current;
    if (!view) {
      return;
    }
    setError('');
    if (input.size > 410000) {
      setError('Слишком большой файл Markdown.');
      return;
    }
    try {
      const raw = await input.text();
      if (view !== editor.current) {
        return;
      }
      let article;
      if (onTitle) {
        article = splitArticle(raw);
      } else {
        article = { body: raw.replace(/\r\n?/g, '\n'), title: '' };
      }
      const { body, title } = article;
      if (!body.trim() && !title) {
        setError('В файле нет текста.');
        return;
      }
      if (body.length > 100000 || title.length > 200) {
        setError('Лимит заголовка 200 символов, текста статьи 100 000.');
        return;
      }
      if (
        !window.confirm(
          'Заменить текст статьи содержимым файла?' +
            (title ? ' Заголовок также изменится.' : ''),
        )
      ) {
        return;
      }
      replaceArticle(view, body);
      if (title) {
        onTitle?.(title);
      }
      view.focus();
    } catch {
      setError('Не удалось прочитать файл Markdown.');
    }
  }
  return (
    <div className="md-editor">
      <div
        className="md-sidebar"
        role="group"
        aria-label="Инструменты редактора"
      >
        <div className="md-tools">
          <div className="md-actions-head">
            <span>Статья</span>
            <button
              type="button"
              title="Отменить (Ctrl+Z)"
              aria-label="Отменить"
              disabled={!history.undo}
              onClick={() => {
                run(undo);
              }}
            >
              <EditorIcon name="undo" />
            </button>
            <button
              type="button"
              title="Повторить (Ctrl+Y)"
              aria-label="Повторить"
              disabled={!history.redo}
              onClick={() => {
                run(redo);
              }}
            >
              <EditorIcon name="redo" />
            </button>
          </div>
          <div className="md-modes">
            <button
              type="button"
              aria-pressed={!source}
              onClick={() => {
                switchMode(false);
              }}
            >
              Редактор
            </button>
            <button
              type="button"
              aria-pressed={source}
              onClick={() => {
                switchMode(true);
              }}
            >
              Исходник
            </button>
          </div>
          {preview}
          <div className="md-insert">
            <button
              type="button"
              onClick={format}
              title="Форматирование (Alt+F10)"
              aria-keyshortcuts="Alt+F10"
            >
              <EditorIcon name="text" />
              Форматирование
            </button>
            <button
              type="button"
              onClick={() => {
                setPicker(true);
              }}
            >
              <EditorIcon name="photo" />
              Вставить фото
            </button>
          </div>
          {properties}
          <details className="md-files">
            <summary>
              Импорт и экспорт
              <EditorIcon name="chevron" />
            </summary>
            <button
              type="button"
              onClick={() => {
                file.current?.click();
              }}
            >
              <EditorIcon name="import" />
              Импорт .md
            </button>
            <input
              hidden
              ref={file}
              type="file"
              accept=".md,.markdown,text/markdown"
              onChange={(event) => {
                const selected = event.target.files?.[0];
                event.target.value = '';
                if (selected) {
                  void load(selected);
                }
              }}
            />
            {download}
          </details>
          {error && <p role="alert">{error}</p>}
        </div>
        {hint}
      </div>
      <div className="md-document">
        {children}
        <div
          className={source ? 'md-source' : 'md-live'}
          ref={host}
          onKeyDownCapture={(event) => {
            if (event.altKey && event.key === 'F10') {
              event.preventDefault();
              format();
            }
            if (event.key === 'Escape' && toolbar) {
              event.preventDefault();
              setToolbar(null);
            }
          }}
          onBlur={(event) => {
            if (!event.relatedTarget?.closest('.md-floating')) {
              setToolbar(null);
            }
          }}
          onPasteCapture={(event) => {
            const image = event.clipboardData.files[0];
            if (image?.type.startsWith('image/')) {
              event.preventDefault();
              event.stopPropagation();
              setUpload(image);
            }
          }}
          onDragOverCapture={(event) => {
            if (event.dataTransfer.types.includes('Files')) {
              event.preventDefault();
            }
          }}
          onDropCapture={(event) => {
            const image = event.dataTransfer.files[0];
            if (!image) {
              return;
            }
            event.preventDefault();
            event.stopPropagation();
            const view = editor.current;
            const anchor = view?.posAtCoords({
              x: event.clientX,
              y: event.clientY,
            });
            if (anchor != null) {
              view?.dispatch({ selection: { anchor } });
            }
            setUpload(image);
          }}
        />
      </div>
      {toolbar && (
        <FormatToolbar
          {...toolbar}
          close={() => {
            setToolbar(null);
          }}
        />
      )}
      {upload && (
        <MediaDialog
          initialFile={upload}
          deny={deny}
          cancel={() => {
            setUpload(null);
          }}
          onUploaded={(asset) => {
            setUpload(null);
            setPicker(asset);
          }}
        />
      )}
      {picker && (
        <PhotoDialog
          initialAsset={picker === true ? null : picker}
          deny={deny}
          close={() => {
            setPicker(false);
            editor.current?.focus();
          }}
          insert={(asset, alt, caption) => {
            run((v) => {
              insertPhoto(v, asset.url, alt, caption);
            });
          }}
        />
      )}
    </div>
  );
}

/** @param {{initialAsset:Asset|null,deny:()=>void,close:()=>void,insert:(asset:Asset,alt:string,caption:string)=>void}} props */
function PhotoDialog({ initialAsset, deny, close, insert }) {
  const ref = useRef(/** @type {HTMLDialogElement|null} */ (null));
  const [asset, setAsset] = useState(initialAsset);
  const [alt, setAlt] = useState('');
  const [caption, setCaption] = useState('');
  useLayoutEffect(() => {
    const node = ref.current;
    node?.showModal();
    return () => {
      node?.close();
    };
  }, []);

  function renderPhotoForm() {
    if (asset) {
      return (
        <div className="md-fields">
          <h2>{asset.fileName}</h2>
          <label>
            Описание изображения
            <input
              value={alt}
              onChange={(e) => {
                setAlt(e.target.value);
              }}
            />
          </label>
          <label>
            Подпись
            <input
              value={caption}
              onChange={(e) => {
                setCaption(e.target.value);
              }}
            />
          </label>
          <button
            type="button"
            className="plain"
            onClick={() => {
              setAsset(null);
            }}
          >
            Выбрать другое
          </button>
          <button
            type="button"
            className="plain"
            onClick={() => {
              insert(asset, alt, caption);
              close();
            }}
          >
            Вставить фото
          </button>
        </div>
      );
    }

    return (
      <MediaPicker
        deny={deny}
        onChoose={setAsset}
      />
    );
  }

  return (
    <dialog
      ref={ref}
      className="md-dialog"
      aria-label="Вставка фото"
      onCancel={close}
    >
      <button
        className="plain"
        type="button"
        onClick={close}
      >
        Закрыть
      </button>
      {renderPhotoForm()}
    </dialog>
  );
}
