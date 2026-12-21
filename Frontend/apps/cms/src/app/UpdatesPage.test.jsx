import {
  cleanup,
  act,
  render,
  screen,
  fireEvent,
  within,
} from '@testing-library/react';
import { test, expect, afterEach } from 'vitest';
import { EditorView } from '@codemirror/view';
import {
  startMockLogin,
  passChallenge,
} from '../../../../mocks/login-session.js';
import App from './App.jsx';
import { emptyUpdate, issues } from '../pages/updates/model.js';

test('выпуск требует непустой раздел и допускает произвольную версию', () => {
  const form = {
    ...emptyUpdate,
    version: 'beta 1',
    title: 'Тест',
    summary: 'Описание',
  };
  expect(issues({ ...form, sections: { balance: '  \n' } })).toEqual([
    'Заполните хотя бы один раздел.',
  ]);
  expect(issues({ ...form, sections: { fixes: 'а'.repeat(30000) } })).toEqual(
    [],
  );
  expect(
    issues({ ...form, sections: { changes: 'а'.repeat(30001) } })[0],
  ).toContain('Изменения');
});
test('свёрнутый текст остаётся в выпуске, отмена действует только в выбранном разделе', async () => {
  // jsdom не реализует измерение текста CodeMirror и модальные окна.
  Object.assign(Range.prototype, {
    getClientRects: () => [],
    getBoundingClientRect: () => new DOMRect(),
  });
  Object.assign(HTMLDialogElement.prototype, {
    /** @this {HTMLDialogElement} */
    showModal() {
      this.open = true;
    },
    /** @this {HTMLDialogElement} */
    close() {
      this.open = false;
    },
  });
  startMockLogin('admin');
  passChallenge();
  window.history.replaceState({}, '', '/#updates/new');
  render(<App />);
  await screen.findByLabelText('Версия', {}, { timeout: 5000 });
  const features = EditorView.findFromDOM(
    screen.getByLabelText('Нововведения'),
  );
  const fixes = EditorView.findFromDOM(screen.getByLabelText('Исправления'));
  if (!features || !fixes) {
    throw new Error('Нет редакторов');
  }
  act(() => {
    fixes.focus();
    fixes.dispatch({ changes: { from: 0, insert: 'Правка' } });
    features.focus();
    features.dispatch({ changes: { from: 0, insert: '**Функция**' } });
  });
  fireEvent.click(screen.getByRole('button', { name: 'Отменить' }));
  expect(features.state.doc.length).toBe(0);
  expect(fixes.state.doc.toString()).toBe('Правка');
  fireEvent.click(screen.getByRole('button', { name: 'Повторить' }));
  fireEvent.click(screen.getByText('Нововведения'));
  fireEvent.click(screen.getByText('Исходник'));
  expect(features.dom.closest('details')?.open).toBe(false);
  expect(screen.getByText('Заполнено разделов 2 из 4')).toBeInTheDocument();
  fireEvent.click(screen.getByText('Предпросмотр'));
  const preview = within(
    screen.getByRole('dialog', { name: 'Предпросмотр обновления' }),
  );
  expect(
    preview.getAllByRole('heading', { level: 2 }).map((el) => el.textContent),
  ).toEqual(['Нововведения', 'Исправления']);
  expect((await preview.findByText('Функция')).tagName).toBe('STRONG');
  fireEvent.click(preview.getByText('← К редактору'));
  expect(features.state.doc.toString()).toBe('**Функция**');
  expect(features.dom.closest('details')?.open).toBe(false);
});

afterEach(() => {
  cleanup();
  Reflect.deleteProperty(Range.prototype, 'getClientRects');
  Reflect.deleteProperty(Range.prototype, 'getBoundingClientRect');
  Reflect.deleteProperty(HTMLDialogElement.prototype, 'showModal');
  Reflect.deleteProperty(HTMLDialogElement.prototype, 'close');
});
