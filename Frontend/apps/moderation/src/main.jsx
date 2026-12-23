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
const changes = new EventTarget();
if (import.meta.env.DEV && import.meta.env.VITE_ENABLE_MOCKS === 'true') {
  const { enableMocking } = await import('../../../mocks/staff-browser.js');
  const login = await import('../../../mocks/login-session.js');
  mockAuth = login.mockAuth;
  const { watchDiscussion } = await import('../../../mocks/discussion-sync.js');
  await watchDiscussion(() => {
    return changes.dispatchEvent(new Event('change'));
  });
  const { watchPublications } =
    await import('../../../mocks/publication-sync.js');
  await watchPublications(() => {
    changes.dispatchEvent(new Event('change'));
  });
  await enableMocking(apiBaseUrl());
}
createRoot(root).render(
  <StrictMode>
    <App
      changes={changes}
      mockAuth={mockAuth}
    />
  </StrictMode>,
);
