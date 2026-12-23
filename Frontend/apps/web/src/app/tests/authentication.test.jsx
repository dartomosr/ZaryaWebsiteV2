// Модуль authentication.test.jsx — автоматические проверки.
import { fireEvent, screen, waitFor } from '@testing-library/react';
import { http, HttpResponse } from 'msw/http';
import { expect, test, vi } from 'vitest';
import {
  endMockLogin,
  startMockLogin,
} from '../../../../../mocks/login-session.js';
import { server } from '../../../../../mocks/server.js';
import { renderWithProviders } from '../../shared/tests/renderWithProviders.jsx';
import App from '../App.jsx';

// Название: профиль гостя в MSW возвращает ошибку API.
// Что делает: воспроизводит сценарий в тестовом окружении и проверяет поведение приложения.
// Вход: Тестовые данные, ответы сервера и действия, заданные в теле теста.
// Результат: профиль гостя в MSW возвращает ошибку API.
test('профиль гостя в MSW возвращает ошибку API', async () => {
  endMockLogin();
  const response = await fetch('http://localhost:3000/api/me');
  expect(response.status).toBe(401);
  expect(await response.json()).toEqual({
    code: 'UNAUTHORIZED',
    message: 'Sign in to continue.',
  });
});

// Название: после ошибки сессии можно повторить проверку без нового входа.
// Что делает: воспроизводит сценарий в тестовом окружении и проверяет поведение приложения.
// Вход: Тестовые данные, ответы сервера и действия, заданные в теле теста.
// Результат: после ошибки сессии можно повторить проверку без нового входа.
test('после ошибки сессии можно повторить проверку без нового входа', async () => {
  server.use(
    http.get(
      'http://localhost:3000/api/auth/session',
      () => HttpResponse.error(),
      { once: true },
    ),
  );
  renderWithProviders(<App />, '/login');
  fireEvent.click(
    await screen.findByRole('button', { name: 'Повторить запрос' }),
  );
  expect(await screen.findByRole('button', { name: 'Войти' })).toBeEnabled();
  expect(screen.queryByRole('alert')).not.toBeInTheDocument();
});

// Название: маршрут входа предлагает перейти в Keycloak.
// Что делает: воспроизводит сценарий в тестовом окружении и проверяет поведение приложения.
// Вход: Тестовые данные, ответы сервера и действия, заданные в теле теста.
// Результат: маршрут входа предлагает перейти в Keycloak.
test('маршрут входа предлагает перейти в Keycloak', async () => {
  renderWithProviders(<App />, '/login');

  expect(
    screen.getByRole('heading', { level: 1, name: 'Вход в аккаунт' }),
  ).toBeInTheDocument();
  expect(screen.getByRole('link', { name: 'Вход' })).toHaveAttribute(
    'aria-current',
    'page',
  );
  expect(
    await screen.findByRole('button', { name: 'Войти' }),
  ).toBeInTheDocument();
});

// Название: обычный режим после возврата на вход открывает профиль и завершает сессию через API.
// Что делает: воспроизводит сценарий в тестовом окружении и проверяет поведение приложения.
// Вход: Тестовые данные, ответы сервера и действия, заданные в теле теста.
// Результат: обычный режим после возврата на вход открывает профиль и завершает сессию через API.
test('обычный режим после возврата на вход открывает профиль и завершает сессию через API', async () => {
  const scrollTo = vi.spyOn(window, 'scrollTo').mockImplementation(() => {});
  const logoutRequest = vi.fn();
  server.use(
    http.get('http://localhost:3000/api/auth/csrf', () =>
      HttpResponse.json({ token: 'test-csrf-token' }),
    ),
    http.post('http://localhost:3000/api/auth/logout', ({ request }) => {
      logoutRequest(request.headers.get('X-CSRF-Token'));
      endMockLogin();
      return new HttpResponse(null, { status: 204 });
    }),
  );

  try {
    startMockLogin();
    renderWithProviders(<App />, '/login');
    expect(
      await screen.findByText('zarya@example.test', { exact: true }),
    ).toBeVisible();
    expect(screen.getByRole('link', { name: 'Профиль' })).toHaveAttribute(
      'href',
      '/profile',
    );
    expect(
      screen.queryByText('Ответ /api/auth/session'),
    ).not.toBeInTheDocument();
    fireEvent.click(screen.getByRole('button', { name: 'Выйти' }));
    expect(await screen.findByRole('button', { name: 'Войти' })).toBeEnabled();
    expect(logoutRequest).toHaveBeenCalledWith('test-csrf-token');
  } finally {
    endMockLogin();
    scrollTo.mockRestore();
  }
});

