export const previewSnapshot = 'zarya-preview';

export const archiveName = 'zarya-presskit-preview.zip';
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
