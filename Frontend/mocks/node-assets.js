import { readFile } from 'node:fs/promises';
/** @param {string} name */
export async function loadAsset(name) {
  try {
    const contents = await readFile(
      new URL('./assets/' + name, import.meta.url),
    );
    return Uint8Array.from(contents).buffer;
  } catch (error) {
    if (/** @type {NodeJS.ErrnoException} */ (error).code !== 'ENOENT') {
      throw error;
    }
    return undefined;
  }
}
