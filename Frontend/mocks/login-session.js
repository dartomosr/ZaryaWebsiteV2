import { http, HttpResponse } from 'msw/http';

const storageKey = 'zarya-mock-login-session';
const headers = { 'Cache-Control': 'no-store' };
export const profile = {
  id: 'mock-user-001',
  username: 'zarya_test',
  displayName: 'Тестовый пользователь',
  email: 'zarya@example.test',
  emailVerified: true,
  role: 'user',
  twoFactorEnabled: false,
  avatarUrl: null,
  pendingEmail: null,
  createdAt: '2026-01-15T12:00:00Z',
};

export function startMockLogin() {
  const expiresAt = new Date(Date.now() + 8 * 60 * 60 * 1000).toISOString();
  window.sessionStorage.setItem(storageKey, expiresAt);
}

export function endMockLogin() {
  window.sessionStorage.removeItem(storageKey);
}

export function readExpiry() {
  const saved = window.sessionStorage.getItem(storageKey);
  if (saved === 'active') {
    startMockLogin();
    return window.sessionStorage.getItem(storageKey);
  }
  return saved && Date.parse(saved) > Date.now() ? saved : null;
}

/** @param {string} baseUrl */
export function accountHandlers(baseUrl) {
  return [
    http.get(new URL('auth/session', baseUrl).href, () => {
      const expiresAt = readExpiry();
      const active = Boolean(expiresAt);
      return HttpResponse.json(
        {
          state: active ? 'active' : 'anonymous',
          user: active ? profile : null,
          capabilities: {
            canComment: active,
            canReact: active,
            canUseCms: false,
            canModerate: false,
            canManageUsers: false,
          },
          expiresAt,
          nextStep: null,
        },
        { headers },
      );
    }),
    http.get(new URL('me', baseUrl).href, () => {
      if (!readExpiry()) {
        return HttpResponse.json(
          { code: 'UNAUTHORIZED', message: 'Sign in to continue.' },
          { status: 401, headers },
        );
      }
      return HttpResponse.json(profile, { headers });
    }),
  ];
}
