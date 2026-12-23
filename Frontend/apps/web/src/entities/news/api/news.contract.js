// Модуль news.contract.js — операции раздела api.
// DTO соответствует NewsResponse из OpenAPI.
/**
 * @typedef {Object} NewsSummaryDto
 * @property {string} id
 * @property {string} title
 * @property {string} summary
 * @property {string | null} coverUrl
 * @property {string} publishedAt
 */

/** @typedef {NewsSummaryDto & {
 *   coverAlt?: string,
 *   coverCaption?: string,
 *   commentsEnabled?: boolean,
 *   bodyMarkdown?: string,
 * }} NewsPublication */

/**
 * @typedef {Object} ApiErrorDto
 * @property {string} code
 * @property {string} message
 * @property {Record<string, string[]>} [errors]
 */

export {};
