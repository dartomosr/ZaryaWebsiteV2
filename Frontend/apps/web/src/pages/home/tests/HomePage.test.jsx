import { fireEvent, screen, within } from '@testing-library/react';
import { http, HttpResponse } from 'msw/http';
import { expect, test } from 'vitest';
import { server } from '../../../../../../mocks/server.js';
import { newsHandlers } from '../../../../../../mocks/news.js';
import { renderWithProviders } from '../../../shared/tests/renderWithProviders.jsx';
import HomePage from '../ui/HomePage.jsx';

const base = 'http://localhost:3000/api/';

test('главная показывает только три последние новости без пагинации', async () => {
  renderWithProviders(<HomePage />);
  await screen.findByText('Развязка годовой разработки');
  expect(screen.getAllByRole('article')).toHaveLength(3);
  expect(screen.queryByText('С 9 Мая!')).not.toBeInTheDocument();
  expect(
    screen.queryByRole('button', { name: 'Показать ещё' }),
  ).not.toBeInTheDocument();
  expect(screen.getByRole('link', { name: /Все новости/ })).toHaveAttribute(
    'href',
    '/news',
  );
});

test('пустой ответ не скрывает главную', async () => {
  server.use(...newsHandlers(base, 'empty'));
  renderWithProviders(<HomePage />);
  await screen.findByText('Опубликованных новостей пока нет.');
  expect(screen.getByRole('heading', { level: 1 })).toBeInTheDocument();
});

test('ошибка последних новостей допускает повторную попытку', async () => {
  server.use(...newsHandlers(base, 'error'));
  renderWithProviders(<HomePage />);
  await screen.findByRole('alert');
  server.use(...newsHandlers(base));
  fireEvent.click(screen.getByRole('button', { name: 'Повторить попытку' }));
  await screen.findByText('Новая ЗАРЯ');
  expect(screen.queryByRole('alert')).not.toBeInTheDocument();
});

test('главная показывает три обновления с версиями и датами', async () => {
  renderWithProviders(<HomePage />);
  const updates = within(screen.getByRole('region', { name: 'Обновления' }));
  const firstUpdate = await updates.findByRole('link', {
    name: 'Кампания: от подготовки отряда до разбора результатов операции',
  });
  expect(firstUpdate).toHaveAttribute(
    'href',
    '/updates/mock-update-archive-1.0.0',
  );
  expect(within(firstUpdate).getByText('1.0.0')).toBeVisible();
  expect(within(firstUpdate).queryByAltText('')).not.toBeInTheDocument();
  expect(updates.getAllByRole('listitem')).toHaveLength(3);
  expect(updates.getByText('09.08.2026')).toHaveAttribute(
    'datetime',
    '2026-08-09T12:00:00.000Z',
  );
  expect(updates.getByRole('link', { name: 'Все обновления' })).toHaveAttribute(
    'href',
    '/updates',
  );
});

test('ответ текущего сервера отображается без придуманного номера версии', async () => {
  server.use(
    http.get(`${base}updates`, () =>
      HttpResponse.json([
        {
          id: '42',
          title: 'Обновление сервера',
          summary: 'Краткая сводка',
          publishedAt: '2026-10-26T12:00:00Z',
          urlToImage: '/api/images/42',
        },
      ]),
    ),
  );
  renderWithProviders(<HomePage />);
  const updates = within(screen.getByRole('region', { name: 'Обновления' }));
  await updates.findByRole('heading', { name: 'Обновление сервера' });
  expect(updates.queryByText('Версия')).not.toBeInTheDocument();
});

test('после сетевой ошибки FAQ загружается повторно без смены страницы', async () => {
  server.use(
    http.get(base + 'faq', () => HttpResponse.error(), { once: true }),
  );
  renderWithProviders(<HomePage />);
  const retry = await screen.findByRole('button', {
    name: 'Повторить загрузку ответов',
  });
  fireEvent.click(retry);
  expect(
    await screen.findByText('На какой платформе планируется выпуск?'),
  ).toBeVisible();
  expect(
    screen.queryByText('Не удалось загрузить ответы на вопросы.'),
  ).not.toBeInTheDocument();
});

test('FAQ скрыт без опубликованных ответов', async () => {
  server.use(http.get(base + 'faq', () => HttpResponse.json({ items: [] })));

  renderWithProviders(<HomePage />);
  await screen.findByText('Развязка годовой разработки');
  expect(
    screen.queryByRole('heading', { name: 'FAQ' }),
  ).not.toBeInTheDocument();
});

test('FAQ выводит ответы Markdown в порядке публикации', async () => {
  server.use(
    http.get(base + 'faq', () =>
      HttpResponse.json({
        items: [
          {
            id: '2',
            question: 'Второй вопрос',
            answerMarkdown: 'Ответ',
            order: 2,
          },
          {
            id: '1',
            question: 'Первый вопрос',
            answerMarkdown: '**Пример ответа**',
            order: 0,
          },
        ],
      }),
    ),
  );
  renderWithProviders(<HomePage />);
  const faq = within(await screen.findByRole('region', { name: 'FAQ' }));
  const firstQuestion = faq.getByText('Первый вопрос');
  expect(firstQuestion.closest('details')).not.toHaveAttribute('open');
  expect(faq.getAllByText(/вопрос/, { selector: 'summary' })).toEqual([
    firstQuestion,
    faq.getByText('Второй вопрос'),
  ]);
  expect(
    await faq.findByText('Пример ответа', { selector: 'strong' }),
  ).toBeInTheDocument();
});
