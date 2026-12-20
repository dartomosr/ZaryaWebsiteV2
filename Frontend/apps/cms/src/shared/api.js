import { createAuthApi } from '@zarya/auth';
export function apiBaseUrl() {
  const configuredBase = import.meta.env.VITE_API_BASE_URL || '/api/';
  const baseUrl = new URL(configuredBase, window.location.origin).href;
  if (baseUrl.endsWith('/')) {
    return baseUrl;
  }

  return baseUrl + '/';
}

export const auth = createAuthApi(apiBaseUrl);
