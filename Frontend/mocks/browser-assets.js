// Модуль browser-assets.js — операции раздела mocks.
const assets = import.meta.glob('./assets/*', {
  eager: true,
  query: '?url',
  import: 'default',
});

// loadAsset — загружает медиафайл.
// Вход: name — имя поля или ресурса.
// Результат: Promise — результат операции loadAsset.
/** @param {string} name */
export async function loadAsset(name) {
  const url = assets['./assets/' + name];
  if (typeof url !== 'string') {
    return undefined;
  }
  const response = await fetch(url);
  if (!response.ok) {
    throw new Error('Ресурс демонстрации недоступен: ' + name);
  }
  return response.arrayBuffer();
}