// Название: тестовый вход открывает профиль без отладки и сохраняется до выхода.
// Что делает: воспроизводит сценарий в тестовом окружении и проверяет поведение приложения.
// Вход: Тестовые данные, ответы сервера и действия, заданные в теле теста.
// Результат: тестовый вход открывает профиль без отладки и сохраняется до выхода.
test('тестовый вход открывает профиль без отладки и сохраняется до выхода', async () => {
  const scrollTo = vi.spyOn(window, 'scrollTo').mockImplementation(() => {});
  try {
    const app = (
      <App mockAuth={{ startLogin: startMockLogin, logout: endMockLogin }} />
    );
    const firstVisit = renderWithProviders(app, '/login');
    const login = screen.getByRole('button', { name: 'Войти' });
    await waitFor(() => expect(login).toBeEnabled());
    fireEvent.click(login);
    expect(
      await screen.findByRole('heading', { name: 'Профиль', level: 1 }),
    ).toBeVisible();
    expect(screen.getByRole('link', { name: 'Профиль' })).toHaveAttribute(
      'aria-current',
      'page',
    );
    expect(
      await screen.findByText('zarya@example.test', { exact: true }),
    ).toBeVisible();
    expect(screen.queryByText('Ответ /api/me')).not.toBeInTheDocument();
    expect(
      screen.queryByRole('group', { name: 'Вид профиля' }),
    ).not.toBeInTheDocument();
    expect(screen.getByText('@zarya_test')).toBeVisible();
    expect(screen.getByText('Подтверждена')).toBeVisible();
    expect(screen.getByText('Отключена')).toBeVisible();
    fireEvent.click(screen.getByRole('link', { name: 'Новости' }));
    expect(
      await screen.findByRole('heading', { name: 'Новости', level: 1 }),
    ).toBeVisible();
    const profileLink = screen.getByRole('link', { name: 'Профиль' });
    expect(profileLink).toHaveAttribute('href', '/profile');
    expect(profileLink).not.toHaveAttribute('aria-current');
    firstVisit.unmount();

    const secondVisit = renderWithProviders(app, '/news');
    fireEvent.click(await screen.findByRole('link', { name: 'Профиль' }));
    fireEvent.click(await screen.findByRole('button', { name: 'Выйти' }));
    expect(await screen.findByRole('button', { name: 'Войти' })).toBeVisible();
    expect(screen.getByRole('link', { name: 'Вход' })).toHaveAttribute(
      'href',
      '/login',
    );
    secondVisit.unmount();

    renderWithProviders(app, '/profile');
    expect(await screen.findByRole('button', { name: 'Войти' })).toBeVisible();
  } finally {
    endMockLogin();
    scrollTo.mockRestore();
  }
});

// Название: по истечении сессии шапка переключается на вход без смены страницы.
// Что делает: воспроизводит сценарий в тестовом окружении и проверяет поведение приложения.
// Вход: Тестовые данные, ответы сервера и действия, заданные в теле теста.
// Результат: по истечении сессии шапка переключается на вход без смены страницы.
test('по истечении сессии шапка переключается на вход без смены страницы', async () => {
  const expiresAt = new Date(Date.now() + 1200).toISOString();
  window.sessionStorage.setItem('zarya-mock-login-session', expiresAt);

  try {
    renderWithProviders(<App />, '/news');
    expect(await screen.findByRole('link', { name: 'Профиль' })).toBeVisible();
    expect(
      await screen.findByRole('link', { name: 'Вход' }, { timeout: 2500 }),
    ).toBeVisible();
    expect(
      screen.getByRole('heading', { name: 'Новости', level: 1 }),
    ).toBeVisible();
  } finally {
    endMockLogin();
  }
});
