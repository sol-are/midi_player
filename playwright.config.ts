import { defineConfig, devices } from '@playwright/test'

// ポートは .env.example と同じ既定値。環境変数で上書きできる
const frontendPort = process.env.FRONTEND_PORT || '3100'
const baseURL = `http://localhost:${frontendPort}`

export default defineConfig({
  testDir: './tests/e2e',
  fullyParallel: true,
  forbidOnly: !!process.env.CI,
  retries: process.env.CI ? 2 : 0,
  workers: process.env.CI ? 1 : undefined,
  reporter: process.env.CI ? [['html', { open: 'never' }], ['github']] : 'html',

  use: {
    baseURL,
    trace: 'on-first-retry',
  },

  projects: [
    {
      name: 'chromium',
      use: { ...devices['Desktop Chrome'] },
    },
    {
      name: 'firefox',
      use: { ...devices['Desktop Firefox'] },
    },
    {
      name: 'webkit',
      use: { ...devices['Desktop Safari'] },
    },
  ],

  webServer: {
    command: `pnpm exec next dev -p ${frontendPort}`,
    url: baseURL,
    reuseExistingServer: !process.env.CI,
  },
})
