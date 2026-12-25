import { defineConfig, devices } from '@playwright/test';

export default defineConfig({
  testDir: 'tests/browser',
  // One browser at a time: the computers this runs on are small.
  workers: 1,
  forbidOnly: !!process.env.CI,
  reporter: 'list',
  use: { baseURL: 'http://localhost:4180/review-desk/', trace: 'retain-on-failure' },
  projects: [
    { name: 'chromium', use: devices['Desktop Chrome'] },
    // Looks are checked in one engine. What the desk does has to work in all three.
    { name: 'firefox', testMatch: /(desk|files)\.spec/, use: devices['Desktop Firefox'] },
    { name: 'webkit', testMatch: /(desk|files)\.spec/, use: devices['Desktop Safari'] },
  ],
  webServer: { command: 'npm run preview', url: 'http://localhost:4180/review-desk/', reuseExistingServer: false },
});
