import { defineConfig, devices } from '@playwright/test'

// Runs the real built app, served from the same path GitHub Pages uses.
const { defaultBrowserType: _, ...iphone } = devices['iPhone 15']

export default defineConfig({
  testDir: 'e2e',
  fullyParallel: true,
  workers: 2,
  reporter: 'list',
  use: { baseURL: 'http://localhost:4173/money-tracker/', ...iphone, timezoneId: 'America/Toronto', locale: 'en-CA' },
  webServer: { command: 'npm run preview', url: 'http://localhost:4173/money-tracker/', reuseExistingServer: true },
  projects: [
    { name: 'chromium', use: { browserName: 'chromium', launchOptions: { executablePath: process.env.CHROME_PATH || undefined } } },
    { name: 'safari-engine', use: { browserName: 'webkit' } },
  ],
})
