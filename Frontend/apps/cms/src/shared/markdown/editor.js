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

/** @param {()=>void} deny */
export function visualMode(deny) {
  return [
    livePreview(deny),
    keymap.of([{ key: 'Enter', run: paragraph, shift: hardBreak }]),
  ];
}
export const sourceMode = syntaxHighlighting(defaultHighlightStyle);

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
          run: (view) => {
            return surround(view, '**', '**', 'текст');
          },
        },
        {
          key: 'Mod-i',
          run: (view) => {
            return surround(view, '*', '*', 'текст');
          },
        },
        {
          key: 'Mod-k',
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
