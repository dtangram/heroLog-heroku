import { test as base, expect, Page, Route } from '@playwright/test';

export const API = 'http://localhost:4000';

/** A 1×1 PNG, small enough to pass the 1MB upload limit */
export const TINY_PNG = Buffer.from(
  'iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAYAAAAfFcSJAAAADUlEQVR42mP8z8BQDwAEhQGAhKmMIQAAAABJRU5ErkJggg==',
  'base64'
);

/** Where the mocked S3 upload says the cover now lives */
export const FAKE_COVER_URL = 'https://herolog-test-covers.s3.amazonaws.com/covers/batman-497.png';

/** What the mocked cover scan reads off the cover */
export const SCAN_RESULT = {
  comicBookTitle: 'Batman',
  comicIssue: '497',
  comicBookVolume: '1',
  comicBookYear: '1993',
  comicBookPublisher: 'DC',
  author: 'Doug Moench',
  penciler: 'Jim Aparo',
  inker: 'Dick Giordano',
  coverartist: 'Kelley Jones',
  type: 'regular',
  confidence: 0.94,
};

/** One comic from a mocked All Comics / Find Missing stream */
export interface StreamComic {
  title: string;
  description: string;
  publisher: string;
  year: string;
  group?: 'Main story' | 'Tie-in' | 'Related';
  already_owned?: boolean;
  source?: string;
}

/** The NDJSON body the search stream endpoints send */
export const searchStream = (comics: StreamComic[]): string =>
  [
    { type: 'start' },
    ...comics.map(comic => ({ type: 'comic', comic })),
    { type: 'done' },
  ]
    .map(line => JSON.stringify(line))
    .join('\n') + '\n';

const json = (route: Route, body: unknown, status = 200) =>
  route.fulfill({ status, contentType: 'application/json', body: JSON.stringify(body) });

/**
 * Every test starts in a fresh browser context, so it's a new guest with an
 * empty collection. These routes keep the AI and S3 out of it.
 */
export const test = base.extend<{ mockServices: void }>({
  mockServices: [
    async ({ page }, use) => {
      // Nothing leaves the machine: fonts, analytics, Google sign-in, covers
      await page.route(
        url => !['localhost', '127.0.0.1'].includes(url.hostname),
        route => route.abort()
      );

      // S3: sign the upload, accept the PUT, serve the "uploaded" cover
      await page.route('**/api/s3/sign', route =>
        json(route, {
          success: true,
          data: { signedRequest: 'https://herolog-test-covers.s3.amazonaws.com/upload?signed=1', url: FAKE_COVER_URL },
        })
      );
      await page.route('https://herolog-test-covers.s3.amazonaws.com/**', route =>
        route.request().method() === 'PUT'
          ? route.fulfill({ status: 200 })
          : route.fulfill({ status: 200, contentType: 'image/png', body: TINY_PNG })
      );

      // Cover scan (Claude vision)
      await page.route('**/api/ai/scan-comic-cover', route => json(route, { success: true, data: SCAN_RESULT }));

      await use();
    },
    { auto: true },
  ],
});

export { expect };

/** On a phone the nav sits behind the menu button; open it like a visitor would */
export const openNav = async (page: Page) => {
  const toggle = page.getByRole('button', { name: 'Toggle navigation' });
  if (await toggle.isVisible()) {
    await toggle.click();
    await expect(page.getByRole('link', { name: 'DASHBOARD' }).first()).toBeVisible();
  }
};

/** The guest's dashboard, reached the way a visitor would */
export const openDashboard = async (page: Page) => {
  await page.goto('/');
  await openNav(page);
  await page.getByRole('link', { name: 'DASHBOARD' }).first().click();
  await expect(page).toHaveURL(/\/dashboard\/[^/]+$/);
};

export const addPublisher = async (page: Page, name: string) => {
  await page.getByRole('link', { name: 'Add Publisher' }).first().click();
  await page.getByLabel('Publisher Name').fill(name);
  await page.getByRole('button', { name: 'SUBMIT' }).click();
  await expect(page).toHaveURL(/\/dashboard\/[^/]+$/);
  await expect(page.getByRole('link', { name, exact: true })).toBeVisible();
};

export const addTitle = async (page: Page, publisher: string, title: string) => {
  await page.getByRole('link', { name: publisher, exact: true }).click();
  await page.getByRole('link', { name: 'Add a Title' }).first().click();
  await page.locator('#cbTitle').fill(title);
  await page.getByRole('button', { name: 'SUBMIT' }).click();
  await expect(page).toHaveURL(/comicbooklist$/);
  await expect(page.getByRole('link', { name: title, exact: true })).toBeVisible();
};

/** Opens the Add an Issue form for a title on the current title list */
export const openNewIssue = async (page: Page, title: string) => {
  await page.getByRole('link', { name: title, exact: true }).click();
  await expect(page).toHaveURL(/comicbooklistissues$/);
  await page.getByRole('link', { name: 'Add an Issue' }).first().click();
  await expect(page.getByLabel('Issue *')).toBeVisible();
};

export const fillIssue = async (page: Page, title: string, issue: string) => {
  await page.getByLabel('Title *').fill(title);
  await page.getByLabel('Issue *').fill(issue);
  await page.getByLabel('Regular cover').check();
};

/** A guest with DC → Batman, ready for issues */
export const guestWithBatman = async (page: Page) => {
  await openDashboard(page);
  await addPublisher(page, 'DC');
  await addTitle(page, 'DC', 'Batman');
};
