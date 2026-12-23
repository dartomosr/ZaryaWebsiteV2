// Модуль api.js — операции раздела config.
// apiBaseUrl — строит базовый адрес серверного API.
// Вход: нет параметров.
// Результат: результат операции apiBaseUrl.
export function apiBaseUrl() {
  const configuredBase = import.meta.env.VITE_API_BASE_URL || '/api/';
  const baseUrl = new URL(configuredBase, window.location.origin).href;
  if (baseUrl.endsWith('/')) {
    return baseUrl;
  }

  return baseUrl + '/';
}
