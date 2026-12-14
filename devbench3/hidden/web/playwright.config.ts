import { defineConfig } from '@playwright/test';
export default defineConfig({
  testDir: './tests', testMatch: process.env.PW_MATCH ? new RegExp(process.env.PW_MATCH) : /e2e\.spec\.ts/, retries: 0, workers: 1, timeout: 45000,
  expect: { timeout: 8000 },
  use: { ...(process.env.PW_MOBILE ? { viewport: { width: 360, height: 640 }, isMobile: true, hasTouch: true } : {}), ...(process.env.PW_VIEWPORT ? { viewport: { width: Number(process.env.PW_VIEWPORT.split('x')[0]), height: Number(process.env.PW_VIEWPORT.split('x')[1]) } } : {}), browserName: (process.env.PW_BROWSER as any) || 'chromium', timezoneId: 'UTC', baseURL: process.env.APP_URL || 'http://127.0.0.1:4173', headless: true },
  reporter: [['line'], ['json', { outputFile: process.env.PW_JSON || 'pw.json' }]],
});
