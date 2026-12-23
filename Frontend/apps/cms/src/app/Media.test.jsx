// Модуль Media.test.jsx — автоматические проверки.
import { saveUpdate } from '../pages/updates/api.js';
import { File as NodeFile } from 'node:buffer';
import {
  cleanup,
  fireEvent,
  render,
  screen,
  within,
  waitFor,
} from '@testing-library/react';
import { afterEach, beforeEach, expect, test, vi } from 'vitest';
import { http, HttpResponse } from 'msw/http';
import { server } from '../../../../mocks/staff-server.js';
import {
  startMockLogin,
  passChallenge,
  snapshot,
} from '../../../../mocks/login-session.js';
import { loadAsset } from '../../../../mocks/node-assets.js';
import { PickerDialog, MediaPicker } from '../shared/media/index.js';
import {
  fileError,
  getPreview,
  listMedia,
  listReferences,
  maxBytes,
  removeMedia,
  uploadMedia,
} from '../shared/media/api/media.js';
import { publishNews, saveNews } from '../pages/news/api/news.js';
import App from './App.jsx';

const root = 'http://localhost:3000/api/cms/media';
const signal = new AbortController().signal;
const originalURL = URL;
// В jsdom нет модальных диалогов, а fetch Node ожидает собственную реализацию multipart.
const form = await new Response('', {
  headers: { 'Content-Type': 'application/x-www-form-urlencoded' },
}).formData();
const dialog = HTMLDialogElement.prototype;

beforeEach(() => {
  Object.assign(dialog, {
    /** @this {HTMLDialogElement} */
    showModal() {
      this.setAttribute('open', '');
    },
    /** @this {HTMLDialogElement} */
    close() {
      this.removeAttribute('open');
    },
  });
  vi.stubGlobal('FormData', form.constructor);
  vi.stubGlobal('File', NodeFile);
  startMockLogin('admin');
  passChallenge();
  window.history.replaceState({}, '', '/#media');
  vi.stubGlobal(
    'URL',
    class extends originalURL {
      static createObjectURL() {
        return 'blob:test';
      }
      static revokeObjectURL() {}
    },
  );
});
afterEach(() => {
  cleanup();
  Reflect.deleteProperty(dialog, 'showModal');
  Reflect.deleteProperty(dialog, 'close');
  vi.unstubAllGlobals();
  vi.restoreAllMocks();
});

// Название: прямой вход значение из набора не открывает медиатеку.
// Что делает: воспроизводит сценарий в тестовом окружении и проверяет поведение приложения.
// Вход: Тестовые данные, ответы сервера и действия, заданные в теле теста.
// Результат: прямой вход каждое значение из набора не открывает медиатеку.
test.each(['moderator', 'zarya_test'])(
  'прямой вход %s не открывает медиатеку',
  async (name) => {
    startMockLogin(name);
    passChallenge();
    const request = vi.spyOn(globalThis, 'fetch');
    render(<App />);
    await screen.findByText('Доступ закрыт');
    expect(request).toHaveBeenCalledTimes(1);
    await expect(listMedia(1, signal)).rejects.toMatchObject({ status: 403 });
  },
);

// Название: право на медиатеку независимо от управления аккаунтами.
// Что делает: воспроизводит сценарий в тестовом окружении и проверяет поведение приложения.
// Вход: Тестовые данные, ответы сервера и действия, заданные в теле теста.
// Результат: право на медиатеку независимо от управления аккаунтами.
test('право на медиатеку независимо от управления аккаунтами', async () => {
  const session = snapshot();
  session.capabilities.canManageUsers = false;
  server.use(
    http.get('http://localhost:3000/api/auth/session', () =>
      HttpResponse.json(session),
    ),
  );
  render(<App />);
  await screen.findByText('PressKit · Архив');
  expect(screen.queryByText('Удалить')).toBeNull();
  fireEvent.click(screen.getByText('Пользователи'));
  await screen.findByText('Доступ закрыт');
});

// Название: отказ в доступе к mediaзначение из набора закрывает экран.
// Что делает: воспроизводит сценарий в тестовом окружении и проверяет поведение приложения.
// Вход: Тестовые данные, ответы сервера и действия, заданные в теле теста.
// Результат: отказ в доступе к mediaкаждое значение из набора закрывает экран.
test.each(['', '/eos/content', '/eos/references'])(
  'отказ в доступе к media%s закрывает экран',
  async (path) => {
    server.use(
      http.get(root + path, () => new HttpResponse(null, { status: 403 })),
    );
    render(<App />);
    await screen.findByText('Доступ не подтверждён');
    expect(screen.queryByRole('navigation')).toBeNull();
  },
);

