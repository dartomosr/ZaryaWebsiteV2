// Модуль UpdatesPage.test.jsx — автоматические проверки.
import {
  scheduleUpdate,
  publishUpdate,
  getUpdate,
  listUpdates,
  saveUpdate,
} from '../pages/updates/api.js';
import { fields, hasEdits } from '../pages/updates/model.js';
import { listReferences } from '../shared/media/api/media.js';
import { server } from '../../../../mocks/staff-server.js';
import { http, HttpResponse } from 'msw/http';
import {
  cleanup,
  act,
  render,
  screen,
  fireEvent,
  within,
} from '@testing-library/react';
import { test, expect, afterEach, beforeEach } from 'vitest';
import { EditorView } from '@codemirror/view';
import {
  startMockLogin,
  passChallenge,
} from '../../../../mocks/login-session.js';
import App from './App.jsx';
import { emptyUpdate, issues } from '../pages/updates/model.js';

// Название: выпуск требует непустой раздел и допускает произвольную версию.
// Что делает: воспроизводит сценарий в тестовом окружении и проверяет поведение приложения.
// Вход: Тестовые данные, ответы сервера и действия, заданные в теле теста.
// Результат: выпуск требует непустой раздел и допускает произвольную версию.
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
beforeEach(() => {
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
});
// Название: свёрнутый текст остаётся в выпуске, отмена действует только в выбранном разделе.
// Что делает: воспроизводит сценарий в тестовом окружении и проверяет поведение приложения.
// Вход: Тестовые данные, ответы сервера и действия, заданные в теле теста.
// Результат: свёрнутый текст остаётся в выпуске, отмена действует только в выбранном разделе.
test('свёрнутый текст остаётся в выпуске, отмена действует только в выбранном разделе', async () => {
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

const signal = new AbortController().signal;
const root = 'http://localhost:3000/api/cms/updates';
// Название: каталог показывает страницы архива и пустой фильтр снятых выпусков.
// Что делает: воспроизводит сценарий в тестовом окружении и проверяет поведение приложения.
// Вход: Тестовые данные, ответы сервера и действия, заданные в теле теста.
// Результат: каталог показывает страницы архива и пустой фильтр снятых выпусков.
test('каталог показывает страницы архива и пустой фильтр снятых выпусков', async () => {
  window.history.replaceState({}, '', '/#updates');
  render(<App />);
  fireEvent.click(await screen.findByText('Далее →'));
  await screen.findByText('Страница 2');
  fireEvent.click(screen.getByText('Снятые'));
  await screen.findByText('В этом разделе пока нет обновлений.');
  expect(
    (await listUpdates('page=1&pageSize=50&status=published', signal)).items,
  ).toHaveLength(36);
});
// Название: первое сохранение не сбрасывает новый ввод, повторный Ctrl+S обновляет тот же выпуск.
// Что делает: воспроизводит сценарий в тестовом окружении и проверяет поведение приложения.
// Вход: Тестовые данные, ответы сервера и действия, заданные в теле теста.
// Результат: первое сохранение не сбрасывает новый ввод, повторный Ctrl+S обновляет тот же выпуск.
test('первое сохранение не сбрасывает новый ввод, повторный Ctrl+S обновляет тот же выпуск', async () => {
  render(<App />);
  const input = await screen.findByLabelText('Версия');
  const save = screen.getByText('Сохранить черновик');
  expect(save).toBeDisabled();
  fireEvent.change(input, { target: { value: '   ' } });
  expect(save).toBeDisabled();
  fireEvent.change(input, { target: { value: '1.2' } });
  const shortcut = () =>
    fireEvent.keyDown(window, { ctrlKey: true, code: 'KeyS' });
  shortcut();
  shortcut();
  expect(save).toBeDisabled();
  fireEvent.change(input, { target: { value: '1.2.3' } });
  await screen.findByText('Редактирование обновления');
  expect(input).toHaveValue('1.2.3');
  expect(screen.getByText('Несохранённые изменения')).toBeInTheDocument();
  const id = window.location.hash.slice('#updates/'.length);
  expect((await getUpdate(id)).item.draft).toMatchObject({
    version: '1.2',
    releaseDate: null,
  });
  shortcut();
  await screen.findByText('Черновик сохранён');
  expect((await getUpdate(id)).item.editVersion).toBe(2);
  expect(
    (await listUpdates('page=1&status=draft', signal)).items.filter((row) =>
      row.draft?.version?.startsWith('1.2'),
    ),
  ).toHaveLength(1);
});
// Название: сохранение правок не меняет публичный выпуск, обложку и ссылки опубликованной версии.
// Что делает: воспроизводит сценарий в тестовом окружении и проверяет поведение приложения.
// Вход: Тестовые данные, ответы сервера и действия, заданные в теле теста.
// Результат: сохранение правок не меняет публичный выпуск, обложку и ссылки опубликованной версии.
test('сохранение правок не меняет публичный выпуск, обложку и ссылки опубликованной версии', async () => {
  const initial = await getUpdate('mock-update-1');
  const form = fields(initial.item);
  expect(form.coverMediaId).toBe('map');
  const saved = await saveUpdate({ ...form, title: 'Правки' }, initial);
  expect(hasEdits(saved.item)).toBe(true);
  expect(saved.item.published).toEqual(initial.item.published);
  expect(fields((await getUpdate(initial.item.id)).item).coverMediaId).toBe(
    'map',
  );
  expect(
    await (
      await fetch('http://localhost:3000/api/updates/mock-update-1')
    ).json(),
  ).toEqual(initial.item.published);
  const removed = await saveUpdate({ ...form, coverMediaId: null }, saved);
  expect(fields(removed.item).coverMediaId).toBeNull();
  const refs = (await listReferences('map', signal)).filter(
    (ref) => ref.resourceId === initial.item.id,
  );
  expect(refs.map((ref) => ref.scope)).toEqual(['published']);
  expect(hasEdits((await saveUpdate(form, removed)).item)).toBe(false);
});
// Название: восстанавливаются все разделы, очистка одного сохраняется.
// Что делает: воспроизводит сценарий в тестовом окружении и проверяет поведение приложения.
// Вход: Тестовые данные, ответы сервера и действия, заданные в теле теста.
// Результат: восстанавливаются все разделы, очистка одного сохраняется.
test('восстанавливаются все разделы, очистка одного сохраняется', async () => {
  const sections = { newFeatures: 'А', changes: 'Б', fixes: 'В', balance: 'Г' };
  const initial = await saveUpdate({ sections });
  window.history.replaceState({}, '', '/#updates/' + initial.item.id);
  render(<App />);
  await screen.findByLabelText('Версия');
  const editors = ['Нововведения', 'Изменения', 'Исправления', 'Баланс'].map(
    (name) => EditorView.findFromDOM(screen.getByLabelText(name)),
  );
  expect(editors.map((editor) => editor?.state.doc.toString())).toEqual(
    Object.values(sections),
  );
  act(() => editors[2]?.dispatch({ changes: { from: 0, to: 1, insert: '' } }));
  fireEvent.click(screen.getByText('Сохранить черновик'));
  await screen.findByText('Черновик сохранён');
  expect((await getUpdate(initial.item.id)).item.draft?.sections).toEqual({
    ...sections,
    fixes: '',
  });
});
// Название: ошибка сети и конфликт оставляют локальные изменения, чужой текст не затирается.
// Что делает: воспроизводит сценарий в тестовом окружении и проверяет поведение приложения.
// Вход: Тестовые данные, ответы сервера и действия, заданные в теле теста.
// Результат: ошибка сети и конфликт оставляют локальные изменения, чужой текст не затирается.
test('ошибка сети и конфликт оставляют локальные изменения, чужой текст не затирается', async () => {
  const initial = await saveUpdate({ title: 'Начало' });
  window.history.replaceState({}, '', '/#updates/' + initial.item.id);
  render(<App />);
  const title = await screen.findByLabelText('Название обновления');
  fireEvent.change(title, { target: { value: 'Локально' } });
  const leave = new Event('beforeunload', { cancelable: true });
  window.dispatchEvent(leave);
  expect(leave.defaultPrevented).toBe(true);
  server.use(
    http.put(root + '/:id/draft', () => HttpResponse.error(), { once: true }),
  );
  fireEvent.click(screen.getByText('Сохранить черновик'));
  await screen.findByText(/Не удалось сохранить/);
  await saveUpdate({ title: 'Другая вкладка' }, initial);
  fireEvent.click(screen.getByText('Сохранить черновик'));
  await screen.findByText(/изменено в другой вкладке/);
  expect(title).toHaveValue('Локально');
  expect((await getUpdate(initial.item.id)).item.draft?.title).toBe(
    'Другая вкладка',
  );
});
// Название: MSW проверяет права, CSRF, дату, лимиты и доступность фото.
// Что делает: воспроизводит сценарий в тестовом окружении и проверяет поведение приложения.
// Вход: Тестовые данные, ответы сервера и действия, заданные в теле теста.
// Результат: MSW проверяет права, CSRF, дату, лимиты и доступность фото.
test('MSW проверяет права, CSRF, дату, лимиты и доступность фото', async () => {
  expect((await fetch(root, { method: 'POST' })).status).toBe(403);
  /** @type {Partial<import('../pages/updates/api.js').Draft>[]} */
  const invalid = [
    { version: '1'.repeat(81) },
    { sections: { fixes: 'x'.repeat(30001) } },
    { releaseDate: '2026-02-31' },
    { sections: { balance: '![](/api/images/missing)' } },
  ];
  for (const draft of invalid) {
    await expect(saveUpdate(draft)).rejects.toMatchObject({ status: 422 });
  }
  startMockLogin('moderator');
  passChallenge();
  await expect(getUpdate('mock-update-1')).rejects.toMatchObject({
    status: 403,
  });
});

// Название: публикация проверяет права, разделы, ссылки и версию черновика.
// Что делает: воспроизводит сценарий в тестовом окружении и проверяет поведение приложения.
// Вход: Тестовые данные, ответы сервера и действия, заданные в теле теста.
// Результат: публикация проверяет права, разделы, ссылки и версию черновика.
test('публикация проверяет права, разделы, ссылки и версию черновика', async () => {
  const form = { version: '2.0', title: 'Выпуск', summary: 'Описание' };
  const incomplete = await saveUpdate({ ...form, sections: { fixes: '   ' } });
  await expect(publishUpdate(incomplete)).rejects.toMatchObject({
    status: 422,
  });
  const external = await saveUpdate(
    { ...form, sections: { fixes: '![Фото](https://example.com/image.jpg)' } },
    incomplete,
  );
  await expect(publishUpdate(external)).rejects.toMatchObject({ status: 422 });
  const saved = await saveUpdate(
    { ...form, sections: { fixes: 'Текст', balance: '  ' } },
    external,
  );
  const published = await publishUpdate(saved);
  expect(published.item.published?.sections).toEqual({ fixes: 'Текст' });
  expect(published.item.draft).toBeNull();
  expect(published.item.editVersion).toBe(saved.item.editVersion + 1);
  await expect(publishUpdate(saved)).rejects.toMatchObject({ status: 412 });
  await expect(publishUpdate(published)).rejects.toMatchObject({ status: 409 });
  startMockLogin('moderator');
  passChallenge();
  await expect(publishUpdate(published)).rejects.toMatchObject({ status: 403 });
});
// Название: новая редакция сохраняет дату, запрет комментариев и ссылки на файлы.
// Что делает: воспроизводит сценарий в тестовом окружении и проверяет поведение приложения.
// Вход: Тестовые данные, ответы сервера и действия, заданные в теле теста.
// Результат: новая редакция сохраняет дату, запрет комментариев и ссылки на файлы.
test('новая редакция сохраняет дату, запрет комментариев и ссылки на файлы', async () => {
  const initial = await getUpdate('mock-update-2');
  const form = {
    ...fields(initial.item),
    title: 'Исправленная версия',
    coverMediaId: 'map',
    sections: { balance: '![Фото](/api/images/eos)' },
  };
  const saved = await saveUpdate(form, initial);
  const result = await publishUpdate(saved);
  expect(result.item.published).toMatchObject({
    publishedAt: initial.item.published?.publishedAt,
    commentsEnabled: false,
    title: form.title,
    sections: form.sections,
  });
  const publicResponse = await fetch(
    'http://localhost:3000/api/updates/mock-update-2',
  );
  expect(await publicResponse.json()).toEqual(result.item.published);
  await saveUpdate(
    { ...form, coverMediaId: null, sections: { fixes: 'Замена' } },
    result,
  );
  for (const id of ['map', 'eos']) {
    expect(await listReferences(id, signal)).toContainEqual(
      expect.objectContaining({
        resourceId: initial.item.id,
        scope: 'published',
        kind: 'update',
      }),
    );
  }
});

// Название: редактор возвращает разделы после сброса и повторно публикует снятый выпуск без правок.
// Что делает: воспроизводит сценарий в тестовом окружении и проверяет поведение приложения.
// Вход: Тестовые данные, ответы сервера и действия, заданные в теле теста.
// Результат: редактор возвращает разделы после сброса и повторно публикует снятый выпуск без правок.
test('редактор возвращает разделы после сброса и повторно публикует снятый выпуск без правок', async () => {
  const initial = await getUpdate('mock-update-3');
  const draft = await saveUpdate(
    {
      ...fields(initial.item),
      version: 'Рабочая',
      sections: { fixes: 'Черновой текст' },
    },
    initial,
  );
  window.history.replaceState({}, '', '/#updates/' + draft.item.id);
  render(<App />);
  const input = await screen.findByLabelText('Версия');
  fireEvent.change(input, { target: { value: 'Локальная' } });
  /** @param {string} name */
  const button = (name) => screen.getByRole('button', { name });
  fireEvent.click(button('Отбросить правки'));
  fireEvent.click(within(screen.getByRole('dialog')).getByText('Отмена'));
  expect(input).toHaveValue('Локальная');
  /** @param {string} name */
  function confirm(name) {
    fireEvent.click(button(name));
    fireEvent.click(
      within(screen.getByRole('dialog')).getByRole('button', { name }),
    );
  }
  confirm('Отбросить правки');
  await screen.findByDisplayValue(fields(initial.item).version);
  expect(
    EditorView.findFromDOM(
      screen.getByLabelText('Исправления'),
    )?.state.doc.toString(),
  ).toBe(fields(initial.item).sections.fixes ?? '');
  expect(button('Опубликовать изменения')).toBeDisabled();
  confirm('Снять с публикации');
  await screen.findByText('Снято с публикации');
  expect(screen.queryByText(/Открыть на сайте/)).toBeNull();
  const url = 'http://localhost:3000/api/updates/' + draft.item.id;
  expect((await fetch(url)).status).toBe(404);
  expect((await fetch(url + '/comments')).status).toBe(404);
  confirm('Опубликовать повторно');
  await screen.findByText(/Открыть на сайте/);
  expect(await (await fetch(url)).json()).toMatchObject({
    publishedAt: initial.item.published?.publishedAt,
    version: fields(initial.item).version,
  });
});

// Название: планирование выпуска сохраняет ввод, блокирует правки и возвращает разделы после неудачного переноса.
// Что делает: воспроизводит сценарий в тестовом окружении и проверяет поведение приложения.
// Вход: Тестовые данные, ответы сервера и действия, заданные в теле теста.
// Результат: планирование выпуска сохраняет ввод, блокирует правки и возвращает разделы после неудачного переноса.
test('планирование выпуска сохраняет ввод, блокирует правки и возвращает разделы после неудачного переноса', async () => {
  const saved = await saveUpdate({
    ...emptyUpdate,
    version: '8.2',
    title: 'Проверка',
    summary: 'Описание',
    sections: { fixes: 'Исправления' },
  });
  window.history.replaceState({}, '', '/#updates/' + saved.item.id);
  render(<App />);
  await screen.findByDisplayValue('8.2');
  const fixes = EditorView.findFromDOM(screen.getByLabelText('Исправления'));
  act(() => {
    fixes?.dispatch({ changes: { from: 0, insert: 'Текст. ' } });
  });
  /** @param {string} label */
  function open(label) {
    fireEvent.click(screen.getByRole('button', { name: label }));
    return within(screen.getByRole('dialog'));
  }
  const dialog = open('Запланировать');
  const input = dialog.getByLabelText(/Дата и время публикации/);
  fireEvent.change(input, { target: { value: '2020-01-01T10:00' } });
  fireEvent.click(dialog.getByRole('button', { name: 'Запланировать' }));
  expect(dialog.getByRole('alert')).toBeInTheDocument();
  const year = new Date().getFullYear();
  fireEvent.change(input, { target: { value: `${year + 200}-01-01T10:00` } });
  fireEvent.click(dialog.getByRole('button', { name: 'Запланировать' }));
  expect(dialog.getByRole('alert')).toHaveTextContent('3650');
  const plannedDate = `${year + 1}-01-01T10:00`;
  fireEvent.change(input, { target: { value: plannedDate } });
  fireEvent.click(dialog.getByRole('button', { name: 'Запланировать' }));
  await screen.findByText('Запланировано');
  expect(screen.queryByLabelText('Версия')).toBeNull();
  const planned = await getUpdate(saved.item.id);
  expect(planned.item.scheduledAt).toBe(new Date(plannedDate).toISOString());
  expect(planned.item.draft?.sections?.fixes).toBe('Текст. Исправления');
  expect(
    (await fetch('http://localhost:3000/api/updates/' + saved.item.id)).status,
  ).toBe(404);
  const move = open('Перенести');
  fireEvent.change(move.getByLabelText(/Дата и время публикации/), {
    target: { value: `${year + 1}-01-02T10:00` },
  });
  server.use(
    http.post(
      'http://localhost:3000/api/cms/updates/' + saved.item.id + '/publish',
      () =>
        HttpResponse.json(
          { message: 'Новый срок недоступен.' },
          { status: 422 },
        ),
      { once: true },
    ),
  );
  fireEvent.click(move.getByRole('button', { name: 'Перенести' }));
  await screen.findByText(/Прежнее расписание отменено/);
  expect((await getUpdate(saved.item.id)).item.status).toBe('draft');
  expect(
    EditorView.findFromDOM(
      screen.getByLabelText('Исправления'),
    )?.state.doc.toString(),
  ).toBe('Текст. Исправления');
});

// Название: выход выпуска обновляет открытую CMS и сохраняет дату выхода игры.
// Что делает: воспроизводит сценарий в тестовом окружении и проверяет поведение приложения.
// Вход: Тестовые данные, ответы сервера и действия, заданные в теле теста.
// Результат: выход выпуска обновляет открытую CMS и сохраняет дату выхода игры.
test('выход выпуска обновляет открытую CMS и сохраняет дату выхода игры', async () => {
  const saved = await saveUpdate({
    ...emptyUpdate,
    version: '8.2.1',
    title: 'Плановый выпуск',
    summary: 'Описание',
    releaseDate: '2026-01-02',
    sections: { balance: 'Изменение' },
  });
  const time = new Date(Date.now() + 1000).toISOString();
  const plan = await scheduleUpdate(saved, time);
  window.history.replaceState({}, '', '/#updates/' + saved.item.id);
  render(<App />);
  await screen.findByText('Запланировано');
  await screen.findByText(/Открыть на сайте/, {}, { timeout: 4000 });
  const live = await getUpdate(saved.item.id);
  expect(live.item.editVersion).toBe(plan.item.editVersion + 1);
  expect(live.item.published).toMatchObject({
    publishedAt: time,
    releaseDate: '2026-01-02',
    sections: { balance: 'Изменение' },
  });
  expect(
    await (
      await fetch('http://localhost:3000/api/updates/' + saved.item.id)
    ).json(),
  ).toEqual(live.item.published);
});
