// Модуль HomePage.test.jsx — автоматические проверки.
import { fireEvent, screen, within } from '@testing-library/react';
import { http, HttpResponse } from 'msw/http';
import { expect, test } from 'vitest';
import { server } from '../../../../../../mocks/server.js';
import { newsHandlers } from '../../../../../../mocks/news.js';
import { renderWithProviders } from '../../../shared/tests/renderWithProviders.jsx';
import HomePage from '../ui/HomePage.jsx';

const base = 'http://localhost:3000/api/';

// Название: главная показывает только три последние новости без пагинации.
// Что делает: воспроизводит сценарий в тестовом окружении и проверяет поведение приложения.
// Вход: Тестовые данные, ответы сервера и действия, заданные в теле теста.
// Результат: главная показывает только три последние новости без пагинации.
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

// Название: пустой ответ не скрывает главную.
// Что делает: воспроизводит сценарий в тестовом окружении и проверяет поведение приложения.
// Вход: Тестовые данные, ответы сервера и действия, заданные в теле теста.
// Результат: пустой ответ не скрывает главную.
test('пустой ответ не скрывает главную', async () => {
  server.use(...newsHandlers(base, 'empty'));
  renderWithProviders(<HomePage />);
  await screen.findByText('Опубликованных новостей пока нет.');
  expect(screen.getByRole('heading', { level: 1 })).toBeInTheDocument();
});

// Название: ошибка последних новостей допускает повторную попытку.
// Что делает: воспроизводит сценарий в тестовом окружении и проверяет поведение приложения.
// Вход: Тестовые данные, ответы сервера и действия, заданные в теле теста.
// Результат: ошибка последних новостей допускает повторную попытку.
test('ошибка последних новостей допускает повторную попытку', async () => {
  server.use(...newsHandlers(base, 'error'));
  renderWithProviders(<HomePage />);
  await screen.findByRole('alert');
  server.use(...newsHandlers(base));
  fireEvent.click(screen.getByRole('button', { name: 'Повторить попытку' }));
  await screen.findByText('Новая ЗАРЯ');
  expect(screen.queryByRole('alert')).not.toBeInTheDocument();
});

// Название: главная показывает три обновления с версиями и датами.
// Что делает: воспроизводит сценарий в тестовом окружении и проверяет поведение приложения.
// Вход: Тестовые данные, ответы сервера и действия, заданные в теле теста.
// Результат: главная показывает три обновления с версиями и датами.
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

// Название: ответ текущего сервера отображается без придуманного номера версии.
// Что делает: воспроизводит сценарий в тестовом окружении и проверяет поведение приложения.
// Вход: Тестовые данные, ответы сервера и действия, заданные в теле теста.
// Результат: ответ текущего сервера отображается без придуманного номера версии.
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

// Название: после сетевой ошибки FAQ загружается повторно без смены страницы.
// Что делает: воспроизводит сценарий в тестовом окружении и проверяет поведение приложения.
// Вход: Тестовые данные, ответы сервера и действия, заданные в теле теста.
// Результат: после сетевой ошибки FAQ загружается повторно без смены страницы.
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

// Название: веер показывает по одной карточке на категорию без смены файлов при наведении.
// Что делает: воспроизводит сценарий в тестовом окружении и проверяет поведение приложения.
// Вход: Тестовые данные, ответы сервера и действия, заданные в теле теста.
// Результат: веер показывает по одной карточке на категорию без смены файлов при наведении.
test('веер показывает по одной карточке на категорию без смены файлов при наведении', async () => {
  renderWithProviders(<HomePage />);
  const fan = within(
    screen.getByRole('group', { name: 'Предпросмотр материалов' }),
  );
  const art = await fan.findByRole('button', { name: 'Концепт-арт' });
  expect(art).toHaveAttribute('aria-pressed', 'true');
  const shot = fan.getByRole('button', { name: 'Кадр прототипа 1' });
  const logo = fan.getByRole('button', { name: 'Логотип «ЗАРЯ»' });
  expect(fan.getAllByRole('button')).toHaveLength(3);
  const sources = () =>
    fan.getAllByRole('img').map((img) => img.getAttribute('src'));
  const initial = sources();
  const materials = within(screen.getByRole('region', { name: 'Материалы' }));
  expect(materials.getByRole('button', { name: 'Арты 2' })).toBeVisible();
  const screenshots = materials.getByRole('button', { name: 'Скриншоты 2' });
  fireEvent.mouseEnter(screenshots);
  expect(shot).toHaveAttribute('aria-pressed', 'true');
  expect(art).toHaveAttribute('aria-pressed', 'false');
  fireEvent.mouseEnter(logo);
  expect(materials.getByRole('button', { name: 'Логотипы 1' })).toHaveAttribute(
    'aria-pressed',
    'true',
  );
  fireEvent.click(screenshots);
  expect(sources()).toEqual(initial);
  fireEvent.error(within(shot).getByRole('img'));
  expect(fan.getByRole('button', { name: 'Кадр прототипа 2' })).toHaveAttribute(
    'aria-pressed',
    'true',
  );
  expect(screenshots).toHaveAccessibleName('Скриншоты 1');
});

// Название: при 404 материалов остаются встроенные изображения и ссылка.
// Что делает: воспроизводит сценарий в тестовом окружении и проверяет поведение приложения.
// Вход: Тестовые данные, ответы сервера и действия, заданные в теле теста.
// Результат: при 404 материалов остаются встроенные изображения и ссылка.
test('при 404 материалов остаются встроенные изображения и ссылка', async () => {
  server.use(
    http.get(base + 'presskit', () => new HttpResponse(null, { status: 404 })),
  );
  renderWithProviders(<HomePage />);
  await screen.findByText('Развязка годовой разработки');
  const materials = within(screen.getByRole('region', { name: 'Материалы' }));
  expect(
    materials.queryByRole('button', { name: /Скриншоты/ }),
  ).not.toBeInTheDocument();
  expect(materials.getByRole('button', { name: 'Арт с флагом' })).toBeVisible();
  expect(
    materials.getByRole('button', { name: 'Логотип «ЗАРЯ»' }),
  ).toBeVisible();
  expect(
    materials.getByRole('link', { name: 'Открыть материалы' }),
  ).toHaveAttribute('href', '/materials');
});

// Название: FAQ скрыт без опубликованных ответов.
// Что делает: воспроизводит сценарий в тестовом окружении и проверяет поведение приложения.
// Вход: Тестовые данные, ответы сервера и действия, заданные в теле теста.
// Результат: FAQ скрыт без опубликованных ответов.
test('FAQ скрыт без опубликованных ответов', async () => {
  server.use(http.get(base + 'faq', () => HttpResponse.json({ items: [] })));

  renderWithProviders(<HomePage />);
  await screen.findByText('Развязка годовой разработки');
  expect(
    screen.queryByRole('heading', { name: 'Частые вопросы' }),
  ).not.toBeInTheDocument();
});

// Название: FAQ выводит ответы Markdown в порядке публикации.
// Что делает: воспроизводит сценарий в тестовом окружении и проверяет поведение приложения.
// Вход: Тестовые данные, ответы сервера и действия, заданные в теле теста.
// Результат: FAQ выводит ответы Markdown в порядке публикации.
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
  const faq = within(
    await screen.findByRole('region', { name: 'Частые вопросы' }),
  );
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
