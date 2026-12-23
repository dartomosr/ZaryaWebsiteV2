// Модуль profile.test.jsx — автоматические проверки.
import { screen } from '@testing-library/react';
import { http, HttpResponse } from 'msw/http';
import { expect, test, vi } from 'vitest';
import {
  endMockLogin,
  startMockLogin,
} from '../../../../../mocks/login-session.js';
import { server } from '../../../../../mocks/server.js';
import { renderWithProviders } from '../../shared/tests/renderWithProviders.jsx';
import App from '../App.jsx';

// Название: отказ в доступе к профилю перепроверяет сессию и возвращает на вход.
// Что делает: воспроизводит сценарий в тестовом окружении и проверяет поведение приложения.
// Вход: Тестовые данные, ответы сервера и действия, заданные в теле теста.
// Результат: отказ в доступе к профилю перепроверяет сессию и возвращает на вход.
test('отказ в доступе к профилю перепроверяет сессию и возвращает на вход', async () => {
  const scrollTo = vi.spyOn(window, 'scrollTo').mockImplementation(() => {});
  server.use(
    http.get('http://localhost:3000/api/me', () => {
      endMockLogin();
      return new HttpResponse(null, { status: 401 });
    }),
  );

  try {
    startMockLogin();
    renderWithProviders(<App />, '/profile');
    expect(
      await screen.findByRole('heading', { name: 'Вход в аккаунт', level: 1 }),
    ).toBeVisible();
    expect(
      screen.queryByRole('link', { name: 'Профиль' }),
    ).not.toBeInTheDocument();
  } finally {
    endMockLogin();
    scrollTo.mockRestore();
  }
});

// Название: некорректный ответ API профиля отображается как ошибка.
// Что делает: воспроизводит сценарий в тестовом окружении и проверяет поведение приложения.
// Вход: Тестовые данные, ответы сервера и действия, заданные в теле теста.
// Результат: некорректный ответ API профиля отображается как ошибка.
test('некорректный ответ API профиля отображается как ошибка', async () => {
  server.use(
    http.get('http://localhost:3000/api/me', () => HttpResponse.json(null)),
  );

  try {
    startMockLogin();
    renderWithProviders(<App />, '/profile');
    expect(await screen.findByRole('alert')).toHaveTextContent(
      'Не удалось получить профиль.',
    );
    expect(
      screen.getByRole('button', { name: 'Повторить запрос' }),
    ).toBeEnabled();
  } finally {
    endMockLogin();
  }
});
