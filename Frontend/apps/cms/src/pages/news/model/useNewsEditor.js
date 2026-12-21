import { useRef } from 'react';
import { useDraft } from '../../../shared/useDraft.js';
import { AuthError, ProfileAccessError } from '@zarya/auth';
import { saveNews, publishNews, getNews } from '../api/news.js';
import { fields, payload } from './newsDraft.js';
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
/** @param {EditorProps} props */
export function useNewsEditor(props) {
  const uncertain = useRef(false);
  const editor = useDraft(props, {
    fields,
    equal: (form, saved) =>
      Object.keys(form).every(
        (key) =>
          form[/** @type {keyof typeof form} */ (key)] ===
          saved[/** @type {keyof typeof form} */ (key)],
      ),
    valid: (form) => form.bodyMarkdown.length <= 100000,
    hasContent: (form) =>
      Boolean(
        form.title.trim() ||
        form.summary.trim() ||
        form.bodyMarkdown.trim() ||
        form.coverMediaId,
      ),
    save: (form, current) => saveNews(payload(form), current),
    conflict:
      'Новость изменена в другой вкладке. Скопируйте свои правки и откройте новость заново.',
    publication: {
      uncertain,
      ready: (form) => !missingFields(form).length,
      async verify(result) {
        const latest = await getNews(result.item.id);
        if (latest.tag !== result.tag) {
          throw new AuthError(412, 'Версия новости изменилась.');
        }
        uncertain.current = false;
      },
      async publish(result) {
        try {
          result = await publishNews(result);
        } catch (reason) {
          if (
            reason instanceof ProfileAccessError ||
            (reason instanceof AuthError && reason.status < 500)
          ) {
            throw reason;
          }
          uncertain.current = true;
          const latest = await getNews(result.item.id);
          if (latest.tag === result.tag) {
            uncertain.current = false;
            throw reason;
          }
          if (
            latest.item.editVersion !== result.item.editVersion + 1 ||
            !latest.item.published ||
            latest.item.draft ||
            JSON.stringify(payload(fields(latest.item))) !==
              JSON.stringify(payload(fields(result.item)))
          ) {
            throw new AuthError(412, 'Версия новости изменилась.');
          }
          uncertain.current = false;
          result = latest;
        }

        return result;
      },
    },
  });
  return { ...editor, missing: missingFields(editor.form) };
}
