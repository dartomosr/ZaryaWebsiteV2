// Модуль account.test.jsx — автоматические проверки.
import { fireEvent, screen, waitFor } from '@testing-library/react';
import { afterEach, expect, test, vi } from 'vitest';
import { http, HttpResponse } from 'msw/http';
import {
  mockAuth,
  startMockLogin,
  endMockLogin,
  snapshot,
} from '../../../../../mocks/login-session.js';
import { server } from '../../../../../mocks/server.js';
import { renderWithProviders } from '../../shared/tests/renderWithProviders.jsx';
import { accountApi } from '../../entities/session/index.js';
import App from '../App.jsx';

afterEach(() => {
  endMockLogin();
  vi.restoreAllMocks();
});

// openProfile — открывает профиль.
// Вход: нет параметров.
// Результат: без возвращаемого значения.
function openProfile() {
  vi.spyOn(window, 'scrollTo').mockImplementation(() => {});
  renderWithProviders(<App mockAuth={mockAuth} />, '/profile');
}
// click — обрабатывает нажатие на элемент.
// Вход: name — имя поля или ресурса.
// Результат: Promise — без возвращаемого значения.
/** @param {string} name */
async function click(name) {
  const button = await screen.findByRole('button', { name });
  await waitFor(() => expect(button).toBeEnabled());
  fireEvent.click(button);
}
// fill — заполняет данные формы.
// Вход: label — Label; value — проверяемое значение.
// Результат: без возвращаемого значения.
/** @param {string} label @param {string} value */
function fill(label, value) {
  fireEvent.change(screen.getByLabelText(label), { target: { value } });
}
const otp = /** @type {const} */ ({ method: 'totp', code: '123456' });
const password = 'Zarya123';

// Название: регистрация не создаёт сессию, до подтверждения почты профиль недоступен.
// Что делает: воспроизводит сценарий в тестовом окружении и проверяет поведение приложения.
// Вход: Тестовые данные, ответы сервера и действия, заданные в теле теста.
// Результат: регистрация не создаёт сессию, до подтверждения почты профиль недоступен.
test('регистрация не создаёт сессию, до подтверждения почты профиль недоступен', async () => {
  const data = {
    username: 'new_reader',
    email: 'new@example.test',
    displayName: 'Новый читатель',
    password,
  };
  await accountApi.register(data);
  expect(snapshot().state).toBe('anonymous');
  await expect(
    accountApi.register({
      ...data,
      username: 'NEW_READER',
      email: 'next@example.test',
    }),
  ).rejects.toThrow(/заняты/);
  startMockLogin(data.username);
  openProfile();
  await click('Отправить письмо повторно');
  await screen.findByText('Письмо отправлено.');
  expect(screen.queryByText('@new_reader')).toBeNull();
  fill('Токен из письма', 'verify-new_reader');
  await click('Подтвердить почту');
  expect(await screen.findByText('@new_reader')).toBeVisible();
  await expect(accountApi.verify('verify-new_reader')).rejects.toThrow(
    /использован/,
  );
});

// Название: ошибка обновления сохраняет ввод, повтор обновляет имя и сессию.
// Что делает: воспроизводит сценарий в тестовом окружении и проверяет поведение приложения.
// Вход: Тестовые данные, ответы сервера и действия, заданные в теле теста.
// Результат: ошибка обновления сохраняет ввод, повтор обновляет имя и сессию.
test('ошибка обновления сохраняет ввод, повтор обновляет имя и сессию', async () => {
  startMockLogin();
  openProfile();
  await click('Изменить профиль');
  fill('Отображаемое имя', 'Мира');
  server.use(
    http.patch(
      'http://localhost:3000/api/me',
      () => new HttpResponse(null, { status: 503 }),
      { once: true },
    ),
  );
  await click('Сохранить');
  await screen.findByRole('alert');
  expect(screen.getByLabelText('Отображаемое имя')).toHaveValue('Мира');
  await click('Сохранить');
  expect(await screen.findByText('Мира')).toBeVisible();
  expect(snapshot().user?.displayName).toBe('Мира');
});

// Название: сотрудник получает права только после второго фактора и не может отключить его.
// Что делает: воспроизводит сценарий в тестовом окружении и проверяет поведение приложения.
// Вход: Тестовые данные, ответы сервера и действия, заданные в теле теста.
// Результат: сотрудник получает права только после второго фактора и не может отключить его.
test('сотрудник получает права только после второго фактора и не может отключить его', async () => {
  startMockLogin('admin');
  expect(snapshot().capabilities.canUseCms).toBe(false);
  await expect(accountApi.challenge({ ...otp, code: 'bad' })).rejects.toThrow(
    /Неверный/,
  );
  await accountApi.challenge(otp);
  expect(snapshot().capabilities).toMatchObject({
    canUseCms: true,
    canModerate: true,
    canManageUsers: true,
  });
  await expect(accountApi.disable(password, otp)).rejects.toThrow();
});

