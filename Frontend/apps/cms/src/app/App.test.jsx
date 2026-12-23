// Модуль App.test.jsx — автоматические проверки.
import { render, screen, fireEvent, waitFor } from '@testing-library/react';
import { test, expect, afterEach, vi } from 'vitest';
import { http, HttpResponse } from 'msw/http';
import { server } from '../../../../mocks/staff-server.js';
import {
  startMockLogin,
  passChallenge,
  mockAuth,
  snapshot,
  accounts,
} from '../../../../mocks/login-session.js';
import {
  changeRole,
  recover,
  transfer,
  listUsers,
  getUser,
} from '../pages/users/api/directory.js';
import { auth } from '../shared/api.js';
import App from './App.jsx';

const url = 'http://localhost:3000/api/';
const roles = accounts.map((account) => account.profile.role);
afterEach(() => {
  accounts.forEach(({ profile }, index) => {
    profile.role = roles[index];
  });
  vi.restoreAllMocks();
});

// login — начинает аутентификацию пользователя.
// Вход: name — имя поля или ресурса.
// Результат: без возвращаемого значения.
/** @param {string} name */
function login(name) {
  startMockLogin(name);
  passChallenge();
}
// Название: отмена перехода из новостей сохраняет ввод и адрес.
// Что делает: воспроизводит сценарий в тестовом окружении и проверяет поведение приложения.
// Вход: Тестовые данные, ответы сервера и действия, заданные в теле теста.
// Результат: отмена перехода из новостей сохраняет ввод и адрес.
test('отмена перехода из новостей сохраняет ввод и адрес', async () => {
  login('admin');
  window.history.replaceState({}, '', '/#news/new');
  const confirm = vi.spyOn(window, 'confirm').mockReturnValue(false);
  render(<App />);
  const title = await screen.findByLabelText(
    'Заголовок',
    {},
    { timeout: 4000 },
  );
  fireEvent.change(title, { target: { value: 'Тема' } });
  window.location.hash = 'media';
  await waitFor(() => expect(confirm).toHaveBeenCalledOnce());
  expect(window.location.hash).toBe('#news/new');
  expect(screen.getByLabelText('Заголовок')).toHaveValue('Тема');
});
// Название: форматирование доступно без выделения, отмена и повтор остаются в панели статьи.
// Что делает: воспроизводит сценарий в тестовом окружении и проверяет поведение приложения.
// Вход: Тестовые данные, ответы сервера и действия, заданные в теле теста.
// Результат: форматирование доступно без выделения, отмена и повтор остаются в панели статьи.
test('форматирование доступно без выделения, отмена и повтор остаются в панели статьи', async () => {
  login('admin');
  window.history.replaceState({}, '', '/#news/new');
  render(<App />);
  const field = await screen.findByLabelText(
    'Текст статьи',
    {},
    { timeout: 4000 },
  );
  const undo = screen.getByRole('button', { name: 'Отменить' });
  const redo = screen.getByRole('button', { name: 'Повторить' });
  expect(undo).toBeDisabled();
  expect(redo).toBeDisabled();
  fireEvent.keyDown(field, { altKey: true, key: 'F10' });
  const bold = screen.getByRole('button', { name: 'Полужирный' });
  fireEvent.click(bold);
  expect(field).toHaveTextContent('**текст**');
  fireEvent.click(undo);
  expect(field).not.toHaveTextContent('**текст**');
  fireEvent.click(redo);
  expect(field).toHaveTextContent('**текст**');
});
// Название: предпросмотр показывает текущий заголовок и возвращает к исходнику.
// Что делает: воспроизводит сценарий в тестовом окружении и проверяет поведение приложения.
// Вход: Тестовые данные, ответы сервера и действия, заданные в теле теста.
// Результат: предпросмотр показывает текущий заголовок и возвращает к исходнику.
test('предпросмотр показывает текущий заголовок и возвращает к исходнику', async () => {
  // В jsdom нет нативного модального режима dialog.
  Object.assign(HTMLDialogElement.prototype, {
    /** @this {HTMLDialogElement} */
    showModal() {
      this.open = true;
    },
    /** @this {HTMLDialogElement} */
    close() {
      this.open = false;
    },
  });
  login('admin');
  window.history.replaceState({}, '', '/#news/new');
  render(<App />);
  const title = await screen.findByLabelText(
    'Заголовок',
    {},
    { timeout: 4000 },
  );
  const preview = screen.getByRole('button', { name: 'Предпросмотр' });
  expect(preview).toBeDisabled();
  fireEvent.change(title, { target: { value: 'Тест "Заря"' } });
  fireEvent.click(screen.getByText('Исходник'));
  fireEvent.click(preview);
  await screen.findByText('Тест «Заря»');
  fireEvent.click(screen.getByRole('button', { name: 'Закрыть предпросмотр' }));
  expect(screen.getByText('Исходник')).toHaveAttribute('aria-pressed', 'true');
  expect(title).toHaveValue('Тест "Заря"');
});
// Название: прямая ссылка для значение из набора не запрашивает каталог.
// Что делает: воспроизводит сценарий в тестовом окружении и проверяет поведение приложения.
// Вход: Тестовые данные, ответы сервера и действия, заданные в теле теста.
// Результат: прямая ссылка для каждое значение из набора не запрашивает каталог.
test.each(['moderator', 'zarya_test', 'unverified'])(
  'прямая ссылка для %s не запрашивает каталог',
  async (name) => {
    login(name);
    const request = vi.spyOn(globalThis, 'fetch');
    window.history.replaceState({}, '', '/users');
    render(<App />);
    expect(screen.queryByRole('navigation')).toBeNull();
    await screen.findByText('Доступ закрыт');
    expect(request).toHaveBeenCalledTimes(1);
    expect(screen.queryByRole('navigation')).toBeNull();
  },
);
// Название: до второго фактора нет данных, после выхода карточка удалена.
// Что делает: воспроизводит сценарий в тестовом окружении и проверяет поведение приложения.
// Вход: Тестовые данные, ответы сервера и действия, заданные в теле теста.
// Результат: до второго фактора нет данных, после выхода карточка удалена.
test('до второго фактора нет данных, после выхода карточка удалена', async () => {
  startMockLogin('admin');
  render(<App mockAuth={mockAuth} />);
  const field = await screen.findByLabelText('Код подтверждения');
  expect(screen.queryByRole('navigation')).toBeNull();
  fireEvent.change(field, { target: { value: '123456' } });
  fireEvent.click(screen.getByText('Подтвердить'));
  await screen.findByText('zarya@example.test');
  fireEvent.click(screen.getByLabelText('Выйти'));
  await screen.findByText('Войти');
  expect(screen.queryByText('zarya@example.test')).toBeNull();
});
// Название: отказ каталога %i закрывает служебный экран.
// Что делает: воспроизводит сценарий в тестовом окружении и проверяет поведение приложения.
// Вход: Тестовые данные, ответы сервера и действия, заданные в теле теста.
// Результат: отказ каталога %i закрывает служебный экран.
test.each([401, 403])(
  'отказ каталога %i закрывает служебный экран',
  async (status) => {
    login('admin');
    server.use(
      http.get(url + 'admin/users', () => new HttpResponse(null, { status })),
    );
    render(<App />);
    await screen.findByText('Доступ не подтверждён');
    expect(screen.queryByRole('navigation')).toBeNull();
  },
);
// Название: ошибка сессии допускает повторную проверку без запуска входа.
// Что делает: воспроизводит сценарий в тестовом окружении и проверяет поведение приложения.
// Вход: Тестовые данные, ответы сервера и действия, заданные в теле теста.
// Результат: ошибка сессии допускает повторную проверку без запуска входа.
test('ошибка сессии допускает повторную проверку без запуска входа', async () => {
  login('admin');
  server.use(
    http.get(url + 'auth/session', () => HttpResponse.error(), { once: true }),
  );
  render(<App />);
  fireEvent.click(await screen.findByText('Проверить снова'));
  await screen.findByText('zarya@example.test');
});
// Название: без canManageUsers каталог закрыт даже для владельца.
// Что делает: воспроизводит сценарий в тестовом окружении и проверяет поведение приложения.
// Вход: Тестовые данные, ответы сервера и действия, заданные в теле теста.
// Результат: без canManageUsers каталог закрыт даже для владельца.
test('без canManageUsers каталог закрыт даже для владельца', async () => {
  login('owner');
  const session = snapshot();
  session.capabilities.canManageUsers = false;
  server.use(http.get(url + 'auth/session', () => HttpResponse.json(session)));
  render(<App />);
  await screen.findByText('Доступ закрыт');
});
// Название: запоздавшая карточка не заменяет выбранную, поиск ограничен страницей.
// Что делает: воспроизводит сценарий в тестовом окружении и проверяет поведение приложения.
// Вход: Тестовые данные, ответы сервера и действия, заданные в теле теста.
// Результат: запоздавшая карточка не заменяет выбранную, поиск ограничен страницей.
test('запоздавшая карточка не заменяет выбранную, поиск ограничен страницей', async () => {
  login('admin');
  let release = () => {};
  const pending = new Promise((resolve) => {
    release = () => resolve(null);
  });
  server.use(
    http.get(url + 'admin/users/mock-user-001', async () => {
      await pending;
      return new HttpResponse(null, { status: 403 });
    }),
  );
  render(<App />);
  await screen.findByText('@moderator');
  fireEvent.click(screen.getByText('@moderator'));
  await screen.findByText('moderator@example.test');
  release();
  fireEvent.change(screen.getByRole('searchbox'), {
    target: { value: '@MODERATOR' },
  });
  await waitFor(() =>
    expect(screen.getByText('moderator@example.test')).toBeVisible(),
  );
  expect(screen.queryByText('@zarya_test')).toBeNull();
});
// Название: каталог поддерживает пагинацию, а модератору не отвечает.
// Что делает: воспроизводит сценарий в тестовом окружении и проверяет поведение приложения.
// Вход: Тестовые данные, ответы сервера и действия, заданные в теле теста.
// Результат: каталог поддерживает пагинацию, а модератору не отвечает.
test('каталог поддерживает пагинацию, а модератору не отвечает', async () => {
  login('admin');
  const signal = new AbortController().signal;
  const result = await fetch(url + 'admin/users?pageSize=2&page=2');
  expect(await result.json()).toMatchObject({
    page: 2,
    pageSize: 2,
    nextPage: 3,
  });
  login('moderator');
  await expect(listUsers(1, signal)).rejects.toMatchObject({ status: 403 });
  await expect(changeRole('mock-user-001', 'moderator')).rejects.toMatchObject({
    status: 403,
  });
});
// Название: администратор меняет только роль модератора, 2FA для сотрудника обязательна.
// Что делает: воспроизводит сценарий в тестовом окружении и проверяет поведение приложения.
// Вход: Тестовые данные, ответы сервера и действия, заданные в теле теста.
// Результат: администратор меняет только роль модератора, 2FA для сотрудника обязательна.
test('администратор меняет только роль модератора, 2FA для сотрудника обязательна', async () => {
  login('admin');
  await expect(changeRole('mock-user-001', 'admin')).rejects.toMatchObject({
    status: 403,
  });
  await expect(changeRole('mock-owner', 'user')).rejects.toMatchObject({
    status: 403,
  });
  await expect(
    changeRole('mock-unverified', 'moderator'),
  ).rejects.toMatchObject({ status: 409 });
  await expect(changeRole('mock-user-001', 'moderator')).resolves.toMatchObject(
    { role: 'moderator' },
  );
  startMockLogin('zarya_test');
  expect(snapshot().state).toBe('two_factor_setup_required');
  expect(snapshot().capabilities.canModerate).toBe(false);
  login('admin');
  await expect(changeRole('mock-user-001', 'user')).resolves.toMatchObject({
    role: 'user',
  });
});
// Название: владелец назначает и снимает администратора, но не назначает другого владельца через роли.
// Что делает: воспроизводит сценарий в тестовом окружении и проверяет поведение приложения.
// Вход: Тестовые данные, ответы сервера и действия, заданные в теле теста.
// Результат: владелец назначает и снимает администратора, но не назначает другого владельца через роли.
test('владелец назначает и снимает администратора, но не назначает другого владельца через роли', async () => {
  login('owner');
  await changeRole('mock-moderator', 'admin');
  expect(
    (await getUser('mock-moderator', new AbortController().signal)).role,
  ).toBe('admin');
  await changeRole('mock-moderator', 'user');
  await expect(changeRole('mock-moderator', 'owner')).rejects.toMatchObject({
    status: 422,
  });
  const response = await fetch(url + 'admin/users/mock-moderator/role', {
    method: 'PUT',
    body: JSON.stringify({ role: 'admin' }),
  });
  expect(response.status).toBe(403);
});
// Название: восстановление требует проверки почты, 2FA сотрудника требует подтверждения владельца.
// Что делает: воспроизводит сценарий в тестовом окружении и проверяет поведение приложения.
// Вход: Тестовые данные, ответы сервера и действия, заданные в теле теста.
// Результат: восстановление требует проверки почты, 2FA сотрудника требует подтверждения владельца.
test('восстановление требует проверки почты, 2FA сотрудника требует подтверждения владельца', async () => {
  login('admin');
  await expect(
    auth.send('admin/users/mock-moderator/password-recovery', 202, {}),
  ).rejects.toMatchObject({ status: 409 });
  await recover('mock-protected_user', false);
  await recover('mock-protected_user', true);
  await expect(recover('mock-moderator', true)).rejects.toMatchObject({
    status: 403,
  });
  login('owner');
  await expect(recover('mock-moderator', true)).rejects.toMatchObject({
    status: 403,
  });
  await recover('mock-moderator', true, { method: 'totp', code: '123456' });
  await expect(recover('mock-owner', true)).rejects.toMatchObject({
    status: 403,
  });
  expect(
    (await getUser('mock-moderator', new AbortController().signal))
      .twoFactorEnabled,
  ).toBe(true);
});
// Название: передача атомарна, после неё прежний владелец теряет доступ.
// Что делает: воспроизводит сценарий в тестовом окружении и проверяет поведение приложения.
// Вход: Тестовые данные, ответы сервера и действия, заданные в теле теста.
// Результат: передача атомарна, после неё прежний владелец теряет доступ.
test('передача атомарна, после неё прежний владелец теряет доступ', async () => {
  login('owner');
  await expect(
    transfer('mock-owner', 'Zarya123', '123456'),
  ).rejects.toMatchObject({ status: 409 });
  await expect(
    transfer('mock-user-001', 'Zarya123', '123456'),
  ).rejects.toMatchObject({ status: 409 });
  await expect(transfer('mock-admin', 'wrong', '123456')).rejects.toMatchObject(
    { status: 403 },
  );
  expect(snapshot().user?.role).toBe('owner');
  await transfer('mock-admin', 'Zarya123', '123456');
  expect(snapshot().state).toBe('anonymous');
  login('owner');
  expect(snapshot().user?.role).toBe('user');
  expect(snapshot().capabilities.canUseCms).toBe(false);
  login('admin');
  expect(snapshot().user?.role).toBe('owner');
  expect(
    accounts.filter((account) => account.profile.role === 'owner'),
  ).toHaveLength(1);
});
// Название: ошибка каталога, повтор, пустой ответ без запроса карточки.
// Что делает: воспроизводит сценарий в тестовом окружении и проверяет поведение приложения.
// Вход: Тестовые данные, ответы сервера и действия, заданные в теле теста.
// Результат: ошибка каталога, повтор, пустой ответ без запроса карточки.
test('ошибка каталога, повтор, пустой ответ без запроса карточки', async () => {
  login('admin');
  server.use(
    http.get(
      url + 'admin/users',
      () => new HttpResponse(null, { status: 503 }),
      { once: true },
    ),
    http.get(url + 'admin/users', () =>
      HttpResponse.json({ page: 1, pageSize: 12, nextPage: null, items: [] }),
    ),
  );
  render(<App />);
  fireEvent.click(await screen.findByText('Повторить'));
  await screen.findByText('Пользователи не найдены.');
  expect(screen.queryByText('Карточка пользователя')).toBeNull();
});
// Название: проверяет данные пользователя и идентификатор карточки.
// Что делает: воспроизводит сценарий в тестовом окружении и проверяет поведение приложения.
// Вход: Тестовые данные, ответы сервера и действия, заданные в теле теста.
// Результат: проверяет данные пользователя и идентификатор карточки.
test('проверяет данные пользователя и идентификатор карточки', async () => {
  login('admin');
  server.use(
    http.get(url + 'admin/users/other', () =>
      HttpResponse.json({
        ...accounts[0].profile,
        commentingRestriction: 'none',
      }),
    ),
  );
  await expect(getUser('other', new AbortController().signal)).rejects.toThrow(
    'Некорректная запись пользователя.',
  );
});
