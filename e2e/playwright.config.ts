import { defineConfig, devices } from '@playwright/test';

/**
 * End-to-end tests for Hero-Log.
 *
 * The real API and a throwaway Postgres database handle sign-up, guest
 * sessions and the collection. The AI calls (cover scan, storyline search)
 * and S3 uploads are mocked in the browser (see fixtures.ts), so the tests are
 * fast, free and give the same answer every run.
 *
 * Needs a Postgres database named in E2E_DATABASE_URL, e.g.
 *   postgres://postgres@localhost:5432/herolog_e2e
 */

const DB_URL = process.env.E2E_DATABASE_URL ?? 'postgres://postgres@localhost:5432/herolog_e2e';
const db = new URL(DB_URL);

/** Set to use an installed Chrome instead of Playwright's own Chromium */
const chromePath = process.env.PW_CHROME_PATH;

export default defineConfig({
  testDir: './tests',
  fullyParallel: true,
  forbidOnly: !!process.env.CI,
  retries: process.env.CI ? 1 : 0,
  workers: process.env.CI ? 2 : undefined,
  timeout: 45_000,
  expect: { timeout: 10_000 },
  reporter: process.env.CI ? [['github'], ['html', { open: 'never' }]] : [['list'], ['html', { open: 'never' }]],

  use: {
    baseURL: 'http://localhost:3000',
    trace: 'retain-on-failure',
    screenshot: 'only-on-failure',
    video: 'retain-on-failure',
  },

  projects: [
    {
      name: 'chromium',
      use: {
        ...devices['Desktop Chrome'],
        ...(chromePath ? { launchOptions: { executablePath: chromePath } } : {}),
      },
    },
    {
      // Most guests try Hero-Log on a phone first
      name: 'mobile-safari',
      use: { ...devices['iPhone 14'] },
    },
  ],

  webServer: [
    {
      name: 'API',
      cwd: '../api',
      // Build the schema with the real migrations, then start the API
      command: 'npx sequelize-cli db:migrate && npm run dev',
      url: 'http://localhost:4000/health',
      reuseExistingServer: !process.env.CI,
      timeout: 120_000,
      env: {
        NODE_ENV: 'e2e',
        PORT: '4000',
        E2E_DATABASE_URL: DB_URL,
        DB_NAME: db.pathname.slice(1),
        DB_USER: decodeURIComponent(db.username),
        DB_PASSWORD: decodeURIComponent(db.password),
        DB_HOST: db.hostname,
        DB_PORT: db.port || '5432',
        JWT_SECRET: 'e2e-only-secret-not-used-anywhere-else-0123456789',
        JWT_EXPIRES_IN: '1d',
        CORS_ORIGINS: 'http://localhost:3000',
        FRONTEND_URL: 'http://localhost:3000',
        // Blank, so a local api/.env can't point the tests at the live
        // database or a paid API (dotenv never replaces a variable that's set)
        DATABASE_URL: '',
        STACKHERO_POSTGRESQL_HOST: '',
        ANTHROPIC_API_KEY: '',
        OPENAI_API_KEY: '',
        COMIC_VINE_API_KEY: '',
        AWS_ACCESS_KEY_ID: '',
        AWS_SECRET_ACCESS_KEY: '',
        SENDGRID_API_KEY: '',
      },
    },
    {
      name: 'Web',
      cwd: '../reactjs',
      command: 'npm start',
      url: 'http://localhost:3000',
      reuseExistingServer: !process.env.CI,
      timeout: 180_000,
      env: {
        BROWSER: 'none',
        PORT: '3000',
        REACT_APP_API_URL: 'http://localhost:4000',
      },
    },
  ],
});
