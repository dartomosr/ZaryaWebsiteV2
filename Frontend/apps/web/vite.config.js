// Модуль vite.config.js — операции раздела web.
import { defineConfig } from 'vitest/config';
import react from '@vitejs/plugin-react';
import { msw } from 'msw/vite';
import { mockApiGuard } from '../../mocks/mock-api-guard.js';
import { pressKitDownload } from '../../mocks/presskit-download.js';
export default defineConfig({
  publicDir: '../../packages/ui/public',
  plugins: [react(), msw(), pressKitDownload(), mockApiGuard()],
  optimizeDeps: {
    include: ['react-markdown'],
  },
  server: {
    host: '127.0.0.1',
    port: 5173,
    strictPort: true,
    proxy: { '/api': { target: 'http://localhost:5257' } },
  },
  preview: {
    host: '127.0.0.1',
    port: 6173,
    strictPort: true,
    proxy: { '/api': { target: 'http://localhost:5257' } },
  },
  test: {
    environment: 'jsdom',
    setupFiles: ['./src/app/tests/setup.js'],
    clearMocks: true,
  },
});
