import { defineConfig, devices } from '@playwright/test'

// Runs the real built app, served from the same path GitHub Pages uses.
const { defaultBrowserType: _, ...iphone } = devices['iPhone 15']

export default defineConfig({
  testDir: 'e2e',
  fullyParallel: true,
  workers: 2,
  reporter: 'list',
  use: { baseURL: 'http://localhost:4173/money-tracker/', ...iphone, timezoneId: 'America/Toronto', locale: 'en-CA' },
  webServer: [
    { command: 'npm run preview', url: 'http://localhost:4173/money-tracker/', reuseExistingServer: true },
    // The real relay, in Cloudflare's own engine, on this computer.
    { command: 'npm --prefix relay run dev', url: 'https://localhost:8787/', ignoreHTTPSErrors: true, reuseExistingServer: true, timeout: 120_000 },
  ],
  projects: [
    { name: 'chromium', use: { browserName: 'chromium', launchOptions: {
      executablePath: process.env.CHROME_PATH || undefined,
      // Any workers.dev address in a test lands on the relay above.
      args: ['--host-resolver-rules=MAP *.workers.dev 127.0.0.1:8787', '--ignore-certificate-errors', '--no-proxy-server'],
    } } },
    { name: 'safari-engine', use: { browserName: 'webkit' } },
  ],
})
