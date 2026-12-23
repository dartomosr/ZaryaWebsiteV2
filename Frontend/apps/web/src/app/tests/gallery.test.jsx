// Модуль gallery.test.jsx — автоматические проверки.
import { fireEvent, render, screen, within } from '@testing-library/react';
import { expect, test } from 'vitest';
import { MarkdownContent } from '../../shared/ui/markdown/MarkdownContent.jsx';
import { renderWithProviders } from '../../shared/tests/renderWithProviders.jsx';
import App from '../App.jsx';

// Название: единая галерея открывается на выбранном фото и листается в порядке статьи.
// Что делает: воспроизводит сценарий в тестовом окружении и проверяет поведение приложения.
// Вход: Тестовые данные, ответы сервера и действия, заданные в теле теста.
// Результат: единая галерея открывается на выбранном фото и листается в порядке статьи.
test('единая галерея открывается на выбранном фото и листается в порядке статьи', async () => {
  renderWithProviders(<App />, '/news/telegram-43');

  // The article body loads the Markdown renderer lazily after the cover appears.
  const photo = await screen.findByRole(
    'button',
    { name: /^Открыть фото: На карточке/ },
    { timeout: 3500 },
  );
  const cover = screen.getByRole('button', {
    name: /^Открыть обложку: Фейерверк/,
  });
  expect(
    screen.getAllByRole('button', { name: /^Открыть фото:/ }),
  ).toHaveLength(7);
  const dialog = screen.getByRole('dialog', { hidden: true });
  // JSDOM does not implement native dialog controls.
  Object.assign(dialog, {
    showModal: () => dialog.setAttribute('open', ''),
    close: () => {
      dialog.removeAttribute('open');
      fireEvent(dialog, new Event('close'));
    },
  });
  const viewer = within(dialog);

  /** @param {number} position @param {number} id @param {string} caption @param {number} [total] */
  function expectFrame(position, id, caption, total = 8) {
    expect(viewer.getByRole('status')).toHaveTextContent(
      `${position} / ${total}`,
    );
    expect(viewer.getByRole('img')).toHaveAttribute(
      'src',
      `http://localhost:3000/api/images/news-photo-${id}`,
    );
    expect(viewer.getByText(caption)).toBeVisible();
  }

  expect(screen.getByText('Год ЗАРИ в цифрах и эмоциях')).toBeVisible();
  expect(screen.getByText('Активность в канале за 2025 год')).toBeVisible();
  fireEvent.click(photo);
  expectFrame(2, 20, 'Активность в канале за 2025 год');
  fireEvent.keyDown(dialog, { key: 'ArrowLeft' });
  expectFrame(1, 19, 'Год ЗАРИ в цифрах и эмоциях');
  const previous = viewer.getByRole('button', { name: 'Предыдущий кадр' });
  expect(previous).toHaveAttribute('aria-disabled', 'true');
  fireEvent.click(previous);
  expectFrame(1, 19, 'Год ЗАРИ в цифрах и эмоциях');
  fireEvent.click(viewer.getByRole('button', { name: 'Следующий кадр' }));
  expectFrame(2, 20, 'Активность в канале за 2025 год');
  fireEvent.click(dialog);
  expect(dialog).not.toHaveAttribute('open');
  expect(photo).toHaveFocus();

  const greeting = screen.getByRole('button', {
    name: /^Открыть фото: Логотип/,
  });
  expect(greeting.closest('figure')?.querySelector('figcaption')).toBeNull();
  fireEvent.click(greeting);
  expect(viewer.getByRole('status')).toHaveTextContent('8 / 8');
  expect(
    viewer.getByRole('button', { name: 'Следующий кадр' }),
  ).toHaveAttribute('aria-disabled', 'true');
  expect(dialog.querySelector('figcaption')).toBeNull();
  fireEvent.click(viewer.getByRole('button', { name: 'Закрыть' }));
  expect(greeting).toHaveFocus();
  fireEvent.click(cover);
  expectFrame(1, 19, 'Год ЗАРИ в цифрах и эмоциях');

  fireEvent.error(viewer.getByRole('img'));
  expect(viewer.getByText('Не удалось загрузить фото')).toBeVisible();
  fireEvent.click(viewer.getByRole('button', { name: 'Закрыть' }));
  fireEvent.click(cover);
  expectFrame(1, 19, 'Год ЗАРИ в цифрах и эмоциях');

  fireEvent.error(within(cover).getByRole('img'));
  expect(
    await viewer.findByText('Активность в канале за 2025 год'),
  ).toBeVisible();
  expectFrame(1, 20, 'Активность в канале за 2025 год', 7);
  const selectedPhoto = viewer.getByRole('img');

  fireEvent.error(within(greeting).getByRole('img'));
  expect(await viewer.findByText('/ 6')).toBeVisible();
  expect(viewer.getByRole('img')).toBe(selectedPhoto);
  fireEvent.click(viewer.getByRole('button', { name: 'Закрыть' }));
  expect(photo).toHaveFocus();
});

// Название: перерисовка Markdown сохраняет кнопку просмотра фотографии.
// Что делает: воспроизводит сценарий в тестовом окружении и проверяет поведение приложения.
// Вход: Тестовые данные, ответы сервера и действия, заданные в теле теста.
// Результат: перерисовка Markdown сохраняет кнопку просмотра фотографии.
test('перерисовка Markdown сохраняет кнопку просмотра фотографии', async () => {
  const image = '![Описание](/api/images/news-photo-20)';
  const { rerender } = render(
    <MarkdownContent articlePhotos>{image}</MarkdownContent>,
  );
  const photo = await screen.findByRole('button', {
    name: 'Открыть фото: Описание',
  });

  rerender(
    <MarkdownContent articlePhotos>
      {image + '\n\nНовый абзац'}
    </MarkdownContent>,
  );

  expect(screen.getByRole('button', { name: 'Открыть фото: Описание' })).toBe(
    photo,
  );
  expect(screen.getByText('Новый абзац')).toBeVisible();
});
