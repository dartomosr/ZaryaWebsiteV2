// Модуль useNewsEditor.js — операции раздела model.
import { usePublication } from '../../../shared/usePublication.js';
import { useDraft } from '../../../shared/useDraft.js';

import {
  scheduleNews,
  changeNewsState,
  saveNews,
  publishNews,
  getNews,
} from '../api/news.js';
import { fields, payload } from './newsDraft.js';
// missingFields — перечисляет незаполненные обязательные поля.
// Вход: form — значения формы.
// Результат: результат операции missingFields.
/** @typedef {import('../NewsPage.jsx').Controls & {initial?:Awaited<ReturnType<typeof import('../api/news.js').getNews>>}} EditorProps */
/** @param {import('../api/news.js').Fields} form */
function missingFields(form) {
  const missing = [];
  if (!form.title.trim()) {
    missing.push('заголовок');
  }
  if (!form.summary.trim()) {
    missing.push('анонс');
  }
  if (!form.bodyMarkdown.trim()) {
    missing.push('основной текст');
  }
  return missing;
}
// useNewsEditor — управляет состоянием редактор новостей.
// Вход: props — параметры компонента.
// Результат: объект с полями missing.
/** @param {EditorProps} props */
export function useNewsEditor(props) {
  const publication = usePublication(
    getNews,
    publishNews,
    (a, b) =>
      JSON.stringify(payload(fields(a))) === JSON.stringify(payload(fields(b))),
  );
  const editor = useDraft(props, {
    fields,
    get: getNews,
    schedule: scheduleNews,
    changeState: changeNewsState,
    // equal — сравнивает значения.
    // Вход: form — значения формы; saved — Saved.
    // Результат: результат операции equal.
    equal: (form, saved) =>
      Object.keys(form).every(
        (key) =>
          form[/** @type {keyof typeof form} */ (key)] ===
          saved[/** @type {keyof typeof form} */ (key)],
      ),
    // valid — проверяет допустимость переданных данных.
    // Вход: form — значения формы.
    // Результат: результат операции valid.
    valid: (form) => form.bodyMarkdown.length <= 100000,
    // hasContent — проверяет наличие содержимое материала.
    // Вход: form — значения формы.
    // Результат: результат операции hasContent.
    hasContent: (form) =>
      Boolean(
        form.title.trim() ||
        form.summary.trim() ||
        form.bodyMarkdown.trim() ||
        form.coverMediaId,
      ),
    // save — сохраняет внесённые изменения.
    // Вход: form — значения формы; current — Current.
    // Результат: результат операции save.
    save: (form, current) => saveNews(payload(form), current),
    conflict:
      'Новость изменена в другой вкладке. Скопируйте свои правки и откройте новость заново.',
    publication: {
      ...publication,
      // ready — проверяет готовность к операции.
      // Вход: form — значения формы.
      // Результат: результат операции ready.
      ready: (form) => !missingFields(form).length,
    },
  });
  return { ...editor, missing: missingFields(editor.form) };
}
