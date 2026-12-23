// Модуль cms-state.js — операции раздела mocks.
import { http } from 'msw/http';
import { fail } from './account-handlers.js';
import {
  forgetPlan,
  cancelDelivery,
  deliverPublications,
} from './publication-sync.js';

// stateHandlers — обслуживает запросы состояния.
// Вход: target — целевой объект; kind — разновидность объекта; access — доступные действия; denied — Denied; record — запись для клиента; detail — Detail.
// Результат: результат операции stateHandlers.
/** @typedef {import('./cms-store.js').State} State */
/** @template {{status:string, draft:unknown, published:unknown,editVersion:number}} T
 * @param {string} target
 * @param {'news'|'update'} kind
 * @param {ReturnType<typeof import('./cms-store.js').createCmsStore>} access
 * @param {(request:Request)=>Response|undefined} denied
 * @param {(state:State,id:string)=>T|null} record
 * @param {(item:T|null)=>Response} detail */
export function stateHandlers(target, kind, access, denied, record, detail) {
  // change — применяет правку пользователя.
  // Вход: request — данные обрабатываемого запроса; id — ключ искомого объекта; action — выбранное действие.
  // Результат: Promise — результат операции change.
  /** @param {Request} request @param {string} id @param {'discard'|'unpublish'|'unschedule'} action */
  async function change(request, id, action) {
    const error = denied(request);
    if (error) {
      return error;
    }
    const tag = request.headers.get('If-Match');
    if (tag === null) {
      return fail(428, 'Требуется версия записи.');
    }
    if (!/^"[1-9]\d*"$/.test(tag)) {
      return fail(400, 'Некорректная версия.');
    }
    const key = kind + ':' + id;
    if (action === 'unschedule' && import.meta.env.VITE_SHARED_PUBLICATIONS) {
      const planned = await access((state) => state.schedules[key]);
      if (planned && tag === JSON.stringify(String(planned.editVersion - 1))) {
        try {
          if (!(await cancelDelivery(key, planned.editVersion))) {
            return fail(409, 'Публикация уже выполнена. Обновите запись.');
          }
        } catch {
          return fail(
            503,
            'Не удалось подтвердить отмену расписания. Проверьте соединение.',
          );
        }
      }
    }
    const response = await access((state) => {
      const current = record(state, id);
      if (!current) {
        return fail(404, 'Материал не найден.');
      }
      if (tag !== JSON.stringify(String(current.editVersion))) {
        return fail(412, 'Версия записи изменилась.');
      }
      if (action === 'unschedule') {
        const drafts = kind === 'news' ? state.drafts : state.updateDrafts;
        const draft = drafts.find((row) => row.id === id);
        if (current.status !== 'scheduled' || !draft) {
          return fail(409, 'Публикация не запланирована.');
        }
        delete state.schedules[key];
        draft.editVersion += 1;
        return detail(record(state, id));
      }
      if (current.status !== 'published' || !current.published) {
        return fail(409, 'Материал не опубликован.');
      }
      if (action === 'discard') {
        if (!current.draft) {
          return fail(409, 'Нет сохранённых правок.');
        }
        if (kind === 'news') {
          state.drafts = state.drafts.filter((row) => row.id !== id);
        } else {
          state.updateDrafts = state.updateDrafts.filter(
            (row) => row.id !== id,
          );
        }
      }
      // Статус меняет версию записи, но не создаёт содержательную редакцию.
      state.materials[key] = {
        kind,
        id,
        editVersion: current.editVersion + 1,
        hidden: action === 'unpublish',
      };
      return detail(record(state, id));
    }, true);
    if (response.ok && action === 'unschedule') {
      forgetPlan(key);
    }
    if (response.ok && action === 'unpublish') {
      await deliverPublications(access, key);
    }
    return response;
  }
  return [
    http.post(target + '/unschedule', ({ request, params }) =>
      change(request, String(params.id), 'unschedule'),
    ),
    http.post(target + '/unpublish', ({ request, params }) =>
      change(request, String(params.id), 'unpublish'),
    ),
    http.delete(target + '/draft', ({ request, params }) =>
      change(request, String(params.id), 'discard'),
    ),
  ];
}
