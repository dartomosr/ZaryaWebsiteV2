// Модуль commands.js — операции раздела markdown.
import { isolateHistory } from '@codemirror/commands';
import { insertNewlineContinueMarkup } from '@codemirror/lang-markdown';
import { EditorSelection } from '@codemirror/state';

/** @typedef {import('@codemirror/view').EditorView} View */

// surround — обрамляет выделение маркерами форматирования.
// Вход: view — вид отображения; before — Before; after — After; fallback — Fallback.
// Результат: результат операции surround.
/** @param {View} view @param {string} before @param {string} after @param {string} fallback */
export function surround(view, before, after, fallback) {
  const { from, to } = view.state.selection.main;
  if (
    before === after &&
    from >= before.length &&
    view.state.sliceDoc(from - before.length, from) === before &&
    view.state.sliceDoc(to, to + after.length) === after
  ) {
    view.dispatch({
      changes: [
        { from: from - before.length, to: from },
        { from: to, to: to + after.length },
      ],
    });
    return true;
  }
  const selected = view.state.sliceDoc(from, to) || fallback;
  const start = from + before.length;
  view.dispatch({
    changes: { from, to, insert: before + selected + after },
    selection: EditorSelection.range(start, start + selected.length),
    scrollIntoView: true,
  });
  return true;
}

// prefixLines — добавляет префикс каждой строке.
// Вход: view — вид отображения; prefix — Prefix.
// Результат: без возвращаемого значения.
/** @param {View} view @param {string} prefix */
export function prefixLines(view, prefix) {
  const { state } = view;
  const { from, to } = state.selection.main;
  const first = state.doc.lineAt(from).number;
  const last = state.doc.lineAt(Math.max(from, to - 1)).number;
  const changes = [];
  for (let i = first; i <= last; i++) {
    const line = state.doc.line(i);
    const insert = prefix === '1. ' ? i - first + 1 + '. ' : prefix;
    const old = line.text.match(/^(?:#{1,6}|>|[-+*]|\d+\.) /)?.[0] ?? '';
    changes.push({
      from: line.from,
      to: line.from + old.length,
      insert: old === insert ? '' : insert,
    });
  }
  if (from === to && changes[0]) {
    const change = changes[0];
    const anchor =
      Math.max(from, change.to) +
      change.insert.length -
      (change.to - change.from);
    view.dispatch({ changes, selection: { anchor } });
    return;
  }
  view.dispatch({ changes });
}

// paragraph — формирует абзац текста.
// Вход: view — вид отображения.
// Результат: результат операции paragraph.
/** @param {View} view */
export function paragraph(view) {
  if (insertNewlineContinueMarkup(view)) {
    return true;
  }
  view.dispatch(view.state.replaceSelection('\n\n'));
  return true;
}

// hardBreak — вставляет явный перенос строки.
// Вход: view — вид отображения.
// Результат: результат операции hardBreak.
/** @param {View} view */
export function hardBreak(view) {
  view.dispatch(view.state.replaceSelection('  \n'));
  return true;
}

// splitArticle — делит статью на блоки.
// Вход: input — входные данные.
// Результат: объект с полями title, body.
/** @param {string} input */
export function splitArticle(input) {
  const text = input.replace(/^\uFEFF/, '').replace(/\r\n?/g, '\n');
  const heading = /^\n*# +([^\n]+)(?:\n+|$)/.exec(text);
  if (!heading?.[1].trim()) {
    return { title: '', body: text };
  }
  return { title: heading[1].trim(), body: text.slice(heading[0].length) };
}

// replaceArticle — заменяет Article.
// Вход: view — вид отображения; body — содержимое запроса.
// Результат: без возвращаемого значения.
/** @param {View} view @param {string} body */
export function replaceArticle(view, body) {
  view.dispatch({
    changes: { from: 0, to: view.state.doc.length, insert: body },
    selection: { anchor: 0 },
    annotations: isolateHistory.of('full'),
    scrollIntoView: true,
  });
}

// escapeLabel — экранирует служебные символы подписи.
// Вход: text — обрабатываемый текст.
// Результат: результат операции escapeLabel.
/** @param {string} text */
function escapeLabel(text) {
  return text.replace(/[\\[\]*_\x60"]/g, '\\$&');
}

// insertPhoto — вставляет ссылку на фотографию в текст.
// Вход: view — вид отображения; url — адрес ресурса; alt — Alt; caption — Caption.
// Результат: без возвращаемого значения.
/** @param {View} view @param {string} url @param {string} alt @param {string} caption */
export function insertPhoto(view, url, alt, caption) {
  const { from, to } = view.state.selection.main;
  const doc = view.state.doc;
  const before = doc.sliceString(Math.max(0, from - 2), from);
  const after = doc.sliceString(to, to + 2);
  const title = caption ? ' "' + escapeLabel(caption) + '"' : '';
  const photo =
    '![' +
    escapeLabel(alt) +
    '](' +
    url.replaceAll('(', '%28').replaceAll(')', '%29') +
    title +
    ')';
  let leading = '';
  if (before) {
    const breaksBefore = before.match(/\n*$/)?.[0].length ?? 0;
    leading = '\n'.repeat(2 - breaksBefore);
  }
  const breaksAfter = after.match(/^\n*/)?.[0].length ?? 0;
  const trailing = '\n'.repeat(2 - breaksAfter);
  const insert = leading + photo + trailing;
  view.dispatch({
    changes: { from, to, insert },
    selection: { anchor: from + insert.length },
    scrollIntoView: true,
  });
}
