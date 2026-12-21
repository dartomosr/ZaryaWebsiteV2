import { useLayoutEffect, useRef, useState } from 'react';
import { AuthError, ProfileAccessError } from '@zarya/auth';

/** @typedef {{deny:()=>void,unsavedRef:import('react').RefObject<boolean>,created:(id:string)=>void}} Controls */
/**
 * @template {{id:string,status:string,draft:unknown,published:{coverUrl:string|null}|null}} T
 * @template {{coverMediaId:string|null}} F
 * @param {Controls & {initial?:{item:T,tag:string}}} controls
 * @param {{fields:(item?:T)=>F,equal:(left:F,right:F)=>boolean,hasContent:(form:F)=>boolean,valid:(form:F)=>boolean,
 * save:(form:F,current?:{item:T,tag:string})=>Promise<{item:T,tag:string}>, conflict:string,
 * publication?:{ready:(form:F)=>boolean,verify:(record:{item:T,tag:string})=>Promise<void>,publish:(record:{item:T,tag:string})=>Promise<{item:T,tag:string}>,uncertain:import('react').RefObject<boolean>}}} options
 */
export function useDraft({ initial, deny, created, unsavedRef }, options) {
  const { fields, publication } = options;
  const [current, setCurrent] = useState(initial);
  const [form, setForm] = useState(() => fields(initial?.item));
  const [saved, setSaved] = useState(form);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState('');
  const [publishing, setPublishing] = useState(false);
  const pending = useRef(false);
  const active = useRef(false);
  const dirty = !options.equal(form, saved);
  const blocked =
    current?.item.status === 'scheduled' ||
    current?.item.status === 'trashed' ||
    Boolean(
      current?.item.published?.coverUrl &&
      !current.item.draft &&
      !saved.coverMediaId,
    );

  const enabled = !blocked && !busy && options.valid(form);
  const canSave =
    enabled && dirty && Boolean(current || options.hasContent(form));
  const canPublish =
    enabled &&
    Boolean(publication?.ready(form)) &&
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
  /** @param {Partial<F>|((value:F)=>Partial<F>)} patch */
  function change(patch) {
    setForm((value) => ({
      ...value,
      ...(typeof patch === 'function' ? patch(value) : patch),
    }));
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

      if (result && publication?.uncertain.current) {
        await publication.verify(result);
      }
      if (dirty) {
        result = await options.save(form, current);
        if (!active.current) {
          return;
        }
        setCurrent(result);
        setSaved(form);
        if (!current) {
          created(result.item.id);
        }
      }

      if (publish && result && publication) {
        result = await publication.publish(result);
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
        setError(options.conflict);
      } else if (publication?.uncertain.current) {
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
    canPublish,
    canSave,
    notice,
    error,
    item: current?.item,
  };
}
