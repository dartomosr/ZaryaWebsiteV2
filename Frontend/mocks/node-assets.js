// Модуль node-assets.js — операции раздела mocks.
import { readFile } from 'node:fs/promises';
// loadAsset — загружает медиафайл.
// Вход: name — имя поля или ресурса.
// Результат: Promise — результат операции loadAsset.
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
