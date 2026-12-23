// Модуль updates.test.jsx — автоматические проверки.
import { fireEvent, screen, within } from '@testing-library/react';
import { http, HttpResponse } from 'msw/http';
import { expect, test, vi } from 'vitest';
import { server } from '../../../../../mocks/server.js';
import { renderWithProviders } from '../../shared/tests/renderWithProviders.jsx';
import App from '../App.jsx';

// Название: лента обновлений открывает публикацию с секциями в порядке контракта.
// Что делает: воспроизводит сценарий в тестовом окружении и проверяет поведение приложения.
// Вход: Тестовые данные, ответы сервера и действия, заданные в теле теста.
// Результат: лента обновлений открывает публикацию с секциями в порядке контракта.
test('лента обновлений открывает публикацию с секциями в порядке контракта', async () => {
  const scrollTo = vi.spyOn(window, 'scrollTo').mockImplementation(() => {});
  try {
    renderWithProviders(<App />, '/updates');
    const firstUpdate = await screen.findByRole('link', {
      name: 'Глобальная карта',
    });
    expect(firstUpdate).toHaveAttribute('href', '/updates/mock-update-1');
    const scale = screen.getByRole('navigation', { name: 'Шкала версий' });
    await within(scale).findByRole('button', {
      name: 'Ветка 0.0: перейти к 0.0.0',
    });
    const labels = within(scale)
      .getAllByRole('button')
      .map((mark) => mark.getAttribute('aria-label'));
    expect(labels).toHaveLength(36);
    const firstOriginal = labels.indexOf('Перейти к версии 0.4.2');
    expect(labels.slice(firstOriginal, firstOriginal + 3)).toEqual([
      'Перейти к версии 0.4.2',
      'Перейти к версии 0.4.1',
      'Ветка 0.4: перейти к 0.4.0',
    ]);
    expect(labels.slice(firstOriginal + 7, firstOriginal + 9)).toEqual([
      'Перейти к версии 0.2.2',
      'Ветка 0.2: перейти к 0.2.1',
    ]);
    expect(within(firstUpdate).queryByAltText('')).not.toBeInTheDocument();
    expect(within(firstUpdate).getByText('0.4.2')).toBeVisible();
    expect(firstUpdate).toHaveAccessibleDescription('Версия 0.4.2');
    fireEvent.click(firstUpdate);
    await screen.findByRole('heading', {
      level: 1,
      name: 'Глобальная карта',
    });
    expect(screen.getByText('Версия 0.4.2')).toBeVisible();
    expect(
      within(screen.getByRole('article'))
        .getAllByRole('heading', { level: 2 })
        .map(({ textContent }) => textContent),
    ).toEqual(['Нововведения', 'Изменения', 'Исправления']);
    const discussion = within(screen.getByLabelText('Обсуждение обновления'));
    expect(await discussion.findByText(/В списке операций,/)).toBeVisible();
    expect(discussion.queryByLabelText('Реакции')).toBeNull();
  } finally {
    scrollTo.mockRestore();
  }
});

// Название: подробная карточка сохраняет сводку при ошибке и повторяет загрузку.
// Что делает: воспроизводит сценарий в тестовом окружении и проверяет поведение приложения.
// Вход: Тестовые данные, ответы сервера и действия, заданные в теле теста.
// Результат: подробная карточка сохраняет сводку при ошибке и повторяет загрузку.
test('подробная карточка сохраняет сводку при ошибке и повторяет загрузку', async () => {
  let attempts = 0;
  server.use(
    http.get(
      'http://localhost:3000/api/updates/mock-update-archive-1.0.0',
      () => {
        attempts += 1;
        if (attempts === 1) {
          return new HttpResponse(null, { status: 503 });
        }
        return undefined;
      },
    ),
  );
  try {
    renderWithProviders(<App />, '/updates');
    fireEvent.change(screen.getByRole('searchbox'), {
      target: { value: '1.0.0' },
    });
    await screen.findByText('1.0.0', {
      selector: '.update-card__version-value',
    });
    expect(attempts).toBe(0);
    fireEvent.click(screen.getByRole('button', { name: 'Подробно' }));
    const card = within(await screen.findByRole('article'));
    await card.findByRole('alert');
    expect(card.getByText(/^Объединили подготовку/)).toBeVisible();
    fireEvent.click(await card.findByRole('button', { name: 'Повторить' }));
    expect(card.getByRole('link')).toHaveAttribute(
      'href',
      '/updates/mock-update-archive-1.0.0',
    );
    expect(
      await card.findByText('Перед выходом доступна сводка снаряжения.'),
    ).toBeVisible();
    expect(attempts).toBe(2);
  } finally {
    localStorage.removeItem('zarya.updates.view');
  }
});

