// Модуль presskit-archive.js — операции раздела mocks.
export const previewSnapshot = 'zarya-preview';

export const archiveName = 'zarya-presskit-preview.zip';
// archiveHeaders — формирует заголовки скачиваемого архива.
// Вход: size — Size.
// Результат: объект с полями ETag.
/** @param {number} size */
export function archiveHeaders(size) {
  return {
    'Content-Type': 'application/zip',
    'Content-Disposition': 'attachment; filename="Zarya-PressKit.zip"',
    'Content-Length': String(size),
    'Cache-Control': 'public, max-age=31536000, immutable',
    ETag: '"zarya-preview-v1"',
  };
}
