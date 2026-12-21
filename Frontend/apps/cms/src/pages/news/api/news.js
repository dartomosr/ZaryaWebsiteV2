import { contentApi } from '../../../shared/contentApi.js';
import { AuthError } from '@zarya/auth';
import { auth } from '../../../shared/api.js';

export const statuses = {
  draft: 'Черновик',
  published: 'Опубликована',
  unpublished: 'Снята с публикации',
  scheduled: 'Запланирована',
  trashed: 'В корзине',
};
/** @typedef {{title:string,summary:string,bodyMarkdown:string,coverMediaId:string|null,coverAlt:string,coverCaption:string}} Fields */
/** @typedef {{id:string,status:keyof typeof statuses,draft:Partial<Fields>|null,published:(Omit<Fields,'coverMediaId'|'coverAlt'|'coverCaption'> & {coverUrl:string|null,coverAlt?:string,coverCaption?:string,publishedAt:string})|null,editVersion:number,scheduledAt:string|null,commentsEnabled:boolean}} News */
const {
  list: listNews,
  get: getNews,
  save: saveNews,
  request,
  path,
  detail,
} = contentApi(
  'cms/news',
  validate,
  /** @param {Partial<Fields>} draft */ (draft) => draft,
);
export { listNews, getNews, saveNews };
/** @param {News} item */
function validate(item) {
  path(item.id);
  const { draft, published, status, editVersion } = item;
  const invalidDataMessage = 'Некорректные данные новости.';
  if (
    !Object.hasOwn(statuses, status) ||
    !Number.isSafeInteger(editVersion) ||
    editVersion < 1 ||
    typeof item.commentsEnabled !== 'boolean' ||
    (item.scheduledAt !== null &&
      !Number.isFinite(Date.parse(item.scheduledAt)))
  ) {
    throw new Error(invalidDataMessage);
  }

  if (
    draft !== null &&
    (!draft ||
      typeof draft !== 'object' ||
      Array.isArray(draft) ||
      (draft.coverMediaId != null && typeof draft.coverMediaId !== 'string'))
  ) {
    throw new Error(invalidDataMessage);
  }

  if (
    published !== null &&
    (!published ||
      typeof published.title !== 'string' ||
      typeof published.bodyMarkdown !== 'string' ||
      typeof published.summary !== 'string' ||
      !Number.isFinite(Date.parse(published.publishedAt)) ||
      (published.coverUrl !== null && typeof published.coverUrl !== 'string'))
  ) {
    throw new Error(invalidDataMessage);
  }

  if (
    [draft, published].some((value) => {
      if (!value) {
        return false;
      }
      const fields = /** @type {const} */ ([
        'title',
        'summary',
        'bodyMarkdown',
        'coverAlt',
        'coverCaption',
      ]);
      return fields.some(
        (key) => key in value && typeof value[key] !== 'string',
      );
    })
  ) {
    throw new Error(invalidDataMessage);
  }
  return item;
}
/** @param {Awaited<ReturnType<typeof getNews>>} current */
export async function publishNews(current) {
  const { item, tag } = current;
  const headers = {
    'Content-Type': 'application/json',
    'X-CSRF-Token': await auth.getCsrfToken(),
    'If-Match': tag,
  };
  const response = await request(path(item.id) + '/publish', {
    method: 'POST',
    headers,
    body: JSON.stringify({ mode: 'now', scheduledAt: null }),
  });
  const result = await detail(response, item.id);
  if (
    !result.item.published ||
    result.item.draft ||
    result.item.status !== 'published' ||
    result.item.editVersion <= item.editVersion
  ) {
    throw new Error('Публикация не подтверждена.');
  }
  return result;
}
