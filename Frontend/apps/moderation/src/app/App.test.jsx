// Модуль App.test.jsx — автоматические проверки.
import { render, screen, fireEvent } from '@testing-library/react';
import { test, expect } from 'vitest';
import { http, HttpResponse } from 'msw/http';
import { server } from '../../../../mocks/staff-server.js';
import {
  startMockLogin,
  passChallenge,
  snapshot,
  endMockLogin,
} from '../../../../mocks/login-session.js';
import App from './App.jsx';

// Название: гостю на прямой ссылке доступен только вход.
// Что делает: воспроизводит сценарий в тестовом окружении и проверяет поведение приложения.
// Вход: Тестовые данные, ответы сервера и действия, заданные в теле теста.
// Результат: гостю на прямой ссылке доступен только вход.
test('гостю на прямой ссылке доступен только вход', async () => {
  window.history.replaceState({}, '', '/comments');
  render(<App />);
  expect(screen.queryByRole('navigation')).toBeNull();
  await screen.findByText('Войти');
  expect(screen.queryByRole('navigation')).toBeNull();
});
// Название: значение из набора видит модерацию без управления ролями до потери сеанса.
// Что делает: воспроизводит сценарий в тестовом окружении и проверяет поведение приложения.
// Вход: Тестовые данные, ответы сервера и действия, заданные в теле теста.
// Результат: каждое значение из набора видит модерацию без управления ролями до потери сеанса.
test.each(['moderator', 'admin', 'owner'])(
  '%s видит модерацию без управления ролями до потери сеанса',
  async (name) => {
    window.history.replaceState({}, '', '/#access');
    startMockLogin(name);
    passChallenge();
    render(<App />);
    await screen.findByText('Доступ подтверждён');
    expect(screen.queryByText('Пользователи')).toBeNull();
    endMockLogin();
    fireEvent.focus(window);
    await screen.findByText('Войти');
    expect(screen.queryByRole('navigation')).toBeNull();
  },
);
// Название: отказ при несогласованных данных сессии: значение из набора.
// Что делает: воспроизводит сценарий в тестовом окружении и проверяет поведение приложения.
// Вход: Тестовые данные, ответы сервера и действия, заданные в теле теста.
// Результат: отказ при несогласованных данных сессии: каждое значение из набора.
test.each(['role', 'email', 'factor', 'capability', 'expired'])(
  'отказ при несогласованных данных сессии: %s',
  async (condition) => {
    startMockLogin('moderator');
    passChallenge();
    const session = snapshot();
    if (!session.user) {
      throw new Error();
    }
    const user = { ...session.user };
    if (condition === 'role') {
      user.role = 'user';
    }
    if (condition === 'email') {
      user.emailVerified = false;
    }
    if (condition === 'factor') {
      user.twoFactorEnabled = false;
    }
    if (condition === 'capability') {
      session.capabilities.canModerate = false;
    }
    if (condition === 'expired') {
      session.expiresAt = new Date(0).toISOString();
    }
    server.use(
      http.get('http://localhost:3000/api/auth/session', () =>
        HttpResponse.json({ ...session, user }),
      ),
    );
    render(<App />);
    await screen.findByText(/Доступ (закрыт|не подтверждён)/);
    expect(screen.queryByRole('navigation')).toBeNull();
  },
);
