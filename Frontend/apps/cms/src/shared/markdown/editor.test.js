// Модуль editor.test.js — автоматические проверки.
import { afterEach, expect, test, vi } from 'vitest';
import { undo, redo } from '@codemirror/commands';
import { createEditor, mode, sourceMode, visualMode } from './editor.js';
import {
  splitArticle,
  insertPhoto,
  replaceArticle,
  prefixLines,
  surround,
  hardBreak,
  paragraph,
} from './commands.js';
import { mediaId } from './live.js';

const views = /** @type {import('@codemirror/view').EditorView[]} */ ([]);
// openEditor — открывает редактор.
// Вход: doc — Doc.
// Результат: результат операции openEditor.
/** @param {string} doc */
function openEditor(doc) {
  const view = createEditor(document.body, doc, vi.fn(), vi.fn());
  views.push(view);
  return view;
}
afterEach(() => {
  for (const view of views.splice(0)) {
    view.destroy();
  }
});

test('Импорт извлекает только первый заголовок и сохраняет отступы', () => {
  expect(splitArticle('\uFEFF# Тема\r\n\r\n## Раздел\r\nТекст')).toEqual({
    title: 'Тема',
    body: '## Раздел\nТекст',
  });
  for (const body of [
    '    # Код',
    'Абзац\n# Далее',
    '## Раздел',
    '\n\n  Текст  \n',
  ]) {
    expect(splitArticle(body)).toEqual({ title: '', body });
  }
});
test('Разметка под курсором раскрывается без изменения документа', () => {
  const text =
    'Начало\n\n## Тема\n\n**текст *курсив*** и [ссылка](https://example.org)';
  const view = openEditor(text);
  expect(view.contentDOM.textContent).not.toContain('**');
  expect(view.contentDOM.querySelector('.md-italic')).toHaveTextContent(
    'курсив',
  );
  expect(view.contentDOM.textContent).not.toContain('https://');
  view.dispatch({ selection: { anchor: text.indexOf('курсив') + 1 } });
  expect(view.contentDOM.textContent).toContain('**текст *курсив***');
  view.dispatch({ selection: { anchor: 0, head: text.length } });
  expect(view.contentDOM.textContent).toContain('## Тема');
  expect(view.state.doc.toString()).toBe(text);
});
test('Исходник сохраняет выделение и историю, отмена импорта возвращает текст', () => {
  const view = openEditor('текст');
  view.dispatch({ selection: { anchor: 0, head: 5 } });
  surround(view, '**', '**', '');
  view.dispatch({ effects: mode.reconfigure(sourceMode) });
  expect(view.state.selection.main.from).toBe(2);
  expect(view.state.doc.toString()).toBe('**текст**');
  replaceArticle(view, 'Другой текст');
  view.dispatch({ effects: mode.reconfigure(visualMode(vi.fn())) });
  undo(view);
  expect(view.state.doc.toString()).toBe('**текст**');
  redo(view);
  expect(view.state.doc.toString()).toBe('Другой текст');
});
test('Абзац и жёсткий перенос различаются, список продолжается', () => {
  const view = openEditor('');
  paragraph(view);
  hardBreak(view);
  expect(view.state.doc.toString()).toBe('\n\n  \n');
  replaceArticle(view, 'один\nдва');
  view.dispatch({ selection: { anchor: 0, head: view.state.doc.length } });
  prefixLines(view, '1. ');
  expect(view.state.doc.toString()).toBe('1. один\n2. два');
  view.dispatch({ selection: { anchor: view.state.doc.length } });
  paragraph(view);
  expect(view.state.doc.toString()).toBe('1. один\n2. два\n3. ');
});
test('Фото отделено от текста, описание и кавычки подписи экранированы', () => {
  const view = openEditor('аб');
  view.dispatch({
    effects: mode.reconfigure(sourceMode),
    selection: { anchor: 1 },
  });
  insertPhoto(view, '/api/images/id', '[вид]', '"подпись"');
  expect(view.state.doc.toString()).toBe(
    'а\n\n![\\[вид\\]](/api/images/id "\\"подпись\\"")\n\nб',
  );
  undo(view);
  expect(view.state.doc.toString()).toBe('аб');
});
test('Защищённое превью принимает только путь медиатеки текущего API', () => {
  expect(mediaId('/api/images/test')).toBe('test');
  for (const url of [
    'https://other.invalid/api/images/test',
    'javascript:alert(1)',
    '/api/images/%ZZ',
    '/api/images/test?q=1',
    '/api/images/a/b',
  ]) {
    expect(mediaId(url)).toBeNull();
  }
});
test('HTML и внешние изображения остаются текстом', () => {
  const view = openEditor(
    'Текст\n\n<img src=x>\n\n![Фото](https://other.invalid/api/images/id)',
  );
  expect(view.contentDOM.querySelector('img,figure')).toBeNull();
  expect(view.contentDOM.textContent).toContain('<img src=x>');
});
