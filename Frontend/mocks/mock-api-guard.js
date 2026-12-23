// Модуль mock-api-guard.js — операции раздела mocks.
// mockApiGuard — контролирует запросы в режиме имитации.
// Вход: нет параметров.
// Результат: объект с полями name, apply, configureServer.
/** @returns {import('vite').Plugin} */
export function mockApiGuard() {
  return {
    name: 'zarya-mock-api-guard',
    apply: 'serve',
    // configureServer — подключает обработчики к серверу разработки.
    // Вход: { middlewares, config: { env } } — поля параметров компонента или запроса.
    // Результат: без возвращаемого значения.
    configureServer({ middlewares, config: { env } }) {
      if (env.VITE_ENABLE_MOCKS !== 'true') {
        return;
      }
      // Не отправляем пропущенные MSW запросы (включая запись) на настоящий API.
      middlewares.use('/api', (request, response) => {
        const message =
          'MSW не перехватил запрос. Повторите через несколько секунд.';
        console.warn(
          '[MSW]',
          request.method,
          request.url?.split('?')[0],
          message,
        );
        response.writeHead(503, {
          'Content-Type': 'text/plain; charset=utf-8',
          'Cache-Control': 'no-store',
        });
        response.end(message);
      });
    },
  };
}
