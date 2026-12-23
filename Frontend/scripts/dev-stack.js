// Модуль dev-stack.js — операции раздела scripts.
import { spawn, spawnSync } from 'node:child_process';
import { existsSync } from 'node:fs';
import { resolve } from 'node:path';
import { createInterface } from 'node:readline';
import { setTimeout as wait } from 'node:timers/promises';
import { createServer } from 'vite';

const mode = process.argv[2];
const mock = mode !== 'api';
const apps =
  mode === 'discussion' ? ['web', 'moderation'] : ['web', 'cms', 'moderation'];
const apiUrl = 'http://localhost:5257';
const root = resolve(import.meta.dirname, '..');
/** @type {import('vite').ViteDevServer[]} */
const servers = [];
/** @type {import('node:child_process').ChildProcess | undefined} */
let api;
let stopping = false;

// stopApi — останавливает интерфейс API.
// Вход: нет параметров.
// Результат: без возвращаемого значения.
function stopApi() {
  if (
    api?.pid &&
    api.exitCode === null &&
    api.signalCode === null &&
    !api.killed
  ) {
    api.kill();
  }
}

// stop — останавливает запущенный процесс.
// Вход: code — код операции или подтверждения.
// Результат: Promise — без возвращаемого значения.
async function stop(code = 0) {
  if (stopping) {
    return;
  }
  stopping = true;
  stopApi();
  await Promise.allSettled(servers.map((server) => server.close()));
  process.exit(code);
}

// startApi — запускает сервер для HTTP-проверок.
// Вход: нет параметров.
// Результат: Promise — без возвращаемого значения.
async function startApi() {
  const cwd = resolve(
    root,
    '../Backend/ZaryaWebSiteBackend/ZaryaWebSiteBackend',
  );
  const storage = resolve(root, '../Storage');
  const paths = {
    NewsStorage__Path: resolve(storage, 'news.json'),
    UpdatesStorage__Path: resolve(storage, 'updates.json'),
    ImageStorage__Path: resolve(storage, 'Images'),
  };
  for (const path of Object.values(paths)) {
    if (!existsSync(path)) {
      throw new Error('Не найден путь к данным: ' + path);
    }
  }
  const build = spawnSync('dotnet', ['build', 'ZaryaWebSite.WebApi.csproj'], {
    cwd,
    stdio: 'inherit',
    windowsHide: true,
  });
  if (build.status !== 0) {
    throw new Error(
      'Не удалось собрать API. Проверьте .NET SDK 10 и сообщения сборки.',
    );
  }

  // Запускаем сам API без промежуточного dotnet run, чтобы остановить только свой процесс.
  api = spawn(
    'dotnet',
    ['bin/Debug/net10.0/ZaryaWebSite.WebApi.dll', '--urls', apiUrl],
    {
      cwd,
      stdio: ['ignore', 'inherit', 'inherit'],
      windowsHide: true,
      env: { ...process.env, ...paths, ASPNETCORE_ENVIRONMENT: 'Development' },
    },
  );
  api.once('error', (error) => {
    console.error(error.message);
    void stop(1);
  });
  api.once('exit', () => {
    if (!stopping) {
      console.error('API завершился. Проверьте журнал и порт 5257.');
      void stop(1);
    }
  });
  for (let attempt = 0; attempt < 60; attempt++) {
    const response = await fetch(apiUrl + '/api/auth/session', {
      signal: AbortSignal.timeout(1000),
    }).catch(() => null);
    if (response?.ok) {
      await response.body?.cancel();
      console.log('API готов: ' + apiUrl);
      return;
    }
    await wait(250);
  }
  throw new Error(
    'API не ответил на запрос сессии. Проверьте порт 5257 и журнал сервера.',
  );
}

process.once('exit', stopApi);
process.once('SIGINT', () => void stop());
process.once('SIGTERM', () => void stop());

try {
  if (!['api', 'mock', 'discussion'].includes(mode)) {
    throw new Error('Выберите режим api, mock или discussion.');
  }
  if (!mock) {
    await startApi();
  }
  // Одинаковый режим для Vite и его плагинов, даже при наличии .env.local.
  process.env.VITE_API_BASE_URL = '/api/';
  process.env.VITE_ENABLE_MOCKS = String(mock);
  const shared = mock ? await import('./dev-discussion.js') : null;
  const publications =
    mode === 'mock' ? await import('./dev-publications.js') : null;
  for (const app of apps) {
    const sync = shared && app !== 'cms';
    const server = await createServer({
      root: resolve(root, 'apps', app),
      mode: mock ? 'mock' : 'development',
      define: {
        'import.meta.env.VITE_SHARED_DISCUSSION': Boolean(sync),
        'import.meta.env.VITE_SHARED_PUBLICATIONS': Boolean(publications),
      },
      plugins: [
        sync && shared.discussion,
        publications?.publications(app === 'cms'),
      ],
    });
    servers.push(server);
    await server.listen();
  }
  console.log(mock ? 'Тестовые данные (MSW)' : 'Данные проекта (Storage)');
  for (const server of servers) {
    server.printUrls();
  }
  console.log(
    'Для остановки всех приложений нажмите Ctrl+C или введите q и Enter.',
  );
  const input = createInterface({ input: process.stdin, terminal: false });
  input.on('line', (line) => {
    if (line.trim().toLowerCase() === 'q') {
      void stop();
    }
  });
} catch (error) {
  console.error(error instanceof Error ? error.message : error);
  await stop(1);
}
