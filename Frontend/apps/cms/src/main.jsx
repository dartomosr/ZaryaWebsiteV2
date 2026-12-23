// Модуль main.jsx — операции раздела src.
import { StrictMode } from 'react';
import { createRoot } from 'react-dom/client';
import App from './app/App.jsx';
import { apiBaseUrl } from './shared/api.js';
const root = document.getElementById('root');
if (!root) {
  throw new Error('Не найден корневой элемент приложения');
}
let mockAuth;
if (import.meta.env.DEV && import.meta.env.VITE_ENABLE_MOCKS === 'true') {
  const { enableMocking } = await import('../../../mocks/staff-browser.js');
  const login = await import('../../../mocks/login-session.js');
  mockAuth = login.mockAuth;
  await enableMocking(apiBaseUrl());
  if (import.meta.env.VITE_SHARED_PUBLICATIONS) {
    const { restorePublications } =
      await import('../../../mocks/publication-sync.js');
    const { createCmsStore } = await import('../../../mocks/cms-store.js');
    const status = document.createElement('p');
    status.hidden = true;
    status.setAttribute('role', 'status');
    status.textContent =
      'Доставка публикаций на сайт задерживается. CMS повторит попытку автоматически.';
    root.before(status);
    void restorePublications(createCmsStore(), (pending) => {
      status.hidden = !pending;
    }).catch(() => {
      status.textContent =
        'Не удалось восстановить публикации из хранилища CMS. Перезагрузите страницу.';
      status.hidden = false;
    });
  }
}
createRoot(root).render(
  <StrictMode>
    <App mockAuth={mockAuth} />
  </StrictMode>,
);
