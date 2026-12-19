import { http, HttpResponse } from 'msw/http';
import { server } from '../../../../../mocks/server.js';
import { fireEvent, screen, waitFor, within } from '@testing-library/react';
import { afterEach, expect, test } from 'vitest';
import { renderWithProviders } from '../../shared/tests/renderWithProviders.jsx';
import {
  startMockLogin,
  endMockLogin,
} from '../../../../../mocks/login-session.js';
import { Discussion } from './ui/Discussion.jsx';

afterEach(endMockLogin);

test('гость видит реакции и приглашение войти', async () => {
  renderWithProviders(
    <Discussion
      id="telegram-73"
      enabled
    />,
  );
  expect(await screen.findByText('Войдите')).toHaveAttribute('href', '/login');
  expect(
    await screen.findByRole('button', { name: 'Нравится 94' }),
  ).toBeDisabled();
  expect(
    await screen.findByText('А запись выступления осталась?'),
  ).toBeVisible();
  expect(screen.getByText('Не нравится')).toBeVisible();
  expect(screen.getAllByRole('button', { pressed: false })).toHaveLength(2);
  fireEvent.click(screen.getByRole('button', { expanded: true }));
  expect(screen.queryByText('А запись выступления осталась?')).toBeNull();
  expect(screen.queryByRole('textbox')).toBeNull();
});

test('выбор, замена и снятие реакции', async () => {
  startMockLogin();
  renderWithProviders(
    <Discussion
      id="telegram-74"
      enabled
    />,
  );
  await screen.findByRole('textbox');
  const first = await screen.findByRole('button', { name: 'Нравится 128' });
  await waitFor(() => expect(first).toBeEnabled());
  fireEvent.click(first);
  await screen.findByRole('button', { name: 'Нравится 129', pressed: true });
  const second = screen.getByRole('button', { name: 'Не нравится 6' });
  await waitFor(() => expect(second).toBeEnabled());
  fireEvent.click(second);
  await screen.findByRole('button', { name: 'Не нравится 7', pressed: true });
  expect(first).toHaveAttribute('aria-pressed', 'false');
  expect(first).toHaveTextContent('128');
  await waitFor(() => expect(second).toBeEnabled());
  fireEvent.click(second);
  await screen.findByRole('button', { name: 'Не нравится 6', pressed: false });
});

test('автор меняет текст, отвечает и удаляет корень с сохранением ответа', async () => {
  startMockLogin();
  renderWithProviders(
    <Discussion
      id="telegram-73"
      enabled
    />,
  );
  const field = await screen.findByRole('textbox');
  fireEvent.change(field, { target: { value: 'Первый текст' } });
  fireEvent.click(screen.getByText('Отправить'));
  fireEvent.click(await screen.findByText('Изменить'));
  fireEvent.change(screen.getByDisplayValue('Первый текст'), {
    target: { value: 'Исправленный текст' },
  });
  fireEvent.click(screen.getByText('Сохранить'));
  await screen.findByText('Исправленный текст');
  const own = screen.getByRole('group', {
    name: 'Комментарий: Тестовый пользователь',
  });
  fireEvent.click(await within(own).findByText('Ответить'));
  fireEvent.change(screen.getByLabelText(/Ответ для/), {
    target: { value: 'Ответ в ветке' },
  });
  fireEvent.click(screen.getAllByText('Отправить')[1]);
  await screen.findByText('Ответ в ветке');
  fireEvent.click((await screen.findAllByText('Удалить'))[0]);
  fireEvent.click(screen.getByText('Да, удалить'));
  await screen.findByText('Комментарий удалён');
  expect(screen.getByText('Ответ в ветке')).toBeInTheDocument();
});

test('нет блока обсуждения, если сервер не поддерживает оба ресурса', async () => {
  const base = 'http://localhost:3000/api/news/telegram-74/';
  const missing = () => new HttpResponse(null, { status: 404 });
  server.use(
    http.get(base + 'reactions', missing),
    http.get(base + 'comments', missing),
  );
  renderWithProviders(
    <Discussion
      id="telegram-74"
      enabled
    />,
  );
  await waitFor(() =>
    expect(screen.queryByLabelText('Обсуждение новости')).toBeNull(),
  );
});
