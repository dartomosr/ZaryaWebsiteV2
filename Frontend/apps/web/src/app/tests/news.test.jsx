// Модуль news.test.jsx — автоматические проверки.
import { fireEvent, screen, within } from '@testing-library/react';
import { expect, test, vi } from 'vitest';
import { renderWithProviders } from '../../shared/tests/renderWithProviders.jsx';
import App from '../App.jsx';

// Название: карточка новости открывает статью с Markdown.
// Что делает: воспроизводит сценарий в тестовом окружении и проверяет поведение приложения.
// Вход: Тестовые данные, ответы сервера и действия, заданные в теле теста.
// Результат: карточка новости открывает статью с Markdown.
test('карточка новости открывает статью с Markdown', async () => {
  const scrollTo = vi.spyOn(window, 'scrollTo').mockImplementation(() => {});
  try {
    renderWithProviders(<App />, '/news');
    expect(document.title).toBe('Новости | ЗАРЯ: Марш Революции');
    fireEvent.click(await screen.findByRole('link', { name: 'Новая ЗАРЯ' }));
    await screen.findByRole('heading', {
      level: 1,
      name: 'Новая ЗАРЯ',
    });
    expect(document.title).toBe('Новая ЗАРЯ | ЗАРЯ: Марш Революции');
    expect(await screen.findByText(/^Да, не все смогли/)).toBeVisible();
    expect(screen.getAllByText(/^Летний перерыв позади/)).toHaveLength(1);
    expect(screen.getByText('Что интересно именно вам?')).toBeVisible();
    const related = await screen.findByRole('region', {
      name: 'Другие новости',
    });
    expect(
      within(related)
        .getAllByRole('link')
        .map((link) => link.getAttribute('href')),
    ).toEqual(['/news/telegram-73', '/news/telegram-72', '/news/telegram-70']);
    expect(screen.getByRole('link', { name: 'Новости' })).toHaveAttribute(
      'aria-current',
      'page',
    );
  } finally {
    scrollTo.mockRestore();
  }
});

// Название: ссылка из статьи восстанавливает прокрутку и страницы ленты.
// Что делает: воспроизводит сценарий в тестовом окружении и проверяет поведение приложения.
// Вход: Тестовые данные, ответы сервера и действия, заданные в теле теста.
// Результат: ссылка из статьи восстанавливает прокрутку и страницы ленты.
test('ссылка из статьи восстанавливает прокрутку и страницы ленты', async () => {
  const scrollTo = vi.spyOn(window, 'scrollTo').mockImplementation(() => {});
  vi.stubGlobal('scrollY', 1600);

  try {
    renderWithProviders(<App />, '/news');
    await screen.findByText('Новая ЗАРЯ');
    fireEvent.click(screen.getByRole('button', { name: 'Показать ещё' }));
    fireEvent.click(await screen.findByRole('link', { name: 'Мир игры' }));
    await screen.findByRole('heading', { level: 1, name: 'Мир игры' });

    const backLink = within(screen.getByRole('main')).getByRole('link', {
      name: 'Все новости',
    });
    expect(backLink).toHaveAttribute('href', '/news');
    fireEvent.click(backLink);

    expect(screen.getAllByRole('article')).toHaveLength(24);
    expect(scrollTo).toHaveBeenLastCalledWith({
      top: 1600,
      behavior: 'instant',
    });
  } finally {
    vi.unstubAllGlobals();
    scrollTo.mockRestore();
  }
});

// Название: ссылка из открытой напрямую статьи ведёт в ленту.
// Что делает: воспроизводит сценарий в тестовом окружении и проверяет поведение приложения.
// Вход: Тестовые данные, ответы сервера и действия, заданные в теле теста.
// Результат: ссылка из открытой напрямую статьи ведёт в ленту.
test('ссылка из открытой напрямую статьи ведёт в ленту', async () => {
  const scrollTo = vi.spyOn(window, 'scrollTo').mockImplementation(() => {});

  try {
    renderWithProviders(<App />, '/news/telegram-74');
    const heading = await screen.findByRole('heading', {
      level: 1,
      name: 'Новая ЗАРЯ',
    });
    const backLink = within(screen.getByRole('main')).getByRole('link', {
      name: 'Все новости',
    });
    expect(heading.nextElementSibling).toBe(backLink.parentElement);
    expect(backLink.parentElement?.querySelector('time')).toHaveAttribute(
      'datetime',
      '2026-07-20T14:59:54.000Z',
    );
    fireEvent.click(backLink);

    expect(
      screen.getByRole('heading', { level: 1, name: 'Новости' }),
    ).toBeVisible();
    await screen.findByText('Новая ЗАРЯ');
    expect(scrollTo).toHaveBeenLastCalledWith(0, 0);
  } finally {
    scrollTo.mockRestore();
  }
});

// Название: при возврате в новости сохраняет ранее загруженные страницы.
// Что делает: воспроизводит сценарий в тестовом окружении и проверяет поведение приложения.
// Вход: Тестовые данные, ответы сервера и действия, заданные в теле теста.
// Результат: при возврате в новости сохраняет ранее загруженные страницы.
test('при возврате в новости сохраняет ранее загруженные страницы', async () => {
  const scrollTo = vi.spyOn(window, 'scrollTo').mockImplementation(() => {});

  try {
    renderWithProviders(<App />, '/news');
    await screen.findByText('О ходе разработки');
    fireEvent.click(screen.getByRole('button', { name: 'Показать ещё' }));
    await screen.findByText('Мир игры');

    fireEvent.click(screen.getByRole('link', { name: 'Главная' }));
    await screen.findByText('Развязка годовой разработки');
    expect(screen.getAllByRole('article')).toHaveLength(3);

    fireEvent.click(screen.getByRole('link', { name: 'Новости' }));
    expect(screen.getByRole('link', { name: 'Новости' })).toHaveAttribute(
      'aria-current',
      'page',
    );
    expect(screen.getByRole('main')).toHaveFocus();
    expect(screen.getAllByRole('article')).toHaveLength(24);
    expect(screen.queryByRole('status')).not.toBeInTheDocument();
  } finally {
    scrollTo.mockRestore();
  }
});
