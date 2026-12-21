import { defineConfig } from '@playwright/test'

export default defineConfig({
  testDir: 'browser-tests',
  timeout: 45_000,
  workers: 1,
  use: {
    baseURL: 'http://127.0.0.1:5181',
    channel: process.env.PLAYWRIGHT_CHANNEL || undefined,
    launchOptions: { executablePath: process.env.CHROMIUM_PATH || undefined },
    viewport: { width: 375, height: 800 },
    reducedMotion: 'reduce',
  },
  webServer: [
    {
      command: `"${process.env.PYTHON_BINARY || 'python'}" -m uvicorn app.main:app --port 8761`,
      cwd: 'backend',
      url: 'http://127.0.0.1:8761/api/v1/health',
      reuseExistingServer: false,
    },
    {
      command: 'npm run dev -- --host 127.0.0.1 --port 5181 --strictPort',
      env: { MATIR_HUT_API_PROXY: 'http://127.0.0.1:8761' },
      url: 'http://127.0.0.1:5181',
      reuseExistingServer: false,
    },
  ],
})
