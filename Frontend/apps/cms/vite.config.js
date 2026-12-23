// Модуль vite.config.js — операции раздела cms.
import { defineConfig } from 'vitest/config';
import react from '@vitejs/plugin-react';
import { msw } from 'msw/vite';
import { mockApiGuard } from '../../mocks/mock-api-guard.js';
const proxy = { '/api': { target: 'http://localhost:5257' } };
export default defineConfig({
  publicDir: '../../packages/ui/public',
  plugins: [react(), msw(), mockApiGuard()],
  optimizeDeps: { include: ['react-markdown'] },
  server: { host: '127.0.0.1', port: 5174, strictPort: true, proxy },
  preview: { host: '127.0.0.1', port: 6174, strictPort: true, proxy },
  test: {
    environment: 'jsdom',
    setupFiles: ['./src/test/setup.js'],
    clearMocks: true,
  },
});
