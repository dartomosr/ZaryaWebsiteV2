import { mediaId } from '../../shared/markdown/index.js';
export const sections = [
  { key: 'newFeatures', title: 'Нововведения' },
  { key: 'changes', title: 'Изменения' },
  { key: 'fixes', title: 'Исправления' },
  { key: 'balance', title: 'Баланс' },
];
export const titles = sections.map((section) => section.title);
export const limit = 30000;
export const emptyUpdate = {
  version: '',
  title: '',
  summary: '',
  releaseDate: '',
  coverMediaId: /** @type {string|null} */ (null),
  sections: /** @type {Record<string,string>} */ ({}),
};
/** @typedef {typeof emptyUpdate} Update */
/** @param {Update} form */
export function filled(form) {
  return sections.filter(({ key }) => form.sections[key]?.trim());
}
/** @param {Update} form */
export function issues(form) {
  const errors = [];
  if (!form.version.trim()) {
    errors.push('Укажите версию.');
  }
  if (!form.title.trim()) {
    errors.push('Введите название.');
  }
  if (!form.summary.trim()) {
    errors.push('Добавьте краткое описание.');
  }
  if (!filled(form).length) {
    errors.push('Заполните хотя бы один раздел.');
  }
  for (const { key, title } of sections) {
    if (form.sections[key]?.length > limit) {
      errors.push('Сократите раздел «' + title + '» до 30 000 символов.');
    }
  }
  return errors;
}

/** @param {import('./api.js').RecordItem} [item] @returns {Update} */
export function fields(item) {
  const source = item?.draft ?? item?.published;
  const url = item?.published?.coverUrl;
  return {
    version: source?.version ?? '',
    title: source?.title ?? '',
    summary: source?.summary ?? '',
    releaseDate: source?.releaseDate ?? '',
    coverMediaId: item?.draft
      ? (item.draft.coverMediaId ?? null)
      : (url && mediaId(url)) || null,
    sections: source?.sections ?? {},
  };
}
/** @param {Update} a @param {Update} b */
export function equal(a, b) {
  return (
    a.version === b.version &&
    a.title === b.title &&
    a.summary === b.summary &&
    a.releaseDate === b.releaseDate &&
    a.coverMediaId === b.coverMediaId &&
    sections.every(
      ({ key }) => (a.sections[key] ?? '') === (b.sections[key] ?? ''),
    )
  );
}
/** @param {import('./api.js').RecordItem} item */
export function hasEdits(item) {
  return Boolean(
    item.published &&
    item.draft &&
    !equal(fields(item), fields({ ...item, draft: null })),
  );
}
