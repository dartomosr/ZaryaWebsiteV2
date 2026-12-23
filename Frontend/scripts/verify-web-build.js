// Модуль verify-web-build.js — операции раздела scripts.
import { readdir, readFile } from 'node:fs/promises';
import path from 'node:path';

// Запрещаем ресурсы MSW даже при сборке с --mode mock.
const root = path.resolve('dist');
const forbidden =
  /mockServiceWorker|virtual:msw|\[MSW\]|mock-news-|mock-update-|Вымышленный материал|Тестовые данные|next-page-error|Тестовый аккаунт|password-protected_user|Zarya123|mock-account-csrf|GEZDGNBVGY3TQOJQ|zarya-mock-login-session|Отладочный вид/;
// verify — подтверждает переданные данные.
// Вход: directory — каталог.
// Результат: Promise — без возвращаемого значения.
/** @param {string} directory */
async function verify(directory) {
  for (const entry of await readdir(directory, { withFileTypes: true })) {
    const file = path.join(directory, entry.name);
    if (forbidden.test(entry.name)) {
      throw new Error(`Mock-файл в production: ${file}`);
    }
    if (entry.isDirectory()) {
      await verify(file);
    } else if (
      /\.(js|html|json|map|css)$/.test(entry.name) &&
      forbidden.test(await readFile(file, 'utf8'))
    ) {
      throw new Error(`Mock-код в production: ${file}`);
    }
  }
}
await verify(root);
console.log('Production: worker, MSW-маркеры и тестовые данные отсутствуют.');
