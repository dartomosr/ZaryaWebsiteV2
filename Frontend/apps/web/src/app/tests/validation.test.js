// Модуль проверки границ пароля и срока публикации.
import { expect, test } from 'vitest';
import { newPassword } from '../../entities/session/index.js';
import { publicationDate } from '../../../../../mocks/cms-content.js';

test('VAL-01: пароль на границах 7, 8, 128 и 129 символов', () => {
  for (const size of [7, 8, 128, 129]) {
    const data = new FormData();
    const value = '7' + 'я'.repeat(size - 1);
    data.set('newPassword', value);
    data.set('repeat', value);
    if (size === 7 || size === 129) {
      expect(() => newPassword(data)).toThrow(/128/);
    } else {
      expect(newPassword(data)).toBe(value);
    }
  }
});
test('VAL-02: нет буквы, нет цифры или пароли не совпали', () => {
  const data = new FormData();
  for (const value of ['abcdefgh', '12345678', '        ']) {
    data.set('newPassword', value);
    data.set('repeat', value);
    expect(() => newPassword(data)).toThrow(/букву/);
  }
  data.set('repeat', 'abcd1234');
  expect(() => newPassword(data)).toThrow(/совпадают/);
});
test('VAL-03: дата через 200 лет и несуществующий день отклонены', () => {
  const future = new Date();
  future.setUTCFullYear(future.getUTCFullYear() + 200);
  for (const value of [future.toISOString(), '2027-02-29T10:00:00Z', 'xxx']) {
    expect(
      publicationDate({ mode: 'schedule', scheduledAt: value }),
    ).toBeUndefined();
  }
  const tomorrow = new Date(Date.now() + 86400000).toISOString();
  expect(publicationDate({ mode: 'schedule', scheduledAt: tomorrow })).toBe(
    tomorrow,
  );
});
