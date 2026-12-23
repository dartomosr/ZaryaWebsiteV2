// Модуль moderation.spec.js — операции раздела discussion.
import { test, expect } from '@playwright/test';

// Название: модерация и сайт синхронизируют ветку, запрет и возврат права писать.
// Что делает: выполняет пользовательский сценарий в браузере и проверяет состояние страницы.
// Вход: Состояние страницы и действия пользователя, заданные в теле теста.
// Результат: модерация и сайт синхронизируют ветку, запрет и возврат права писать.
test('модерация и сайт синхронизируют ветку, запрет и возврат права писать', async ({
  page: staff,
  context,
}) => {
  const web = await context.newPage();
  const post = web.getByLabel('Ваш комментарий');
  const text = 'Проверка синхронизации обсуждений';
  const draft = 'Черновик ответа';
  const dialog = staff.getByRole('dialog');
  /** @param {string} name */
  const confirm = (name) =>
    dialog.getByRole('button', { name, exact: true }).click();
  /** @param {string} name */
  const click = (name) =>
    staff.getByRole('button', { name, exact: true }).click();

  await staff.goto('http://127.0.0.1:5175');
  await staff.getByLabel('Тестовый аккаунт').selectOption('moderator');
  await click('Войти');
  await staff.getByLabel('Код подтверждения').fill('123456');
  await click('Подтвердить');
  await web.goto('http://127.0.0.1:5173/login');
  await web.getByRole('button', { name: 'Войти', exact: true }).click();
  await web.waitForURL(/profile/);
  await web.goto('http://127.0.0.1:5173/news/telegram-74');
  await expect(post).toBeVisible();

  await staff.getByRole('button', { name: /Хочется увидеть/ }).click();
  await click('Скрыть комментарий');
  await dialog.getByLabel('Причина').fill('Служебное пояснение');
  await confirm('Скрыть');
  await expect(web.getByText('Комментарий недоступен')).toBeVisible();
  await expect(web.getByText(/Плюсую. И с комментариями/)).toBeVisible();
  await click('Скрытые');
  await expect(staff.getByText(/Служебное пояснение/)).toBeVisible();
  await expect(staff.getByText(/Плюсую. И с комментариями/)).toBeVisible();
  await click('Восстановить');
  await confirm('Восстановить');
  await expect(web.getByText(/Хочется увидеть/)).toBeVisible();
  await click('Все');

  await post.fill(text);
  await web.getByRole('button', { name: 'Отправить' }).click();
  await expect(web.getByText(text, { exact: true })).toBeVisible();
  await staff.getByRole('button', { name: new RegExp(text) }).click();
  await post.fill(draft);
  await click('Запретить комментировать');
  await dialog.getByLabel('Срок').selectOption('permanent');
  await confirm('Выдать запрет');
  await expect(post).toBeDisabled();
  await expect(post).toHaveValue(draft);
  await expect(
    web.getByRole('button', { name: 'Изменить', exact: true }),
  ).toHaveCount(0);
  await expect(
    web.getByRole('button', { name: 'Удалить', exact: true }),
  ).toBeVisible();

  await staff.getByRole('link', { name: 'Запреты' }).click();
  await click('Снять запрет');
  await confirm('Снять запрет');
  await expect(post).toBeEnabled();
  await expect(post).toHaveValue(draft);
  await web.getByRole('button', { name: 'Удалить', exact: true }).click();
  await web.getByRole('button', { name: 'Да, удалить' }).click();
  await staff.getByRole('link', { name: 'Комментарии', exact: true }).click();
  await expect(
    staff.getByRole('button', { name: /Удалён автором/ }),
  ).toBeVisible();
  await expect(staff.getByText(text)).toHaveCount(0);
});
