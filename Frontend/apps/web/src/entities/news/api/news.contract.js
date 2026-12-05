// DTO соответствует NewsResponse из OpenAPI.
/**
 * @typedef {Object} NewsSummaryDto
 * @property {string} id
 * @property {string} title
 * @property {string} summary
 * @property {string} coverUrl
 * @property {string} publishedAt
 */

/** @typedef {Omit<NewsSummaryDto, 'coverUrl'> & {
 *   coverUrl: string | null,
 *   coverAlt?: string,
 *   coverCaption?: string,
 *   bodyMarkdown?: string,
 * }} NewsPublication */

/**
 * @typedef {Object} ApiErrorDto
 * @property {string} code
 * @property {string} message
 * @property {Record<string, string[]>} [errors]
 */

export {};