// Название: загрузка, сбой, повтор и пустая медиатека.
// Что делает: воспроизводит сценарий в тестовом окружении и проверяет поведение приложения.
// Вход: Тестовые данные, ответы сервера и действия, заданные в теле теста.
// Результат: загрузка, сбой, повтор и пустая медиатека.
test('загрузка, сбой, повтор и пустая медиатека', async () => {
  server.use(
    http.get(root, () => new HttpResponse(null, { status: 503 }), {
      once: true,
    }),
    http.get(root, () =>
      HttpResponse.json({ page: 1, pageSize: 12, nextPage: null, items: [] }),
    ),
  );
  render(<MediaPicker deny={vi.fn()} />);
  expect(screen.getByText('Загружаем медиатеку…')).toBeVisible();
  fireEvent.click(await screen.findByText('Повторить'));
  await screen.findByText('Изображений нет.');
  expect(screen.queryByText('Удалить')).toBeNull();
});

// Название: редактор получает тот же файл и публичный URL без повторной загрузки.
// Что делает: воспроизводит сценарий в тестовом окружении и проверяет поведение приложения.
// Вход: Тестовые данные, ответы сервера и действия, заданные в теле теста.
// Результат: редактор получает тот же файл и публичный URL без повторной загрузки.
test('редактор получает тот же файл и публичный URL без повторной загрузки', async () => {
  const onChoose = vi.fn();
  const request = vi.spyOn(globalThis, 'fetch');
  render(
    <MediaPicker
      deny={vi.fn()}
      onChoose={onChoose}
    />,
  );
  await screen.findByText('PressKit · Архив');
  fireEvent.click(screen.getByText('PNG'));
  expect(screen.getByText('На странице нет подходящих файлов.')).toBeVisible();
  fireEvent.click(screen.getByText('WebP'));
  fireEvent.change(screen.getByRole('searchbox'), { target: { value: 'MAP' } });
  fireEvent.click(screen.getByText('Выбрать изображение'));
  expect(onChoose).toHaveBeenCalledWith(
    expect.objectContaining({
      id: 'map',
      url: 'http://localhost:3000/api/images/map',
    }),
  );
  expect(
    request.mock.calls.some(
      ([url, options]) =>
        String(url).includes('/api/images/') || options?.method === 'POST',
    ),
  ).toBe(false);
  fireEvent.click(screen.getByText('Далее'));
  await screen.findByText('Назад');
  expect(screen.getByRole('searchbox')).toHaveValue('');
  expect(screen.queryByText('Удалить')).toBeNull();
});

// Название: проверяет формат и точную границу размера до запроса.
// Что делает: воспроизводит сценарий в тестовом окружении и проверяет поведение приложения.
// Вход: Тестовые данные, ответы сервера и действия, заданные в теле теста.
// Результат: проверяет формат и точную границу размера до запроса.
test('проверяет формат и точную границу размера до запроса', async () => {
  const request = vi.spyOn(globalThis, 'fetch');
  const file = new File([new Uint8Array(maxBytes)], 'test.webp', {
    type: 'image/webp',
  });
  expect(fileError(file)).toBe('');
  await expect(
    uploadMedia(new File([file, 'x'], 'test.jpg', { type: 'image/jpeg' })),
  ).rejects.toThrow('5 МБ');
  await expect(
    uploadMedia(new File([], 'empty.png', { type: 'image/png' })),
  ).rejects.toThrow('пуст');
  await expect(
    uploadMedia(new File(['x'], 'test.svg', { type: 'image/svg+xml' })),
  ).rejects.toThrow('JPEG');
  expect(request).not.toHaveBeenCalled();
});

