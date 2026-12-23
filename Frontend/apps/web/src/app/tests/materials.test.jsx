// Модуль materials.test.jsx — автоматические проверки.
import { fireEvent, screen, within } from '@testing-library/react';
import { http, HttpResponse } from 'msw/http';
import { expect, test, vi } from 'vitest';
import { server } from '../../../../../mocks/server.js';
import { renderWithProviders } from '../../shared/tests/renderWithProviders.jsx';
import App from '../App.jsx';

// Название: сбой дополнительных материалов сохраняет файлы и допускает повтор.
// Что делает: воспроизводит сценарий в тестовом окружении и проверяет поведение приложения.
// Вход: Тестовые данные, ответы сервера и действия, заданные в теле теста.
// Результат: сбой дополнительных материалов сохраняет файлы и допускает повтор.
test('сбой дополнительных материалов сохраняет файлы и допускает повтор', async () => {
  server.use(
    http.get(
      'http://localhost:3000/api/presskit',
      () => new HttpResponse(null, { status: 503 }),
      { once: true },
    ),
  );
  renderWithProviders(<App />, '/materials');
  const retry = await screen.findByRole('button', {
    name: 'Повторить загрузку материалов',
  });
  expect(
    screen.getByRole('link', { name: 'Скачать Арт с флагом (PNG)' }),
  ).toBeVisible();
  fireEvent.click(retry);
  expect(
    await screen.findByRole('link', { name: 'Скачать архив ZIP' }),
  ).toBeVisible();
  expect(screen.queryByRole('alert')).not.toBeInTheDocument();
});

// Название: отсутствие FAQ и PressKit не вызывает предупреждений о сбое.
// Что делает: воспроизводит сценарий в тестовом окружении и проверяет поведение приложения.
// Вход: Тестовые данные, ответы сервера и действия, заданные в теле теста.
// Результат: отсутствие FAQ и PressKit не вызывает предупреждений о сбое.
test('отсутствие FAQ и PressKit не вызывает предупреждений о сбое', async () => {
  server.use(
    http.get(
      'http://localhost:3000/api/faq',
      () => new HttpResponse(null, { status: 404 }),
    ),
    http.get(
      'http://localhost:3000/api/presskit',
      () => new HttpResponse(null, { status: 404 }),
    ),
  );
  renderWithProviders(<App />);
  await screen.findByText('Новая ЗАРЯ');
  expect(
    screen.queryByRole('heading', { name: 'Частые вопросы' }),
  ).not.toBeInTheDocument();
  expect(screen.queryByRole('alert')).not.toBeInTheDocument();
  const footer = within(screen.getByRole('contentinfo'));
  const scrollTo = vi.spyOn(window, 'scrollTo').mockImplementation(() => {});
  try {
    fireEvent.click(footer.getByRole('link', { name: 'Материалы' }));
    expect(
      await screen.findByRole('link', { name: 'Скачать Арт с флагом (PNG)' }),
    ).toBeVisible();
  } finally {
    scrollTo.mockRestore();
  }
  expect(screen.queryByRole('alert')).not.toBeInTheDocument();
});

// Название: старый адрес PressKit открывает материалы с файлами.
// Что делает: воспроизводит сценарий в тестовом окружении и проверяет поведение приложения.
// Вход: Тестовые данные, ответы сервера и действия, заданные в теле теста.
// Результат: старый адрес PressKit открывает материалы с файлами.
test('старый адрес PressKit открывает материалы с файлами', async () => {
  const scrollTo = vi.spyOn(window, 'scrollTo').mockImplementation(() => {});
  try {
    renderWithProviders(<App />, '/presskit');
    expect(
      await screen.findByRole('heading', { level: 1, name: 'Материалы' }),
    ).toBeVisible();
    expect(
      screen.getByRole('link', { name: 'Скачать Логотип «ЗАРЯ» (PNG)' }),
    ).toHaveAttribute('download');
    expect(
      screen.getByRole('link', { name: 'Скачать Арт с флагом (PNG)' }),
    ).toHaveAttribute('download');
  } finally {
    scrollTo.mockRestore();
  }
});

