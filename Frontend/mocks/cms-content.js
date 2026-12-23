// Модуль cms-content.js — операции раздела mocks.
import { fromMarkdown } from 'mdast-util-from-markdown';
// images — изображения.
// Вход: draft — редактируемая версия; baseUrl — Base Url; strict — Strict.
// Результат: результат операции images.
/** @param { {bodyMarkdown?:string,coverMediaId?:string|null} } draft @param {string} baseUrl */
export function images(draft, baseUrl, strict = false) {
  const ids = new Set(draft.coverMediaId ? [draft.coverMediaId] : []);
  const definitions = new Map();
  /** @type {(import('mdast').Image|import('mdast').ImageReference)[]} */
  const refs = [];
  // visit — обходит узлы синтаксического дерева.
  // Вход: node — текущий узел.
  // Результат: без возвращаемого значения.
  /** @param {import('mdast').Root|import('mdast').RootContent} node */
  function visit(node) {
    if (node.type === 'definition' && !definitions.has(node.identifier)) {
      definitions.set(node.identifier, node.url);
    }
    if (node.type === 'image' || node.type === 'imageReference') {
      refs.push(node);
    }
    if ('children' in node) {
      node.children.forEach(visit);
    }
  }
  visit(fromMarkdown(draft.bodyMarkdown ?? ''));
  for (const node of refs) {
    const src =
      node.type === 'image' ? node.url : definitions.get(node.identifier);
    if (!src && strict) {
      return null;
    }
    if (!src) {
      continue;
    }
    try {
      const url = new URL(src, baseUrl);
      const match = /^\/api\/images\/([^/]+)$/.exec(url.pathname);
      if (
        match &&
        url.origin === new URL(baseUrl).origin &&
        !url.search &&
        !url.hash &&
        !url.username &&
        !url.password
      ) {
        ids.add(decodeURIComponent(match[1]));
      } else if (strict) {
        return null;
      }
    } catch {
      if (strict) {
        return null;
      }
      continue;
    }
  }
  return [...ids];
}

// catalogQuery — разбирает параметры фильтрации и пагинации каталога.
// Вход: request — данные обрабатываемого запроса.
// Результат: объект с полями page, pageSize, status.
/** @param {Request} request */
export function catalogQuery(request) {
  const query = new URL(request.url).searchParams;
  const page = Number(query.get('page') ?? 1);
  const pageSize = Number(query.get('pageSize') ?? 12);
  const status = query.get('status') ?? 'all';
  if (
    !Number.isSafeInteger(page) ||
    page < 1 ||
    !Number.isInteger(pageSize) ||
    pageSize < 1 ||
    pageSize > 50 ||
    ![
      'all',
      'draft',
      'published',
      'scheduled',
      'trashed',
      'unpublished',
    ].includes(status)
  ) {
    return null;
  }
  return { page, pageSize, status };
}

// publicationDate — проверяет режим выпуска и нормализует срок в UTC.
// Вход: body — содержимое запроса.
// Результат: срок в UTC, null для немедленного выпуска или undefined при ошибке.
/** @param {unknown} body */
export function publicationDate(body) {
  if (
    !body ||
    typeof body !== 'object' ||
    Object.keys(body).length !== 2 ||
    !('mode' in body) ||
    !('scheduledAt' in body)
  ) {
    return undefined;
  }
  if (body.mode === 'now' && body.scheduledAt === null) {
    return null;
  }
  const value = body.scheduledAt;
  if (
    body.mode !== 'schedule' ||
    typeof value !== 'string' ||
    !/^\d{4}-\d\d-\d\dT\d\d:\d\d:\d\d(?:\.\d+)?(?:Z|[+-]\d\d:\d\d)$/.test(
      value,
    ) ||
    !Number.isFinite(Date.parse(value)) ||
    Date.parse(value) > Date.now() + 3650 * 86400000 ||
    new Date(value.slice(0, 10)).toISOString().slice(0, 10) !==
      value.slice(0, 10) ||
    Number(value.slice(11, 13)) > 23
  ) {
    return undefined;
  }
  return new Date(value).toISOString();
}
