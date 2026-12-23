// Модуль article-typography.js — операции раздела article.
// formatCharacters — форматирует Characters.
// Вход: text — обрабатываемый текст.
// Результат: результат операции formatCharacters.
/** @typedef {import('mdast').PhrasingContent} InlineContent */
/** @typedef {import('mdast').Text} Text */

/** @param {string} text */
function formatCharacters(text) {
  const characters = text.split('');
  const quotes = /(?<![\p{L}\p{N}/=])"(?=\S)[^"]+?(?<=\S)"(?![\p{L}\p{N}/])/gu;

  for (const match of text.matchAll(quotes)) {
    characters[match.index] = '«';
    characters[match.index + match[0].length - 1] = '»';
  }

  const dashes =
    /(?<=[а-яё»"),.!?])([ \t\u00a0\u202f]*)(?:--?|–)([ \t\u00a0\u202f]*)(?=[а-яё«"(])/giu;

  for (const { 0: dash, 1: before, 2: after, index } of text.matchAll(dashes)) {
    if (before || after) {
      characters.fill('', index, index + dash.length);
      characters[index] = '\u00a0— ';
    }
  }

  return characters;
}

// formatArticleText — форматирует Article Text.
// Вход: text — обрабатываемый текст.
// Результат: результат операции formatArticleText.
/** @param {string} text */
export function formatArticleText(text) {
  return formatCharacters(text).join('');
}

// inlineText — извлекает текст строчных элементов разметки.
// Вход: children — вложенное содержимое.
// Результат: результат операции inlineText.
/**
 * Collect text across emphasis and links while keeping inline code, images and
 * other non-text nodes out of substitutions.
 *
 * @param {InlineContent[]} children
 * @returns {(Text | null)[]}
 */
function inlineText(children) {
  return children.flatMap(
    /** @returns {(Text | null)[]} */
    (node) => {
      if (node.type === 'text') {
        return [node];
      }
      if ('children' in node) {
        return inlineText(node.children);
      }
      return [null];
    },
  );
}

// formatInlineText — форматирует Inline Text.
// Вход: children — вложенное содержимое.
// Результат: без возвращаемого значения.
/** @param {InlineContent[]} children */
function formatInlineText(children) {
  const nodes = inlineText(children);
  const text = nodes.map((node) => node?.value ?? '\ufffc').join('');
  const characters = formatCharacters(text);
  let offset = 0;

  // Keep the original offsets so punctuation can span several Markdown nodes.
  for (const node of nodes) {
    const length = node?.value.length ?? 1;
    if (node) {
      node.value = characters.slice(offset, offset + length).join('');
    }
    offset += length;
  }
}

// formatProse — форматирует Prose.
// Вход: node — текущий узел.
// Результат: без возвращаемого значения.
/** @param {import('mdast').Root | import('mdast').RootContent} node */
function formatProse(node) {
  if (node.type === 'paragraph' || node.type === 'heading') {
    formatInlineText(node.children);
  } else if ('children' in node) {
    node.children.forEach(formatProse);
  }
}

// remarkArticleTypography — применяет правила типографики к дереву статьи.
// Вход: нет параметров.
// Результат: результат операции remarkArticleTypography.
export function remarkArticleTypography() {
  return formatProse;
}