// Название: опубликованный PressKit добавляет архив и контакты.
// Что делает: воспроизводит сценарий в тестовом окружении и проверяет поведение приложения.
// Вход: Тестовые данные, ответы сервера и действия, заданные в теле теста.
// Результат: опубликованный PressKit добавляет архив и контакты.
test('опубликованный PressKit добавляет архив и контакты', async () => {
  server.use(
    http.get('http://localhost:3000/api/presskit', () =>
      HttpResponse.json({
        content: {
          longDescription: 'Тестовое опубликованное описание.',
          pressEmail: 'press@example.test',
          socialUrls: ['https://social.example.test/zarya'],
        },
        media: [],
        zipUrl: 'https://cdn.example.test/presskit.zip',
      }),
    ),
  );
  renderWithProviders(<App />, '/materials');
  expect(
    await screen.findByText('Тестовое опубликованное описание.'),
  ).toBeVisible();
  expect(
    screen.getByRole('link', { name: 'Скачать архив ZIP' }),
  ).toHaveAttribute('href', 'https://cdn.example.test/presskit.zip');
  expect(
    screen.getByRole('link', { name: 'press@example.test' }),
  ).toHaveAttribute('href', 'mailto:press@example.test');
});

// Название: просмотр и скачивание кадров выбранной категории.
// Что делает: воспроизводит сценарий в тестовом окружении и проверяет поведение приложения.
// Вход: Тестовые данные, ответы сервера и действия, заданные в теле теста.
// Результат: просмотр и скачивание кадров выбранной категории.
test('просмотр и скачивание кадров выбранной категории', async () => {
  renderWithProviders(<App />, '/materials');
  fireEvent.click(await screen.findByRole('button', { name: 'Скриншоты' }));
  const dialog = screen.getByRole('dialog', { hidden: true });
  Object.assign(dialog, { showModal: () => dialog.setAttribute('open', '') });
  const opener = screen.getByRole('button', {
    name: 'Открыть фото: Кадр прототипа 1',
  });
  const second = screen.getByRole('link', { name: 'Скачать Кадр прототипа 2' });
  fireEvent.click(opener);
  const viewer = within(dialog);
  expect(viewer.getByRole('status')).toHaveTextContent('1 / 2');
  fireEvent.click(viewer.getByText('Увеличить'));
  expect(viewer.getByText('Вписать')).toBeVisible();
  fireEvent.keyDown(dialog, { key: 'ArrowRight' });
  expect(viewer.getByText('Увеличить')).toBeVisible();
  expect(viewer.getByRole('link', { name: 'Скачать' })).toHaveAttribute(
    'href',
    second.getAttribute('href'),
  );
  dialog.removeAttribute('open');
  fireEvent(dialog, new Event('close'));
  expect(opener).toHaveFocus();
});

// Название: ссылка PressKit ведёт на ZIP опубликованного снимка.
// Что делает: воспроизводит сценарий в тестовом окружении и проверяет поведение приложения.
// Вход: Тестовые данные, ответы сервера и действия, заданные в теле теста.
// Результат: ссылка PressKit ведёт на ZIP опубликованного снимка.
test('ссылка PressKit ведёт на ZIP опубликованного снимка', async () => {
  renderWithProviders(<App />, '/materials');
  const link = await screen.findByRole('link', { name: 'Скачать архив ZIP' });
  const response = await fetch(link.getAttribute('href') ?? '');
  expect(response.status).toBe(200);
  expect(response.headers.get('Content-Type')).toBe('application/zip');
  expect(response.headers.get('Content-Disposition')).toContain(
    'Zarya-PressKit.zip',
  );
  const bytes = new Uint8Array(await response.arrayBuffer());
  expect(bytes.byteLength).toBe(Number(response.headers.get('Content-Length')));
  expect([...bytes.slice(0, 4)]).toEqual([80, 75, 3, 4]);
});

// Название: PressKit без допустимого zipUrl (значение из набора) сохраняет материалы без кнопки архива.
// Что делает: воспроизводит сценарий в тестовом окружении и проверяет поведение приложения.
// Вход: Тестовые данные, ответы сервера и действия, заданные в теле теста.
// Результат: PressKit без допустимого zipUrl (каждое значение из набора) сохраняет материалы без кнопки архива.
test.each([null, 'javascript:alert(1)'])(
  'PressKit без допустимого zipUrl (%s) сохраняет материалы без кнопки архива',
  async (zipUrl) => {
    server.use(
      http.get('http://localhost:3000/api/presskit', () =>
        HttpResponse.json({
          content: { longDescription: 'Описание без архива.' },
          media: [],
          zipUrl,
        }),
      ),
    );
    renderWithProviders(<App />, '/materials');
    await screen.findByText('Описание без архива.');
    expect(
      screen.queryByRole('link', { name: 'Скачать архив ZIP' }),
    ).toBeNull();
    expect(
      screen.getByRole('link', { name: 'Скачать Арт с флагом (PNG)' }),
    ).toBeVisible();
  },
);
