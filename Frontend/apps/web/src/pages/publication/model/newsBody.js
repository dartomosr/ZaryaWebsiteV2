/** @param {string} text */
function comparableText(text) {
  return text
    .replace(/^[\t ]{0,3}#{1,6}[\t ]+/gm, '')
    .replace(/\*{1,3}|_{1,3}/g, '')
    .replace(/[\p{Extended_Pictographic}\uFE0F]+$/gu, '')
    .trim()
    .replace(/\s+/g, ' ')
    .toLowerCase();
}

/**
 * The imported archive can repeat the title as the opening Markdown block.
 * @param {{ title: string, bodyMarkdown?: string }} item
 */
export function newsBody({ title, bodyMarkdown = '' }) {
  const opening = bodyMarkdown.trimStart();
  const separator = /\r?\n[\t ]*\r?\n/.exec(opening);
  const first = separator ? opening.slice(0, separator.index) : opening;

  if (comparableText(first) === comparableText(title)) {
    return opening.slice(first.length).trimStart();
  }

  return opening;
}
