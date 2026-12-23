// Модуль dev-discussion.js — операции раздела scripts.
import { initialState } from '../mocks/discussion-state.js';

// Только для двух локальных dev-серверов. Сессии остаются в своих вкладках.
let value = initialState();
let version = 0;
/** @type {Set<import('vite').ViteDevServer>} */
const servers = new Set();
/** @type {import('vite').Plugin} */
export const discussion = {
  name: 'zarya-discussion',
  // configureServer — подключает обработчики к серверу разработки.
  // Вход: server — адрес или процесс сервера.
  // Результат: без возвращаемого значения.
  configureServer(server) {
    servers.add(server);
    server.httpServer?.once('close', () => servers.delete(server));
    server.ws.on(
      'zarya:discussion',
      ({ id, revision, value: next }, client) => {
        if (!next || revision !== version) {
          client.send('zarya:state', { id, version, value, accepted: !next });
          return;
        }
        // Запоздавшая запись не должна возвращать уже стёртый автором текст.
        value = next;
        version++;
        for (const peer of servers) {
          peer.ws.send('zarya:state', { id, version, value, accepted: true });
        }
      },
    );
  },
};
