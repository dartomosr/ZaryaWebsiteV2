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
let mockAuth;
if (import.meta.env.DEV && import.meta.env.VITE_ENABLE_MOCKS === 'true') {
  const { enableMocking } = await import('../../../mocks/browser.js');
  const { startMockLogin, endMockLogin } =
    await import('../../../mocks/login-session.js');
  mockAuth = { startLogin: startMockLogin, logout: endMockLogin };
  await enableMocking();
}

const queryClient = new QueryClient();

createRoot(root).render(
  <StrictMode>
    <QueryClientProvider client={queryClient}>
      <BrowserRouter>
        <App mockAuth={mockAuth} />
      </BrowserRouter>
    </QueryClientProvider>
  </StrictMode>,
);
