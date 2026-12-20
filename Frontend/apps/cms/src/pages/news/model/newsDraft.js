import { mediaId } from '../../../shared/markdown/index.js';
/** @typedef {import('../api/news.js').Fields} Fields */
/** @param {import('../api/news.js').News} [item] @returns {Fields} */
export function fields(item) {
  const source = item?.draft ?? item?.published;
  const url = item?.published?.coverUrl;
  let coverMediaId = item?.draft?.coverMediaId ?? null;
  if (!item?.draft && url) {
    coverMediaId = mediaId(url);
  }
  return {
    title: source?.title ?? '',
    summary: source?.summary ?? '',
    bodyMarkdown: source?.bodyMarkdown ?? '',
    coverMediaId,
    coverAlt: source?.coverAlt ?? '',
    coverCaption: source?.coverCaption ?? '',
  };
}
/** @param {Fields} form */
export function payload({
  title,
  summary,
  bodyMarkdown,
  coverMediaId,
  coverAlt,
  coverCaption,
}) {
  return {
    title,
    summary,
    bodyMarkdown,
    coverMediaId,
    ...(coverMediaId && coverAlt.trim() && { coverAlt }),
    ...(coverMediaId && coverCaption.trim() && { coverCaption }),
  };
}
/** @param {import('mdast').RootContent} node @returns {string} */
function plain(node) {
  if (node.type === 'text' || node.type === 'inlineCode') {
    return node.value;
  }
  if (node.type === 'break') {
    return ' ';
  }
  if ('children' in node) {
    return node.children.map(plain).join('');
  }
  return '';
}
/** @param {string} body */
export async function firstParagraph(body) {
  const { fromMarkdown } = await import('mdast-util-from-markdown');
  for (const node of fromMarkdown(body).children) {
    if (node.type === 'paragraph') {
      const text = plain(node).replace(/\s+/g, ' ').trim();
      if (text) {
        return text.slice(0, 1000);
      }
    }
  }
  return '';
}
