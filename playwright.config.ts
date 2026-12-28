import { defineConfig } from '@playwright/test';

export default defineConfig({
  testDir: 'e2e',
  testMatch: '*.e2e.ts',
  workers: 1,
  webServer: { command: 'node e2e/serve.mjs', url: `http://localhost:${process.env.E2E_PORT ?? '4173'}`, reuseExistingServer: false },
});
