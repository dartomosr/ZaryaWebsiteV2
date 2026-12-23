// Модуль navigation.test.jsx — автоматические проверки.
import { fireEvent, screen } from '@testing-library/react';
import { expect, test, vi } from 'vitest';
import { renderWithProviders } from '../../shared/tests/renderWithProviders.jsx';
import App from '../App.jsx';

// Название: главная показывает последние новости и общую навигацию.
// Что делает: воспроизводит сценарий в тестовом окружении и проверяет поведение приложения.
// Вход: Тестовые данные, ответы сервера и действия, заданные в теле теста.
// Результат: главная показывает последние новости и общую навигацию.
test('главная показывает последние новости и общую навигацию', async () => {
  renderWithProviders(<App />);
  expect(
    screen.getByRole('heading', { level: 1, name: 'ЗАРЯ: Марш Революции' }),
  ).toBeInTheDocument();
  await screen.findByText('Новая ЗАРЯ');
  expect(screen.getAllByRole('article')).toHaveLength(3);
  expect(screen.getByRole('link', { name: 'Главная' })).toHaveAttribute(
    'aria-current',
    'page',
  );
});

// Название: маршрут новостей выбирает страницу списка.
// Что делает: воспроизводит сценарий в тестовом окружении и проверяет поведение приложения.
// Вход: Тестовые данные, ответы сервера и действия, заданные в теле теста.
// Результат: маршрут новостей выбирает страницу списка.
test('маршрут новостей выбирает страницу списка', async () => {
  renderWithProviders(<App />, '/news');
  expect(
    screen.getByRole('heading', { level: 1, name: 'Новости' }),
  ).toBeInTheDocument();
  await screen.findByText('Новая ЗАРЯ');
  expect(screen.getAllByRole('article')).toHaveLength(12);
});

// Название: неизвестный маршрут показывает страницу 404.
// Что делает: воспроизводит сценарий в тестовом окружении и проверяет поведение приложения.
// Вход: Тестовые данные, ответы сервера и действия, заданные в теле теста.
// Результат: неизвестный маршрут показывает страницу 404.
test('неизвестный маршрут показывает страницу 404', () => {
  renderWithProviders(<App />, '/unknown');
  expect(
    screen.getByRole('heading', { level: 1, name: 'Страница не найдена' }),
  ).toBeInTheDocument();
  expect(screen.getByRole('link', { name: 'На главную' })).toHaveAttribute(
    'href',
    '/',
  );
});

// Название: при смене раздела ссылки шапки сохраняются в DOM, а меню закрывается.
// Что делает: воспроизводит сценарий в тестовом окружении и проверяет поведение приложения.
// Вход: Тестовые данные, ответы сервера и действия, заданные в теле теста.
// Результат: при смене раздела ссылки шапки сохраняются в DOM, а меню закрывается.
test('при смене раздела ссылки шапки сохраняются в DOM, а меню закрывается', () => {
  const scrollTo = vi.spyOn(window, 'scrollTo').mockImplementation(() => {});

  try {
    renderWithProviders(<App />, '/login');
    const homeLink = screen.getByRole('link', { name: 'Главная' });
    const loginLink = screen.getByRole('link', { name: 'Вход' });
    const menuToggle = screen.getByText('Меню', { selector: 'button' });

    fireEvent.click(menuToggle);
    expect(menuToggle).toHaveAttribute('aria-expanded', 'true');

    fireEvent.click(screen.getByRole('link', { name: 'На главную' }));

    expect(screen.getByRole('link', { name: 'Главная' })).toBe(homeLink);
    expect(homeLink).toHaveAttribute('aria-current', 'page');
    expect(loginLink).not.toHaveAttribute('aria-current');
    expect(menuToggle).toHaveAttribute('aria-expanded', 'false');
  } finally {
    scrollTo.mockRestore();
  }
});
