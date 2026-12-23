// Модуль api.js — операции раздела updates.
import { contentApi } from '../../shared/contentApi.js';
export const statuses = {
  draft: 'Черновик',
  published: 'Опубликовано',
  unpublished: 'Снято с публикации',
  scheduled: 'Запланировано',
  trashed: 'В корзине',
};
// validate — проверяет входные данные.
// Вход: item — текущая запись.
// Результат: результат операции validate.
/** @typedef {{version:string,title:string,summary:string,releaseDate:string|null,coverMediaId:string|null,sections:Record<string,string>}} Draft */
/** @typedef {{id:string,status:keyof typeof statuses,draft:Partial<Draft>|null,published:(Omit<Draft,'coverMediaId'> & {id:string,coverUrl:string|null,publishedAt:string,commentsEnabled:boolean})|null,editVersion:number,scheduledAt:string|null,commentsEnabled:boolean}} RecordItem */
/** @param {RecordItem} item */
function validate(item) {
  path(item.id);
  const { draft, published, status, editVersion } = item;
  const invalid = 'Некорректные данные обновления.';
  if (
    !Object.hasOwn(statuses, status) ||
    !Number.isSafeInteger(editVersion) ||
    editVersion < 1 ||
    typeof item.commentsEnabled !== 'boolean' ||
    (item.scheduledAt !== null &&
      !Number.isFinite(Date.parse(item.scheduledAt)))
  ) {
    throw new Error(invalid);
  }
  if (
    draft !== null &&
    (!draft ||
      (draft.coverMediaId != null && typeof draft.coverMediaId !== 'string'))
  ) {
    throw new Error(invalid);
  }
  if (
    published !== null &&
    (!published ||
      published.id !== item.id ||
      !published.sections ||
      !('releaseDate' in published) ||
      typeof published.commentsEnabled !== 'boolean' ||
      typeof published.version !== 'string' ||
      typeof published.title !== 'string' ||
      typeof published.summary !== 'string' ||
      !Number.isFinite(Date.parse(published.publishedAt)) ||
      (published.coverUrl !== null && typeof published.coverUrl !== 'string'))
  ) {
    throw new Error(invalid);
  }
  for (const value of [draft, published]) {
    if (value === null) {
      continue;
    }
    if (typeof value !== 'object' || Array.isArray(value)) {
      throw new Error(invalid);
    }
    for (const key of /** @type {const} */ (['version', 'title', 'summary'])) {
      if (key in value && typeof value[key] !== 'string') {
        throw new Error(invalid);
      }
    }
    const { sections, releaseDate } = value;
    if (
      releaseDate != null &&
      (!/^\d{4}-\d\d-\d\d$/.test(releaseDate) ||
        !Number.isFinite(Date.parse(releaseDate)) ||
        new Date(releaseDate).toISOString().slice(0, 10) !== releaseDate)
    ) {
      throw new Error(invalid);
    }
    if (
      'sections' in value &&
      (!sections ||
        typeof sections !== 'object' ||
        Array.isArray(sections) ||
        Object.entries(sections).some(
          ([key, text]) =>
            !['newFeatures', 'changes', 'fixes', 'balance'].includes(key) ||
            typeof text !== 'string',
        ))
    ) {
      throw new Error(invalid);
    }
  }
  return item;
}
export const {
  list: listUpdates,
  get: getUpdate,
  save: saveUpdate,
  publish: publishUpdate,
  schedule: scheduleUpdate,
  changeState: changeUpdateState,
  path,
} = contentApi(
  'cms/updates',
  validate,
  /** @param {Partial<Draft>} draft */ (draft) => ({
    ...draft,
    releaseDate: draft.releaseDate || null,
  }),
);
