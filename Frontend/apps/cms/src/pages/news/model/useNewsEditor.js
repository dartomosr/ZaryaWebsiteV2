import { useLayoutEffect, useRef, useState } from 'react';
import { AuthError, ProfileAccessError } from '@zarya/auth';
import { saveNews } from '../api/news.js';
import { fields, payload } from './newsDraft.js';
/** @typedef {import('../NewsPage.jsx').Controls & {initial?:Awaited<ReturnType<typeof import('../api/news.js').getNews>>}} EditorProps */
/** @param {EditorProps} props */
export function useNewsEditor({ initial, deny, created, unsavedRef }) {
  const [current, setCurrent] = useState(initial);
  const [form, setForm] = useState(() => fields(initial?.item));
  const [saved, setSaved] = useState(form);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState('');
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
  const canSave =
    !blocked &&
    !busy &&
    form.bodyMarkdown.length <= 100000 &&
    (dirty || !current);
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
  async function save() {
    if (!canSave || pending.current) {
      return;
    }
    pending.current = true;
    setBusy(true);
    setError('');
    try {
      const result = await saveNews(payload(form), current);
      if (!active.current) {
        return;
      }
      setCurrent(result);
      setSaved(form);
      if (!current) {
        created(result.item.id);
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
      if (reason instanceof AuthError && reason.status === 412) {
        setError(
          'Новость изменена в другой вкладке. Скопируйте свои правки и откройте новость заново.',
        );
      } else {
        if (reason instanceof AuthError) {
          setError(reason.message);
        } else {
          setError('Не удалось сохранить черновик. Повторите попытку.');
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
          void save();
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
    notice = 'Сохранение…';
  }
  if (blocked) {
    notice = 'Сохранение этой записи недоступно.';
  }
  return { form, change, save, canSave, notice, error, item: current?.item };
}
