import { defineConfig, devices } from '@playwright/test';

export default defineConfig({
  testDir: 'tests/browser',
  // One browser at a time: the computers this runs on are small.
  workers: 1,
  forbidOnly: !!process.env.CI,
  reporter: 'list',
  use: { baseURL: 'http://localhost:4180/review-desk/', ...devices['Desktop Chrome'], trace: 'retain-on-failure' },
  webServer: { command: 'npm run preview', url: 'http://localhost:4180/review-desk/', reuseExistingServer: false },
});
