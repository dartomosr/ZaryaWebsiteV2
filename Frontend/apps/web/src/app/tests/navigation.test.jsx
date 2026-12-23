// Модуль navigation.test.jsx — автоматические проверки.
import { fireEvent, screen } from '@testing-library/react';
import { expect, test, vi } from 'vitest';
import { renderWithProviders } from '../../shared/tests/renderWithProviders.jsx';
import App from '../App.jsx';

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

test('маршрут новостей выбирает страницу списка', async () => {
  renderWithProviders(<App />, '/news');
  expect(
    screen.getByRole('heading', { level: 1, name: 'Новости' }),
  ).toBeInTheDocument();
  await screen.findByText('Новая ЗАРЯ');
  expect(screen.getAllByRole('article')).toHaveLength(12);
});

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
