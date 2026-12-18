import { defineConfig, devices } from '@playwright/test'
import { admin, API_URL, APP_URL, owner } from './e2e/accounts'

export default defineConfig({
  testDir: './e2e',
  globalSetup: './e2e/global-setup.ts',
  fullyParallel: false,
  workers: 1,
  forbidOnly: !!process.env.CI,
  retries: process.env.CI ? 1 : 0,
  reporter: process.env.CI ? [['github'], ['html', { open: 'never' }]] : [['list'], ['html', { open: 'never' }]],
  use: { baseURL: APP_URL, trace: 'retain-on-failure', locale: 'es-CO', timezoneId: 'America/Bogota' },
  projects: [{ name: 'chromium', use: { ...devices['Desktop Chrome'] } }],
  webServer: [
    {
      command: 'node e2e/start-backend.mjs',
      url: `${API_URL}/healthz`,
      reuseExistingServer: false,
      timeout: 180_000,
      env: {
        ADMIN_USERNAME: admin.username,
        ADMIN_PASSWORD: admin.password,
        OWNER_USERNAME: owner.username,
        OWNER_PASSWORD: owner.password,
        OWNER_EMAIL: '',
        BASE_URL: '',
        TRUSTED_PROXIES: '',
        MAX_USERS: '',
        GOOGLE_CLIENT_ID: '',
        GOOGLE_CLIENT_SECRET: '',
        MICROSOFT_CLIENT_ID: '',
        MICROSOFT_CLIENT_SECRET: '',
      },
    },
    {
      command: 'npm run build && npm run preview -- --host 127.0.0.1',
      url: APP_URL,
      reuseExistingServer: false,
      timeout: 120_000,
      env: { API_URL },
    },
  ],
})
