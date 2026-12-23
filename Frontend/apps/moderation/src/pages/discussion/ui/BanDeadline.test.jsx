// Модуль BanDeadline.test.jsx — автоматические проверки.
import { afterEach, expect, test, vi } from 'vitest';
import { fireEvent, render, screen } from '@testing-library/react';
import { BanDeadline } from './BanDeadline.jsx';

afterEach(() => vi.useRealTimers());

// setup — подготавливает окружение.
// Вход: нет параметров.
// Результат: результат операции setup.
function setup() {
  vi.useFakeTimers();
  vi.setSystemTime(new Date(2026, 11, 31, 23, 30));
  render(
    <form>
      <BanDeadline hidden={false} />
    </form>,
  );
  return () => new FormData(document.forms[0]).get('expires');
}
// Название: быстрый срок переносится на следующий год и допускает ручную правку.
// Что делает: воспроизводит сценарий в тестовом окружении и проверяет поведение приложения.
// Вход: Тестовые данные, ответы сервера и действия, заданные в теле теста.
// Результат: быстрый срок переносится на следующий год и допускает ручную правку.
test('быстрый срок переносится на следующий год и допускает ручную правку', () => {
  const expires = setup();
  expect(expires()).toBe('');
  fireEvent.click(screen.getByText('1 час'));
  expect(expires()).toBe('2027-01-01T00:30');
  const clock = screen.getByLabelText('Местное время');
  fireEvent.change(clock, { target: { value: '2460' } });
  expect(expires()).toBe('');
  fireEvent.change(clock, { target: { value: '1545' } });
  expect(expires()).toBe('2027-01-01T15:45');
  expect(screen.getByText('1 час').getAttribute('aria-pressed')).toBe('false');
});
// Название: календарь блокирует прошлые дни и возвращает фокус после выбора.
// Что делает: воспроизводит сценарий в тестовом окружении и проверяет поведение приложения.
// Вход: Тестовые данные, ответы сервера и действия, заданные в теле теста.
// Результат: календарь блокирует прошлые дни и возвращает фокус после выбора.
test('календарь блокирует прошлые дни и возвращает фокус после выбора', () => {
  const expires = setup();
  const trigger = screen.getByRole('button', { name: /Дата окончания/ });
  fireEvent.click(trigger);
  expect(screen.getByText('30').hasAttribute('disabled')).toBe(true);
  fireEvent.click(screen.getByLabelText('Следующий месяц'));
  fireEvent.click(screen.getByText('2'));
  expect(document.activeElement).toBe(trigger);
  fireEvent.change(screen.getByLabelText('Местное время'), {
    target: { value: '0915' },
  });
  expect(expires()).toBe('2027-01-02T09:15');
});
