// Модуль publication.test.jsx — автоматические проверки.
import { screen, within } from '@testing-library/react';
import { http, HttpResponse } from 'msw/http';
import { expect, test } from 'vitest';
import { server } from '../../../../../mocks/server.js';
import { MarkdownContent } from '../../shared/ui/markdown/MarkdownContent.jsx';
import { renderWithProviders } from '../../shared/tests/renderWithProviders.jsx';
import App from '../App.jsx';

// Название: типографика новости оформляет прозу и сохраняет код и адреса.
// Что делает: воспроизводит сценарий в тестовом окружении и проверяет поведение приложения.
// Вход: Тестовые данные, ответы сервера и действия, заданные в теле теста.
// Результат: типографика новости оформляет прозу и сохраняет код и адреса.
test('типографика новости оформляет прозу и сохраняет код и адреса', async () => {
  const markdown = [
    '## "**Новая** ЗАРЯ"',
    '',
    'Сюжет- это стратегия из-за выбора героев. Главы 1–3 и диапазон 10 - 12.',
    '',
    '> Цитата -- это [ссылка](https://example.com/a-b?q=%22abc%22).',
    '',
    'Пример: `"слово" - слово`.',
    '',
    '~~~text',
    '"слово" - слово',
    '~~~',
    '',
    '![Кадр](/api/images/news-photo-20 "Сцена - пример")',
  ].join('\n');
  const { container } = renderWithProviders(
    <MarkdownContent articlePhotos>{markdown}</MarkdownContent>,
  );

  const heading = await screen.findByRole(
    'heading',
    { name: '«Новая ЗАРЯ»' },
    { timeout: 5000 },
  );
  expect(heading.querySelector('strong')).toHaveTextContent('Новая');
  expect(
    screen.getByText(
      'Сюжет — это стратегия из-за выбора героев. Главы 1–3 и диапазон 10 - 12.',
    ),
  ).toBeVisible();
  expect(container.querySelector('blockquote')?.textContent).toContain(
    'Цитата\u00a0— это ссылка.',
  );
  expect(screen.getByRole('link', { name: 'ссылка' })).toHaveAttribute(
    'href',
    'https://example.com/a-b?q=%22abc%22',
  );
  expect(container.querySelector('p > code')?.textContent).toBe(
    '"слово" - слово',
  );
  expect(container.querySelector('pre > code')?.textContent).toBe(
    '"слово" - слово\n',
  );
  expect(container.querySelector('figcaption')?.textContent).toBe(
    'Сцена\u00a0— пример',
  );
});

// Название: новость сохраняет начальный отступ блока кода в Markdown.
// Что делает: воспроизводит сценарий в тестовом окружении и проверяет поведение приложения.
// Вход: Тестовые данные, ответы сервера и действия, заданные в теле теста.
// Результат: новость сохраняет начальный отступ блока кода в Markdown.
test('новость сохраняет начальный отступ блока кода в Markdown', async () => {
  server.use(
    http.get('http://localhost:3000/api/news/markdown', () =>
      HttpResponse.json({
        id: 'markdown',
        title: 'Проверка Markdown',
        summary: 'Анонс публикации.',
        publishedAt: '2025-12-30T10:25:06Z',
        coverUrl: null,
        bodyMarkdown: '    SELECT 1;\n\nТекст статьи.',
      }),
    ),
  );
  renderWithProviders(<App />, '/news/markdown');

  expect((await screen.findByText('SELECT 1;')).closest('pre')).toBeVisible();
  expect(screen.getByText('Текст статьи.')).toBeVisible();
});

test.each([
  ['/news', 'Все новости'],
  ['/updates', 'Все обновления'],
])(
  'детальная страница %s сохраняет ссылку возврата при 404',
  async (path, name) => {
    renderWithProviders(<App />, `${path}/unknown`);
    expect(
      await screen.findByRole('heading', { name: 'Публикация не найдена' }),
    ).toBeVisible();
    expect(
      within(screen.getByRole('main')).getByRole('link', { name }),
    ).toHaveAttribute('href', path);
  },
);
