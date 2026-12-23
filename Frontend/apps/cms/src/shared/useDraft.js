// Модуль useDraft.js — отслеживает правки и сохраняет черновик.
import { useLayoutEffect, useRef, useState } from 'react';
import { AuthError, ProfileAccessError } from '@zarya/auth';

// useDraft — отслеживает правки и сохраняет черновик.
// Вход: initial; deny; created; unsavedRef.
// Результат: объект с полями form, change, save, publish, schedule, editorStart, stateActions, canPublish, canSave, notice, error, item.
/** @typedef {{deny:()=>void,unsavedRef:import('react').RefObject<boolean>,created:(id:string)=>void}} Controls */
/**
 * @template {{id:string,status:string,scheduledAt:string|null,draft:unknown,published:{coverUrl:string|null}|null}} T
 * @template {{coverMediaId:string|null}} F
 * @param {Controls & {initial?:{item:T,tag:string}}} controls
 * @param {{fields:(item?:T)=>F,equal:(left:F,right:F)=>boolean,hasContent:(form:F)=>boolean,valid:(form:F)=>boolean,
 * get:(id:string)=>Promise<{item:T,tag:string}>,
 * schedule:(current:{item:T,tag:string},time:string|null)=>Promise<{item:T,tag:string}>,
 * changeState:(current:{item:T,tag:string},action:'discard'|'unpublish')=>Promise<{item:T,tag:string}>,
 * save:(form:F,current?:{item:T,tag:string})=>Promise<{item:T,tag:string}>, conflict:string,
 * publication?:{ready:(form:F)=>boolean,verify:(record:{item:T,tag:string})=>Promise<void>,publish:(record:{item:T,tag:string})=>Promise<{item:T,tag:string}>,uncertain:import('react').RefObject<boolean>}}} options
 */
