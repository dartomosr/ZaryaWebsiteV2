import { useLayoutEffect, useRef, useState } from 'react';
import { AuthError, ProfileAccessError } from '@zarya/auth';
import { saveNews, publishNews, getNews } from '../api/news.js';
import { fields, payload } from './newsDraft.js';
/** @typedef {import('../NewsPage.jsx').Controls & {initial?:Awaited<ReturnType<typeof import('../api/news.js').getNews>>}} EditorProps */
/** @param {EditorProps} props */
export function useNewsEditor({ initial, deny, created, unsavedRef }) {
  const [current, setCurrent] = useState(initial);
  const [form, setForm] = useState(() => fields(initial?.item));
  const [saved, setSaved] = useState(form);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState('');
  const [publishing, setPublishing] = useState(false);
  const uncertain = useRef(false);
  const pending = useRef(false);
  const active = useRef(false);
  const dirty = /** @type {(keyof typeof form)[]} */ (Object.keys(form)).some(
    (key) => form[key] !== saved[key],
  );
  const blocked =
    current?.item.status === 'scheduled' ||
    current?.item.status === 'trashed' ||
    Boolean(
      current?.item.published?.coverUrl &&
      !current.item.draft &&
      !saved.coverMediaId,
    );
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
  const hasContent = Boolean(
    form.title.trim() ||
    form.summary.trim() ||
    form.bodyMarkdown.trim() ||
    form.coverMediaId,
  );
  const canSave =
    !blocked &&
    !busy &&
    form.bodyMarkdown.length <= 100000 &&
    dirty &&
    Boolean(current || hasContent);
  const canPublish =
    !blocked &&
    !busy &&
    !missing.length &&
    form.bodyMarkdown.length <= 100000 &&
    Boolean(dirty || current?.item.draft);
  useLayoutEffect(() => {
    active.current = true;
    return () => {
      active.current = false;
    };
  }, []);
  useLayoutEffect(() => {
    if (!dirty && !busy) {
      return;
    }
    /** @param {BeforeUnloadEvent} event */
    function warn(event) {
      event.preventDefault();
      event.returnValue = true;
    }
    unsavedRef.current = true;
    window.addEventListener('beforeunload', warn);
    return () => {
      unsavedRef.current = false;
      window.removeEventListener('beforeunload', warn);
    };
  }, [dirty, busy, unsavedRef]);
  /** @param {Partial<typeof form>} patch */
  function change(patch) {
    setForm((value) => ({ ...value, ...patch }));
    setError('');
  }
  /** @param {boolean} publish */
  async function submit(publish) {
    if (!(publish ? canPublish : canSave) || pending.current) {
      return;
    }
    pending.current = true;
    setBusy(true);
    setPublishing(publish);
    setError('');
    try {
      let result = current;
      if (uncertain.current && result) {
        const latest = await getNews(result.item.id);
        if (latest.tag !== result.tag) {
          setError(
            'Версия изменилась. Скопируйте свои правки и откройте новость заново.',
          );
          return;
        }
        uncertain.current = false;
      }
      if (dirty) {
        result = await saveNews(payload(form), current);
        if (!active.current) {
          return;
        }
        setCurrent(result);
        setSaved(form);
        if (!current) {
          created(result.item.id);
        }
      }
      if (publish && result) {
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
        if (active.current) {
          setCurrent(result);
        }
      }
    } catch (reason) {
      if (!active.current) {
        return;
      }
      if (
        reason instanceof ProfileAccessError ||
        (reason instanceof AuthError && [401, 403].includes(reason.status))
      ) {
        deny();
        return;
      }
      if (reason instanceof AuthError && reason.status === 429) {
        setError('Слишком много запросов. Повторите позднее.');
      } else if (reason instanceof AuthError && reason.status === 412) {
        setError(
          'Новость изменена в другой вкладке. Скопируйте свои правки и откройте новость заново.',
        );
      } else if (uncertain.current) {
        setError(
          'Не удалось проверить результат публикации. Проверьте соединение и откройте новость заново.',
        );
      } else {
        if (reason instanceof AuthError) {
          setError(reason.message);
        } else {
          setError(
            publish
              ? 'Не удалось опубликовать новость. Проверьте соединение.'
              : 'Не удалось сохранить черновик. Повторите попытку.',
          );
        }
      }
    } finally {
      pending.current = false;
      if (active.current) {
        setBusy(false);
      }
    }
  }
  useLayoutEffect(() => {
    /** @param {KeyboardEvent} event */
    function shortcut(event) {
      if ((event.ctrlKey || event.metaKey) && event.code === 'KeyS') {
        event.preventDefault();
        if (!event.repeat && !document.querySelector('dialog[open]')) {
          void submit(false);
        }
      }
    }
    window.addEventListener('keydown', shortcut);
    return () => {
      window.removeEventListener('keydown', shortcut);
    };
  });
  let notice = current?.item.draft ? 'Черновик сохранён' : '';
  if (dirty) {
    notice = 'Несохранённые изменения';
  }
  if (busy) {
    notice = publishing ? 'Публикация…' : 'Сохранение…';
  }
  if (blocked) {
    notice = 'Сохранение этой записи недоступно.';
  }
  return {
    form,
    change,
    save: () => submit(false),
    publish: () => submit(true),
    missing,
    canPublish,
    canSave,
    notice,
    error,
    item: current?.item,
  };
}
