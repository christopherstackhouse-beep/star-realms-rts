import { defineConfig, devices } from '@playwright/test';

const baseURL = 'http://127.0.0.1:4173';

export default defineConfig({
  testDir: './tests/e2e',
  ...(process.env.PLAYWRIGHT_SOFTWARE_GL === '1' ? { timeout: 180_000, expect: { timeout: 30_000 } } : {}),
  projects: [
    {
      name: 'chromium',
      use: {
        ...devices['Desktop Chrome'],
        ...(process.env.PLAYWRIGHT_CHROMIUM_EXECUTABLE_PATH
          ? { launchOptions: { executablePath: process.env.PLAYWRIGHT_CHROMIUM_EXECUTABLE_PATH } }
          : {}),
      },
    },
  ],
  use: { baseURL },
  webServer: {
    command: 'npm run preview -w @star-realms/client -- --host 127.0.0.1 --port 4173 --strictPort',
    url: baseURL,
    gracefulShutdown: { signal: 'SIGTERM', timeout: 5_000 },
  },
});
