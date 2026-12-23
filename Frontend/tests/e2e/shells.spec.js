// Модуль shells.spec.js — операции раздела e2e.
import { test, expect } from '@playwright/test';
for (const width of [320, 768, 1024, 1440]) {
  // Название: Публичная оболочка при ширине .
  // Что делает: выполняет пользовательский сценарий в браузере и проверяет состояние страницы.
  // Вход: Состояние страницы и действия пользователя, заданные в теле теста.
  // Результат: Публичная оболочка при ширине .
  test('Публичная оболочка при ширине ' + width, async ({ page }) => {
    await page.setViewportSize({ width, height: 900 });
    await page.goto('http://127.0.0.1:5173');
    await expect(
      page.getByRole('heading', { name: 'ЗАРЯ: Марш Революции' }),
    ).toBeVisible();
    expect(
      await page.evaluate(
        () => document.documentElement.scrollWidth <= window.innerWidth,
      ),
    ).toBe(true);
  });
}
for (const port of [5174, 5175]) {
  // Название: Закрытая оболочка .
  // Что делает: выполняет пользовательский сценарий в браузере и проверяет состояние страницы.
  // Вход: Состояние страницы и действия пользователя, заданные в теле теста.
  // Результат: Закрытая оболочка .
  test('Закрытая оболочка ' + port, async ({ page }) => {
    await page.route('**/api/auth/session', (route) =>
      route.fulfill({ status: 403 }),
    );
    await page.goto(
      'http://127.0.0.1:' + port + (port === 5174 ? '/users' : '/comments'),
    );
    await expect(
      page.getByRole('heading', { name: 'Доступ не подтверждён' }),
    ).toBeVisible();
    await expect(page.getByRole('navigation')).toHaveCount(0);
    await expect(
      page.getByRole('button', { name: 'Проверить снова' }),
    ).toBeVisible();
  });
}
