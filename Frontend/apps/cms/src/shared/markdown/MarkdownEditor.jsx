// Модуль MarkdownEditor.jsx — операции раздела markdown.
import { useLayoutEffect, useRef, useState } from 'react';
import { FormatToolbar } from './FormatToolbar.jsx';
import { EditorIcon } from './EditorIcon.jsx';
import { undo, redo, undoDepth, redoDepth } from '@codemirror/commands';
import { MediaDialog, PickerDialog } from '../media/index.js';
import { insertPhoto, replaceArticle, splitArticle } from './commands.js';
import { createEditor, mode, sourceMode, visualMode } from './editor.js';
import './markdown.css';

/** @typedef {import('@codemirror/view').EditorView} View */
/** @typedef {import('../media/index.js').MediaAsset} Asset */
/** @typedef {{children?:import("react").ReactNode,preview?:import("react").ReactNode,download?:import("react").ReactNode,properties?:import("react").ReactNode,hint?:import("react").ReactNode,initialText?:string|string[],deny:()=>void,sections?:string[],renderSection?:(index:number,field:import("react").ReactElement)=>import("react").ReactNode,onChange:(text:string,index:number)=>void,onTitle?:(title:string)=>void}} Props */

// MarkdownEditor — отображает редактор Markdown.
// Вход: sections; renderSection; children — вложенные элементы; preview — открывает предпросмотр; download; properties; hint; initialText; deny; onChange — обработка изменения; onTitle.
// Результат: разметка React для MarkdownEditor.
/** @param {Props} props */
export function MarkdownEditor({
  sections,
  renderSection,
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
  const hosts = useRef(/** @type {(HTMLDivElement|null)[]} */ ([]));
  const views = useRef(/** @type {View[]} */ ([]));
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
    views.current = hosts.current.map((host, index) => {
      if (!host) {
        throw new Error('Нет поля редактора');
      }

      const view = createEditor(
        host,
        Array.isArray(initialText) ? initialText[index] : initialText,
        (text) => {
          callbacks.current.onChange(text, index);
        },
        () => {
          callbacks.current.deny();
        },
        (update) => {
          if (editor.current !== update.view) {
            return;
          }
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
        sections?.[index],
      );
      return view;
    });
    editor.current = views.current[0];
    return () => {
      for (const view of views.current) {
        view.destroy();
      }
      views.current = [];
      editor.current = null;
    };
  }, [initialText, sections]);

  // activate — активирует выбранный элемент.
  // Вход: index — позиция элемента.
  // Результат: без возвращаемого значения.
  /** @param {number} index */
  function activate(index) {
    const view = views.current[index];
    if (view && view !== editor.current) {
      editor.current = view;
      setToolbar(null);
      setHistory({
        undo: undoDepth(view.state) > 0,
        redo: redoDepth(view.state) > 0,
      });
    }
  }
  // reveal — открывает скрытое содержимое.
  // Вход: нет параметров.
  // Результат: результат операции reveal.
  function reveal() {
    const view = editor.current;
    const details = view?.dom.closest('details');
    if (details) {
      details.open = true;
    }
    return view;
  }

  // run — запускает выбранный процесс.
  // Вход: action — выбранное действие.
  // Результат: без возвращаемого значения.
  /** @param {(v:View)=>void} action */
  function run(action) {
    const view = reveal();
    if (view) {
      action(view);
      view.focus();
    }
  }
  // format — форматирует значение для отображения.
  // Вход: нет параметров.
  // Результат: без возвращаемого значения.
  function format() {
    const view = reveal();
    if (view) {
      view.focus();
      view.dispatch({ scrollIntoView: true });
      setToolbar({ view, keyboard: true });
    }
  }
  // switchMode — переключает режим отображения.
  // Вход: next — следующий обработчик или состояние.
  // Результат: без возвращаемого значения.
  /** @param {boolean} next */
  function switchMode(next) {
    setSource(next);
    for (const v of views.current) {
      let extension;
      if (next) {
        extension = sourceMode;
      } else {
        extension = visualMode(() => {
          callbacks.current.deny();
        });
      }
      v.dispatch({ effects: mode.reconfigure(extension) });
    }
    if (!sections) {
      editor.current?.focus();
    }
  }
  // load — загружает данные для текущего представления.
  // Вход: input — входные данные.
  // Результат: Promise — без возвращаемого значения.
  /** @param {File} input */
  async function load(input) {
    const view = reveal();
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
  const fields = (sections ?? ['']).map((_, index) => {
    return (
      <div
        className={source ? 'md-source' : 'md-live'}
        ref={(node) => {
          hosts.current[index] = node;
        }}
        onFocusCapture={() => activate(index)}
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
          activate(index);
          const view = views.current[index];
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
    );
  });
  return (
    <div className="md-editor">
      <div
        className="md-sidebar"
        role="group"
        aria-label="Инструменты редактора"
      >
        <div className="md-tools">
          <div className="md-actions-head">
            <span>{sections ? 'Выпуск' : 'Статья'}</span>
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
          {!sections && (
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
          )}
          {error && <p role="alert">{error}</p>}
        </div>
        {hint}
      </div>
      <div className="md-document">
        {children}
        {sections && renderSection
          ? fields.map((field, index) => renderSection(index, field))
          : fields[0]}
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

// PhotoDialog — отображает диалог вставки изображения.
// Вход: initialAsset; deny; close — закрытие формы; insert.
// Результат: разметка React для PhotoDialog.
/** @param {{initialAsset:Asset|null,deny:()=>void,close:()=>void,insert:(asset:Asset,alt:string,caption:string)=>void}} props */
function PhotoDialog({ initialAsset, deny, close, insert }) {
  const [asset, setAsset] = useState(initialAsset);
  const [alt, setAlt] = useState('');
  const [caption, setCaption] = useState('');
  return (
    <PickerDialog
      label="Вставка фото"
      close={close}
      deny={deny}
      choose={setAsset}
    >
      {asset && (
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
      )}
    </PickerDialog>
  );
}
