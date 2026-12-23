// Модуль main.jsx — операции раздела src.
import { apiBaseUrl } from './shared/config/index.js';
import { StrictMode } from 'react';
import { createRoot } from 'react-dom/client';
import { QueryClient, QueryClientProvider } from '@tanstack/react-query';
import { BrowserRouter } from 'react-router';
import App from './app/App.jsx';
import './app/styles/global.css';
const root = document.getElementById('root');
if (!root) {
  throw new Error('Не найден корневой элемент приложения');
}
const queryClient = new QueryClient();
let mockAuth;
if (import.meta.env.DEV && import.meta.env.VITE_ENABLE_MOCKS === 'true') {
  const { enableMocking } = await import('../../../mocks/browser.js');
  const login = await import('../../../mocks/login-session.js');
  mockAuth = login.mockAuth;
  const { watchDiscussion } = await import('../../../mocks/discussion-sync.js');
  await watchDiscussion(() => {
    void queryClient.invalidateQueries({ queryKey: ['discussion'] });
    void queryClient.invalidateQueries({ queryKey: ['auth', 'session'] });
  });
  const { watchPublications } =
    await import('../../../mocks/publication-sync.js');
  await watchPublications((kind) => {
    // Даже самый первый запрос мог начаться до смены снимка.
    void queryClient.cancelQueries({ queryKey: [kind] }).then(() =>
      queryClient.invalidateQueries({
        queryKey: [kind],
        refetchType: 'all',
      }),
    );
  });
  await enableMocking(apiBaseUrl());
}

createRoot(root).render(
  <StrictMode>
    <QueryClientProvider client={queryClient}>
      <BrowserRouter>
        <App mockAuth={mockAuth} />
      </BrowserRouter>
    </QueryClientProvider>
  </StrictMode>,
);
