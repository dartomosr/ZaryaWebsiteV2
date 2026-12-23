// Модуль playwright.discussion.config.js — операции раздела Frontend.
import { defineConfig } from '@playwright/test';

export default defineConfig({
  testDir: './tests/discussion',
  use: {
    browserName: 'chromium',
    channel: process.env.PLAYWRIGHT_CHANNEL,
    trace: 'retain-on-failure',
  },
  webServer: {
    command: 'npm run dev:all:mock',
    url: 'http://127.0.0.1:5175/',
    reuseExistingServer: false,
  },
});
