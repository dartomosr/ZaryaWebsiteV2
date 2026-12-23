// Модуль FormatToolbar.jsx — операции раздела markdown.
import { useLayoutEffect, useRef } from 'react';
import { createPortal } from 'react-dom';
import { prefixLines, surround } from './commands.js';
import { EditorIcon } from './EditorIcon.jsx';
/** @typedef {import('@codemirror/view').EditorView} View */
/** @type {[import('react').ReactNode,string,(view:View)=>void][]} */
const tools = [
  [
    'H2',
    'Заголовок второго уровня',
    (v) => {
      return prefixLines(v, '## ');
    },
  ],
  [
    'H3',
    'Заголовок третьего уровня',
    (v) => {
      return prefixLines(v, '### ');
    },
  ],
  [
    'Ж',
    'Полужирный',
    (v) => {
      return surround(v, '**', '**', 'текст');
    },
  ],
  [
    'К',
    'Курсив',
    (v) => {
      return surround(v, '*', '*', 'текст');
    },
  ],
  [
    <EditorIcon
      name="bullet"
      key="bullet"
    />,
    'Маркированный список',
    (v) => {
      return prefixLines(v, '- ');
    },
  ],
  [
    <EditorIcon
      name="numbered"
      key="numbered"
    />,
    'Нумерованный список',
    (v) => {
      return prefixLines(v, '1. ');
    },
  ],
  [
    '❝',
    'Цитата',
    (v) => {
      return prefixLines(v, '> ');
    },
  ],
  [
    <EditorIcon
      name="link"
      key="link"
    />,
    'Вставить ссылку',
    (v) => {
      return surround(v, '[', '](https://)', 'ссылка');
    },
  ],
];

// FormatToolbar — отображает панель форматирования.
// Вход: view; keyboard; close — закрытие формы.
// Результат: разметка React для FormatToolbar.
/** @param {{view:View,keyboard:boolean,close:()=>void}} props */
export function FormatToolbar({ view, keyboard, close }) {
  const ref = useRef(/** @type {HTMLDivElement|null} */ (null));
  useLayoutEffect(() => {
    const bar = ref.current;
    if (!bar) {
      return;
    }
    function position() {
      if (!bar) {
        return;
      }
      const range = view.state.selection.main;
      const area = view.scrollDOM.getBoundingClientRect();
      const rect = area.width ? view.coordsAtPos(range.head) : null;
      const visible =
        rect &&
        rect.bottom > Math.max(area.top, 0) &&
        rect.top < Math.min(area.bottom, window.innerHeight);
      if (!visible && !keyboard) {
        bar.style.visibility = 'hidden';
        return;
      }
      bar.style.visibility = 'visible';
      const x = visible ? rect.left : area.left;
      const top = visible ? rect.top : Math.max(area.top, 0);
      const bottom = visible ? rect.bottom : top;
      const y = top - bar.offsetHeight - 9;
      const right = Math.min(
        area.right - 6,
        document.documentElement.clientWidth - 8,
      );
      const maxLeft = Math.max(8, right - bar.offsetWidth);
      const minLeft = Math.min(maxLeft, Math.max(8, area.left + 6));
      const preferBelow =
        range.head > range.anchor &&
        view.state.doc.lineAt(range.head).number !==
          view.state.doc.lineAt(range.anchor).number;
      const below = bottom + 9;
      const fitsBelow = below + bar.offsetHeight < window.innerHeight - 8;
      bar.style.left =
        Math.max(minLeft, Math.min(x - bar.offsetWidth / 2, maxLeft)) + 'px';
      bar.style.top =
        Math.max(
          8,
          Math.min(
            y < 8 || (preferBelow && fitsBelow) ? below : y,
            window.innerHeight - bar.offsetHeight - 8,
          ),
        ) + 'px';
    }
    position();
    if (keyboard && !bar.contains(document.activeElement)) {
      bar.querySelector('button')?.focus({ preventScroll: true });
    }
    window.addEventListener('scroll', position, true);
    window.addEventListener('resize', position);
    return () => {
      window.removeEventListener('scroll', position, true);
      window.removeEventListener('resize', position);
    };
  });
  return createPortal(
    <div
      ref={ref}
      className="md-floating"
      role="group"
      aria-label="Форматирование текста"
      onMouseDown={(event) => {
        event.preventDefault();
      }}
      onBlur={(event) => {
        if (!event.currentTarget.contains(event.relatedTarget)) {
          close();
        }
      }}
      onKeyDown={(event) => {
        if (event.key === 'Escape') {
          event.preventDefault();
          view.focus();
          close();
        }
      }}
    >
      {tools.map(([text, label, action]) => {
        return (
          <button
            type="button"
            key={label}
            title={label}
            aria-label={label}
            onClick={() => {
              action(view);
              view.focus();
              close();
            }}
          >
            {text}
          </button>
        );
      })}
    </div>,
    document.body,
  );
}