// Название: после восстановления второго фактора модератор заново проходит настройку.
// Что делает: воспроизводит сценарий в тестовом окружении и проверяет поведение приложения.
// Вход: Тестовые данные, ответы сервера и действия, заданные в теле теста.
// Результат: после восстановления второго фактора модератор заново проходит настройку.
test('после восстановления второго фактора модератор заново проходит настройку', async () => {
  await accountApi.recoverFactor('factor-moderator');
  startMockLogin('moderator');
  expect(snapshot().state).toBe('two_factor_setup_required');
  expect(snapshot().capabilities.canModerate).toBe(false);
  await accountApi.setup();
  await expect(accountApi.confirm('bad')).rejects.toThrow();
  const codes = await accountApi.confirm('123456');
  expect(codes.length).toBeGreaterThan(0);
  expect(snapshot().capabilities.canModerate).toBe(true);
  expect(snapshot().capabilities.canUseCms).toBe(false);
  await expect(accountApi.confirm('123456')).rejects.toThrow();
});

// Название: сброс пароля отзывает доступ, сохраняет 2FA, резервный код одноразовый.
// Что делает: воспроизводит сценарий в тестовом окружении и проверяет поведение приложения.
// Вход: Тестовые данные, ответы сервера и действия, заданные в теле теста.
// Результат: сброс пароля отзывает доступ, сохраняет 2FA, резервный код одноразовый.
test('сброс пароля отзывает доступ, сохраняет 2FA, резервный код одноразовый', async () => {
  startMockLogin('protected_user');
  await accountApi.challenge(otp);
  const pass = 'NewPassword8';
  await accountApi.resetPassword('password-protected_user', pass);
  expect(snapshot().state).toBe('anonymous');
  await expect(
    accountApi.resetPassword('password-protected_user', pass),
  ).rejects.toThrow();
  startMockLogin('protected_user');
  expect(snapshot().state).toBe('two_factor_required');
  await accountApi.challenge(otp);
  const [code] = await accountApi.rotate(pass, otp);
  startMockLogin('protected_user');
  await accountApi.challenge({ method: 'recovery_code', code });
  startMockLogin('protected_user');
  await expect(
    accountApi.challenge({ method: 'recovery_code', code }),
  ).rejects.toThrow();
});

// Название: запрет значение из набора оставляет профиль и чтение.
// Что делает: воспроизводит сценарий в тестовом окружении и проверяет поведение приложения.
// Вход: Тестовые данные, ответы сервера и действия, заданные в теле теста.
// Результат: запрет каждое значение из набора оставляет профиль и чтение.
test.each(['temporary', 'permanent'])(
  'запрет %s оставляет профиль и чтение',
  async (username) => {
    startMockLogin(username);
    expect(snapshot().capabilities.canComment).toBe(false);
    openProfile();
    await screen.findByText('@' + username);
    const url = 'http://localhost:3000/api/updates/mock-update-1/comments';
    expect((await fetch(url)).status).toBe(200);
    const response = await fetch(url, {
      method: 'POST',
      headers: { 'X-CSRF-Token': 'mock-account-csrf' },
    });
    expect(response.status).toBe(403);
  },
);

// Название: владелец не может удалить аккаунт до передачи прав.
// Что делает: воспроизводит сценарий в тестовом окружении и проверяет поведение приложения.
// Вход: Тестовые данные, ответы сервера и действия, заданные в теле теста.
// Результат: владелец не может удалить аккаунт до передачи прав.
test('владелец не может удалить аккаунт до передачи прав', async () => {
  startMockLogin('owner');
  await accountApi.challenge(otp);
  openProfile();
  await click('Открыть →');
  expect(screen.getByText(/Сначала передайте/)).toBeVisible();
  await expect(
    accountApi.remove(password, 'erase_text', otp),
  ).rejects.toThrow();
  expect(snapshot().state).toBe('active');
});

// Название: удаление значение из набора сохраняет чужой ответ.
// Что делает: воспроизводит сценарий в тестовом окружении и проверяет поведение приложения.
// Вход: Тестовые данные, ответы сервера и действия, заданные в теле теста.
// Результат: удаление каждое значение из набора сохраняет чужой ответ.
test.each(['erase_text', 'keep_anonymized'])(
  'удаление %s сохраняет чужой ответ',
  async (choice) => {
    const username = 'reader_' + choice;
    await accountApi.register({
      username,
      displayName: 'Автор',
      password,
      email: username + '@example.test',
    });
    await accountApi.verify('verify-' + username);
    startMockLogin(username);
    const url = 'http://localhost:3000/api/updates/mock-update-3/comments';
    /** @param {string|null} rootId */
    async function post(rootId) {
      const response = await fetch(url, {
        method: 'POST',
        headers: {
          'X-CSRF-Token': 'mock-account-csrf',
          'Content-Type': 'application/json',
        },
        body: JSON.stringify({
          rootId,
          replyToCommentId: rootId,
          text: rootId ? 'Ответ' : 'Корень',
        }),
      });
      expect(response.status).toBe(201);
      return response.json();
    }
    const { id } = await post(null);
    startMockLogin();
    await post(id);
    startMockLogin(username);
    await expect(accountApi.remove('wrong', choice)).rejects.toThrow();
    await accountApi.remove(password, choice);
    expect(snapshot().state).toBe('anonymous');
    const rows = await (await fetch(url)).json();
    expect(rows.items).toContainEqual(
      expect.objectContaining({
        id,
        repliesCount: 1,
        author: expect.objectContaining({ id: null, deleted: true }),
        text: choice === 'erase_text' ? null : 'Корень',
      }),
    );
    const replies = await (
      await fetch('http://localhost:3000/api/comments/' + id + '/replies')
    ).json();
    expect(replies.items[0].text).toBe('Ответ');
  },
);
