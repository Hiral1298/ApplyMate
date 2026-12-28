import { defineConfig } from '@playwright/test';

const MOCK_API = 'http://localhost:3105';
const APP = 'http://localhost:3102';

// Runs the real Next.js app (production build in .next-e2e) against a
// fake backend, so tests are repeatable and never change real data.
export default defineConfig({
  testDir: './e2e',
  fullyParallel: false,
  workers: 1,
  reporter: [['list']],
  use: { baseURL: APP, channel: 'chrome', headless: true, trace: 'retain-on-failure' },
  webServer: [
    { command: 'node e2e/mock-api.mjs', url: `${MOCK_API}/__mock/requests`, reuseExistingServer: false, env: { MOCK_API_PORT: '3105' } },
    {
      command: 'npx next build && npx next start --port 3102',
      url: APP,
      timeout: 180_000,
      reuseExistingServer: false,
      env: { NEXT_DIST_DIR: '.next-e2e', BACKEND_URL: MOCK_API, BACKEND_INTERNAL_URL: MOCK_API },
    },
  ],
});