// Название: поиск различает ветку, точную версию и упоминание номера в тексте.
// Что делает: воспроизводит сценарий в тестовом окружении и проверяет поведение приложения.
// Вход: Тестовые данные, ответы сервера и действия, заданные в теле теста.
// Результат: поиск различает ветку, точную версию и упоминание номера в тексте.
test('поиск различает ветку, точную версию и упоминание номера в тексте', async () => {
  const items = ['1.0.0', 'v1.0.1', '1.0.10', '0.1.0', '11.0.0', '1.01.0'].map(
    (version, index) => ({
      id: 'release-' + index,
      title: 'Выпуск ' + index,
      version,
      summary: index === 1 ? 'Кампания' : 'Сравнение с 1.0',
      coverUrl: null,
      publishedAt: '2026-11-03T12:00:00Z',
    }),
  );
  server.use(
    http.get('http://localhost:3000/api/updates', ({ request }) => {
      const pageSize = Number(
        new URL(request.url).searchParams.get('pageSize'),
      );
      return HttpResponse.json({ items, page: 1, pageSize, nextPage: null });
    }),
  );
  renderWithProviders(<App />, '/updates');
  await screen.findByRole('link', { name: 'Выпуск 5' });
  const search = screen.getByRole('searchbox', { name: 'Поиск обновлений' });
  fireEvent.change(search, { target: { value: '1.0' } });
  expect(
    screen
      .getAllByRole('link', { name: /^Выпуск/ })
      .map((link) => link.getAttribute('aria-label')),
  ).toEqual(['Выпуск 0', 'Выпуск 1', 'Выпуск 2']);
  for (const value of ['1.0.1', 'V1.0 кампания']) {
    fireEvent.change(search, { target: { value } });
    expect(screen.getByRole('link', { name: /^Выпуск/ })).toHaveAccessibleName(
      'Выпуск 1',
    );
  }
});

// Название: поиск обновлений охватывает архив, а темы берутся из секций публикаций.
// Что делает: воспроизводит сценарий в тестовом окружении и проверяет поведение приложения.
// Вход: Тестовые данные, ответы сервера и действия, заданные в теле теста.
// Результат: поиск обновлений охватывает архив, а темы берутся из секций публикаций.
test('поиск обновлений охватывает архив, а темы берутся из секций публикаций', async () => {
  renderWithProviders(<App />, '/updates');
  const search = screen.getByRole('searchbox', { name: 'Поиск обновлений' });
  fireEvent.change(search, { target: { value: '0.0.2' } });

  const release = await screen.findByRole('link', {
    name: 'Сброс выбора клетки',
  });
  expect(release).toHaveAttribute('href', '/updates/mock-update-13');

  const topic = screen.getByRole('combobox', { name: 'Тема' });
  fireEvent.click(topic);
  const selectedTopic = screen.getByRole('option', { name: 'Все темы' });
  fireEvent.keyDown(topic, { key: 'End' });
  expect(topic).toHaveAttribute(
    'aria-activedescendant',
    screen.getByRole('option', { name: 'Баланс' }).id,
  );
  expect(selectedTopic).toHaveAttribute('aria-selected', 'true');
  fireEvent.keyDown(topic, { key: 'Escape' });
  expect(topic).toHaveTextContent('Все темы');
  expect(screen.queryByRole('listbox')).not.toBeInTheDocument();
  fireEvent.click(topic);
  fireEvent.click(screen.getByRole('option', { name: 'Исправления' }));
  expect(topic).toHaveTextContent('Исправления');
  expect(
    await screen.findByRole('link', { name: 'Сброс выбора клетки' }),
  ).toBeVisible();

  fireEvent.click(screen.getByRole('button', { name: 'Релизы' }));
  expect(
    await screen.findByText('По этим условиям ничего не найдено.'),
  ).toBeVisible();
  expect(
    screen.queryByRole('link', { name: 'Сброс выбора клетки' }),
  ).not.toBeInTheDocument();
});

// Название: лента обновлений автоматически загружает nextPage и пропускает повторы.
// Что делает: воспроизводит сценарий в тестовом окружении и проверяет поведение приложения.
// Вход: Тестовые данные, ответы сервера и действия, заданные в теле теста.
// Результат: лента обновлений автоматически загружает nextPage и пропускает повторы.
test('лента обновлений автоматически загружает nextPage и пропускает повторы', async () => {
  const first = {
    id: 'release-1',
    title: 'Первый релиз',
    version: '1.0',
    summary: 'Сводка релиза.',
    coverUrl: null,
    publishedAt: '2026-11-03T12:00:00Z',
  };
  server.use(
    http.get('http://localhost:3000/api/updates', ({ request }) => {
      const { searchParams } = new URL(request.url);
      const page = Number(searchParams.get('page'));
      const pageSize = Number(searchParams.get('pageSize'));
      if (page === 1) {
        return HttpResponse.json({
          items: [first],
          page,
          pageSize,
          nextPage: 2,
        });
      }
      const second = { ...first, id: 'release-2', title: 'Второй релиз' };
      return HttpResponse.json({
        items: [first, second],
        page,
        pageSize,
        nextPage: null,
      });
    }),
  );
  renderWithProviders(<App />, '/updates');
  const firstUpdate = await screen.findByRole('link', { name: 'Первый релиз' });
  expect(within(firstUpdate).getByText('1.0')).toBeVisible();
  await screen.findByRole('link', { name: 'Второй релиз' });
  expect(screen.getAllByRole('link', { name: 'Первый релиз' })).toHaveLength(1);
  expect(
    screen.queryByRole('button', { name: 'Показать ещё' }),
  ).not.toBeInTheDocument();
});