// Название: MSW защищает файл, проверяет CSRF и сохраняет используемые фото.
// Что делает: воспроизводит сценарий в тестовом окружении и проверяет поведение приложения.
// Вход: Тестовые данные, ответы сервера и действия, заданные в теле теста.
// Результат: MSW защищает файл, проверяет CSRF и сохраняет используемые фото.
test('MSW защищает файл, проверяет CSRF и сохраняет используемые фото', async () => {
  const data = await listMedia(1, signal);
  expect(data.nextPage).toBe(2);
  expect((await listReferences('news-photo-20', signal))[0]).toMatchObject({
    kind: 'news',
    scope: 'published',
  });
  const response = await fetch(root + '/eos', { method: 'DELETE' });
  expect(response.status).toBe(403);
  await expect(removeMedia('eos')).rejects.toMatchObject({ status: 409 });
  expect((await getPreview('eos', signal)).type).toBe('image/webp');
  const bytes = await loadAsset('map.webp');
  if (!bytes) {
    throw new Error('Нет тестового файла');
  }
  const asset = await uploadMedia(
    new File([bytes], 'copy.webp', { type: 'image/webp' }),
  );
  try {
    expect(asset.sizeBytes).toBe(bytes.byteLength);
    expect((await fetch(asset.url)).status).toBe(404);
    expect((await getPreview(asset.id, signal)).size).toBe(asset.sizeBytes);
    expect(await listReferences(asset.id, signal)).toEqual([]);
    const draft = await saveNews({
      coverMediaId: asset.id,
      bodyMarkdown: '![](' + asset.url + ')',
    });
    try {
      expect(await listReferences(asset.id, signal)).toHaveLength(1);
      await expect(removeMedia(asset.id)).rejects.toMatchObject({
        status: 409,
      });
      expect((await fetch(asset.url)).status).toBe(404);
    } finally {
      await saveNews({}, draft);
    }
  } finally {
    await removeMedia(asset.id);
  }
  await expect(getPreview(asset.id, signal)).rejects.toMatchObject({
    status: 404,
  });
});

// Название: отказ 409 оставляет файл и запрашивает новые зависимости.
// Что делает: воспроизводит сценарий в тестовом окружении и проверяет поведение приложения.
// Вход: Тестовые данные, ответы сервера и действия, заданные в теле теста.
// Результат: отказ 409 оставляет файл и запрашивает новые зависимости.
test('отказ 409 оставляет файл и запрашивает новые зависимости', async () => {
  let requests = 0;
  const item = {
    kind: 'news',
    scope: 'draft',
    resourceId: 'draft-1',
    title: '',
  };
  server.use(
    http.get(root + '/eos/references', () =>
      HttpResponse.json({
        items: requests++
          ? [item, { ...item, scope: 'revision', title: 'Сохранённая версия' }]
          : [],
      }),
    ),
  );
  render(<App />);
  fireEvent.click(await screen.findByText('Удалить'));
  const dialog = within(screen.getByRole('dialog'));
  fireEvent.click(dialog.getByText('Удалить'));
  await screen.findByText('Новость · Черновик');
  expect(screen.getByText('Новость · Редакция')).toBeVisible();
  expect(screen.getByRole('alert')).toHaveTextContent('Удаление отменено');
  expect(screen.getByRole('button', { name: 'eos.webp' })).toHaveAttribute(
    'aria-pressed',
    'true',
  );
  expect(screen.queryByText('Удалить')).toBeNull();
  expect(requests).toBe(2);
});

// Название: ошибка загрузки сохраняет файл и блокирует повторную отправку до ответа.
// Что делает: воспроизводит сценарий в тестовом окружении и проверяет поведение приложения.
// Вход: Тестовые данные, ответы сервера и действия, заданные в теле теста.
// Результат: ошибка загрузки сохраняет файл и блокирует повторную отправку до ответа.
test('ошибка загрузки сохраняет файл и блокирует повторную отправку до ответа', async () => {
  let attempts = 0;
  server.use(
    http.post(root, () => {
      attempts++;
      return HttpResponse.json(
        { code: 'INVALID_FILE', message: 'Файл отклонён.' },
        { status: 422 },
      );
    }),
  );
  render(<App />);
  fireEvent.click(await screen.findByText('Загрузить'));
  const dialog = within(screen.getByRole('dialog'));
  const input = dialog.getByLabelText('Выбрать файл');
  const file = new File(['image'], 'copy.png', { type: 'image/png' });
  fireEvent.change(input, { target: { files: [file] } });
  const submit = dialog.getByText('Загрузить');
  expect(submit).toBeDisabled();
  fireEvent.load(dialog.getByAltText('Предпросмотр загрузки'));
  fireEvent.click(submit);
  expect(submit).toBeDisabled();
  fireEvent.click(submit);
  await dialog.findByText('Файл отклонён.');
  expect(dialog.getByText('copy.png')).toBeVisible();
  expect(attempts).toBe(1);
  await waitFor(() => expect(submit).toBeEnabled());
});

