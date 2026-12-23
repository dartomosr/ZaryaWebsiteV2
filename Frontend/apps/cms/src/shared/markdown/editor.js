// Модуль editor.js — операции раздела markdown.
import { defaultKeymap, history, historyKeymap } from '@codemirror/commands';
import { markdown, commonmarkLanguage } from '@codemirror/lang-markdown';
import {
  defaultHighlightStyle,
  syntaxHighlighting,
} from '@codemirror/language';
import { Compartment, EditorState } from '@codemirror/state';
import { EditorView, keymap, placeholder } from '@codemirror/view';
import { hardBreak, paragraph, surround } from './commands.js';
import { livePreview } from './live.js';

export const mode = new Compartment();

// visualMode — выбирает режим отображения.
// Вход: deny — Deny.
// Результат: результат операции visualMode.
/** @param {()=>void} deny */
export function visualMode(deny) {
  return [
    livePreview(deny),
    keymap.of([{ key: 'Enter', run: paragraph, shift: hardBreak }]),
  ];
}
export const sourceMode = syntaxHighlighting(defaultHighlightStyle);

// createEditor — создаёт редактор.
// Вход: parent — Parent; doc — Doc; onChange — обработчик изменения; deny — Deny; onUpdate — On версию игры; label — Label.
// Результат: результат операции createEditor.
/** @param {HTMLElement} parent @param {string} doc @param {(text:string)=>void} onChange @param {()=>void} deny @param {(update:import("@codemirror/view").ViewUpdate)=>void} [onUpdate] @param {string} [label] */
export function createEditor(parent, doc, onChange, deny, onUpdate, label) {
  return new EditorView({
    parent,
    doc,
    extensions: [
      EditorState.tabSize.of(2),
      EditorView.lineWrapping,
      EditorView.contentAttributes.of({
        'aria-label': label ?? 'Текст статьи',
        spellcheck: 'true',
      }),
      placeholder(
        label ? 'Начните писать…' : 'Начните писать или импортируйте Markdown…',
      ),
      history(),
      mode.of(visualMode(deny)),
      markdown({ base: commonmarkLanguage, addKeymap: false }),
      keymap.of([
        {
          key: 'Mod-b',
          // run — запускает выбранный процесс.
          // Вход: view — вид отображения.
          // Результат: результат операции run.
          run: (view) => {
            return surround(view, '**', '**', 'текст');
          },
        },
        {
          key: 'Mod-i',
          // run — запускает выбранный процесс.
          // Вход: view — вид отображения.
          // Результат: результат операции run.
          run: (view) => {
            return surround(view, '*', '*', 'текст');
          },
        },
        {
          key: 'Mod-k',
          // run — запускает выбранный процесс.
          // Вход: view — вид отображения.
          // Результат: результат операции run.
          run: (view) => {
            return surround(view, '[', '](https://)', 'ссылка');
          },
        },
        ...historyKeymap,
        ...defaultKeymap,
      ]),
      EditorView.updateListener.of((update) => {
        onUpdate?.(update);
        if (update.docChanged) {
          onChange(update.state.doc.toString());
        }
      }),
    ],
  });
}