export function useDraft({ initial, deny, created, unsavedRef }, options) {
  const { fields, publication } = options;
  const [current, setCurrent] = useState(initial);
  const [form, setForm] = useState(() => fields(initial?.item));
  const [editorStart, setEditorStart] = useState(form);
  const [changing, setChanging] = useState(false);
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
    Boolean(
      dirty || current?.item.draft || current?.item.status === 'unpublished',
    );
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
  // change — применяет правку пользователя.
  // Вход: patch — Patch.
  // Результат: без возвращаемого значения.
  /** @param {Partial<F>|((value:F)=>Partial<F>)} patch */
  function change(patch) {
    setForm((value) => ({
      ...value,
      ...(typeof patch === 'function' ? patch(value) : patch),
    }));
    setError('');
  }
  // changeState — выполняет переход материала между состояниями.
  // Вход: action — выбранное действие.
  // Результат: Promise — без возвращаемого значения.
  /** @param {'discard'|'unpublish'} action */
  async function changeState(action) {
    if (!current || current.item.status !== 'published' || pending.current) {
      return;
    }
    pending.current = true;
    setChanging(true);
    setBusy(true);
    setError('');
    try {
      if (publication?.uncertain.current) {
        await publication.verify(current);
      }
      const result = await options.changeState(current, action);
      if (!active.current) {
        return;
      }
      setCurrent(result);
      if (action === 'discard') {
        const restored = fields(result.item);
        setSaved(restored);
        setForm(restored);
        setEditorStart(restored);
      }
    } catch (reason) {
      if (active.current) {
        handleError(
          reason,
          'Не удалось подтвердить действие. Откройте запись заново.',
        );
      }
    } finally {
      pending.current = false;
      if (active.current) {
        setBusy(false);
        setChanging(false);
      }
    }
  }
  // handleError — переводит ошибку в сообщение для интерфейса.
  // Вход: reason — обоснование действия; fallback — Fallback.
  // Результат: без возвращаемого значения.
  /** @param {unknown} reason @param {string} fallback */
  function handleError(reason, fallback) {
    if (
      reason instanceof ProfileAccessError ||
      (reason instanceof AuthError && [401, 403].includes(reason.status))
    ) {
      deny();
    } else if (reason instanceof AuthError && reason.status === 429) {
      setError('Слишком много запросов. Повторите позднее.');
    } else if (reason instanceof AuthError && reason.status === 412) {
      setError(options.conflict);
    } else if (publication?.uncertain.current) {
      setError(
        'Не удалось проверить результат публикации. Проверьте соединение и откройте запись заново.',
      );
    } else {
      setError(reason instanceof AuthError ? reason.message : fallback);
    }
  }
  // submit — проверяет поля и отправляет форму.
  // Вход: publish — Publish; time — выбранное время.
  // Результат: Promise — без возвращаемого значения.
  /** @param {boolean} publish @param {string|null} [time] */
  async function submit(publish, time) {
    const scheduling = time !== undefined;
    const planned = current?.item.status === 'scheduled';
    if (
      scheduling &&
      (current?.item.published || (time === null && !planned))
    ) {
      return;
    }
    const ready = publish ? canPublish : canSave;
    const allowed = planned ? scheduling && !busy : ready;
    if (!allowed || pending.current) {
      return;
    }
    pending.current = true;
    setBusy(true);
    setPublishing(publish);
    setChanging(scheduling);
    setError('');
    let cancelled = false;
    try {
      let result = current;

      if (result && publication?.uncertain.current) {
        await publication.verify(result);
      }
      // Повторный выход без правок тоже требует черновик по контракту.
      if (
        dirty ||
        (publish && result?.item.status === 'unpublished' && !result.item.draft)
      ) {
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

      if (time !== undefined && result) {
        if (planned) {
          result = await options.schedule(result, null);
          if (!active.current) {
            return;
          }
          setCurrent(result);
          setEditorStart(fields(result.item));
          cancelled = true;
        }
        if (time !== null) {
          result = await options.schedule(result, time);
          if (active.current) {
            setCurrent(result);
          }
        }
      } else if (publish && result && publication) {
        result = await publication.publish(result);
        if (active.current) {
          setCurrent(result);
        }
      }
    } catch (reason) {
      if (!active.current) {
        return;
      }
      if (scheduling) {
        handleError(
          reason,
          'Не удалось подтвердить расписание. Откройте запись заново.',
        );
        if (cancelled) {
          setError((message) => 'Прежнее расписание отменено. ' + message);
        }
        return;
      }
      handleError(
        reason,
        publish
          ? 'Не удалось опубликовать материал. Проверьте соединение.'
          : 'Не удалось сохранить черновик. Повторите попытку.',
      );
    } finally {
      pending.current = false;
      if (active.current) {
        setBusy(false);
        setChanging(false);
      }
    }
  }
  const get = options.get;
  useLayoutEffect(() => {
    if (
      !current ||
      current.item.status !== 'scheduled' ||
      !current.item.scheduledAt ||
      busy
    ) {
      return;
    }
    const { id, scheduledAt } = current.item;
    let stopped = false;
    let timer = 0;
    async function refresh() {
      if (stopped) {
        return;
      }
      if (Date.parse(scheduledAt) > Date.now()) {
        timer = window.setTimeout(
          refresh,
          Math.min(Date.parse(scheduledAt) - Date.now() + 100, 2147483647),
        );
        return;
      }
      try {
        const latest = await get(id);
        if (stopped) {
          return;
        }
        if (
          latest.item.status !== 'scheduled' ||
          latest.item.scheduledAt !== scheduledAt
        ) {
          const updated = fields(latest.item);
          setCurrent(latest);
          setSaved(updated);
          setForm(updated);
          setEditorStart(updated);
          setError('');
          return;
        }
      } catch (reason) {
        if (stopped) {
          return;
        }
        if (reason instanceof AuthError && [401, 403].includes(reason.status)) {
          deny();
          return;
        }
        setError('Не удалось проверить выход материала. Повторяем запрос.');
      }
      timer = window.setTimeout(refresh, 3000);
    }
    void refresh();
    return () => {
      stopped = true;
      window.clearTimeout(timer);
    };
  }, [current, busy, get, fields, deny]);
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
  if (changing) {
    notice = 'Обновление записи…';
  }
  if (blocked) {
    notice =
      current?.item.status === 'scheduled'
        ? 'Для редактирования отмените расписание.'
        : 'Сохранение этой записи недоступно.';
  }
  return {
    form,
    change,
    // save — сохраняет внесённые изменения.
    // Вход: нет параметров.
    // Результат: результат операции save.
    save: () => submit(false),
    // publish — выпускает подготовленную редакцию.
    // Вход: нет параметров.
    // Результат: результат операции publish.
    publish: () => submit(true),
    // schedule — назначает или отменяет дату выпуска.
    // Вход: time — выбранное время.
    // Результат: результат операции schedule.
    schedule: /** @param {string|null} time */ (time) => submit(true, time),
    editorStart,
    stateActions: { changeState, dirty, busy, changing },
    canPublish,
    canSave,
    notice,
    error,
    item: current?.item,
  };
}