// Название: прежнее изображение доступно до замены, затем защищено только редакцией.
// Что делает: воспроизводит сценарий в тестовом окружении и проверяет поведение приложения.
// Вход: Тестовые данные, ответы сервера и действия, заданные в теле теста.
// Результат: прежнее изображение доступно до замены, затем защищено только редакцией.
test('прежнее изображение доступно до замены, затем защищено только редакцией', async () => {
  const complete = {
    title: 'Публикация',
    summary: 'Анонс',
    bodyMarkdown: 'Текст',
  };
  const bytes = await loadAsset('map.webp');
  if (!bytes) {
    throw new Error('Нет тестового изображения');
  }
  const file = await uploadMedia(
    new File([bytes], 'a.webp', { type: 'image/webp' }),
  );
  const draft = await saveNews({
    ...complete,
    bodyMarkdown: '![Фото](' + file.url + ')',
  });
  const endpoint = 'http://localhost:3000/api/news/' + draft.item.id;
  expect((await fetch(endpoint)).status).toBe(404);
  expect((await fetch(file.url)).status).toBe(404);
  async function checkPhoto() {
    const response = await fetch(file.url);
    expect(response.status).toBe(200);
    expect((await response.arrayBuffer()).byteLength).toBe(file.sizeBytes);
  }
  const first = await publishNews(draft);
  await checkPhoto();
  await expect(removeMedia(file.id)).rejects.toMatchObject({ status: 409 });
  const replacement = await saveNews(
    { ...complete, coverMediaId: 'map' },
    first,
  );
  expect(await (await fetch(endpoint)).json()).toEqual(first.item.published);
  await checkPhoto();
  const second = await publishNews(replacement);
  expect(second.item.published?.publishedAt).toBe(
    first.item.published?.publishedAt,
  );
  expect(await (await fetch(endpoint)).json()).toEqual(second.item.published);
  expect((await fetch(file.url)).status).toBe(404);
  expect(await listReferences(file.id, signal)).toEqual([
    expect.objectContaining({ scope: 'revision' }),
  ]);
  await expect(removeMedia(file.id)).rejects.toMatchObject({ status: 409 });
});

// Название: окно выбора позволяет отменить действие и подтвердить файл независимо от панели сведений.
// Что делает: воспроизводит сценарий в тестовом окружении и проверяет поведение приложения.
// Вход: Тестовые данные, ответы сервера и действия, заданные в теле теста.
// Результат: окно выбора позволяет отменить действие и подтвердить файл независимо от панели сведений.
test('окно выбора позволяет отменить действие и подтвердить файл независимо от панели сведений', async () => {
  const close = vi.fn();
  const choose = vi.fn();
  render(
    <PickerDialog
      label="Обложка обновления"
      deny={vi.fn()}
      close={close}
      choose={choose}
    />,
  );
  const modal = screen.getByRole('dialog', { name: 'Обложка обновления' });
  const tools = within(modal);
  const confirm = tools.getByRole('button', { name: 'Выбрать изображение' });
  expect(confirm).toBeDisabled();
  fireEvent.click(await tools.findByRole('button', { name: 'map.webp' }));
  expect(confirm).toBeEnabled();
  expect(confirm.closest('.media-content')).toBeNull();
  fireEvent.click(tools.getByText('Светлый фон'));
  expect(modal.querySelector('.media-preview')).toHaveClass('light');
  fireEvent.click(tools.getByRole('button', { name: 'Закрыть' }));
  fireEvent.click(tools.getByRole('button', { name: 'Отмена' }));
  fireEvent(modal, new Event('cancel'));
  fireEvent.click(modal, { clientX: 20, clientY: 20 });
  expect(close).toHaveBeenCalledTimes(4);
  expect(choose).not.toHaveBeenCalled();
  fireEvent.click(confirm);
  expect(choose).toHaveBeenCalledWith(expect.objectContaining({ id: 'map' }));
});

// Название: обложка и разделы обновления защищают фото до удаления последней ссылки.
// Что делает: воспроизводит сценарий в тестовом окружении и проверяет поведение приложения.
// Вход: Тестовые данные, ответы сервера и действия, заданные в теле теста.
// Результат: обложка и разделы обновления защищают фото до удаления последней ссылки.
test('обложка и разделы обновления защищают фото до удаления последней ссылки', async () => {
  const bytes = await loadAsset('map.webp');
  if (!bytes) {
    throw new Error('Нет тестового изображения');
  }
  const file = await uploadMedia(
    new File([bytes], 'update.webp', { type: 'image/webp' }),
  );
  const image = '![Фото](' + file.url + ')';
  let current = await saveUpdate({
    coverMediaId: file.id,
    sections: { changes: image, fixes: image },
  });
  for (const key of ['newFeatures', 'changes', 'fixes', 'balance']) {
    expect(await listReferences(file.id, signal)).toEqual([
      expect.objectContaining({
        kind: 'update',
        resourceId: current.item.id,
        scope: 'draft',
      }),
    ]);
    current = await saveUpdate({ sections: { [key]: image } }, current);
    await expect(removeMedia(file.id)).rejects.toMatchObject({ status: 409 });
  }
  await saveUpdate({ sections: {} }, current);
  expect(await listReferences(file.id, signal)).toEqual([]);
  await removeMedia(file.id);
});
