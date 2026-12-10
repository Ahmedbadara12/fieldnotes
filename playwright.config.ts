import { defineConfig, devices } from '@playwright/test'

/**
 * End-to-end tests run against a real deployment, not a mock: the point is to
 * exercise the actual Postgres-backed API, the service worker and the session
 * cookie together. Point E2E_BASE_URL at a local `npm run preview` server or at
 * the deployed URL (the default).
 */
export default defineConfig({
  testDir: './e2e',
  fullyParallel: false,
  forbidOnly: !!process.env.CI,
  retries: process.env.CI ? 1 : 0,
  reporter: process.env.CI ? 'github' : 'list',
  use: {
    baseURL: process.env.E2E_BASE_URL ?? 'https://fieldnotes-ahmedbadara12s-projects.vercel.app',
    trace: 'retain-on-failure',
    screenshot: 'only-on-failure',
    video: 'off',
  },
  projects: [{ name: 'chromium', use: { ...devices['Desktop Chrome'] } }],
})
