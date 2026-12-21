import { defineConfig } from '@playwright/test'

export default defineConfig({
  testDir: 'e2e',
  testMatch: process.env.TEST_INBOX ? '**/verification.spec.ts' : '**/*.spec.ts',
  testIgnore: process.env.TEST_INBOX ? [] : ['**/verification.spec.ts'],
  workers: 2,
  timeout: 60000,
  use: {
    baseURL: 'http://127.0.0.1:4182',
    viewport: {width: 375, height: 812},
    launchOptions: { executablePath: process.env.CHROMIUM_PATH },
  },
  globalSetup: './e2e/server.ts',
  fullyParallel: true,
})
