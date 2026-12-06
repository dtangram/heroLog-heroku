import type { Page } from '@playwright/test';
import { test, expect, openDashboard, searchStream } from './fixtures';
import type { StreamComic } from './fixtures';

const KNIGHTFALL: StreamComic[] = [
  { title: 'Batman #497', description: 'Bane breaks the Bat.', publisher: 'DC', year: '1993', group: 'Main story', source: 'Comic Vine' },
  { title: 'Detective Comics #664', description: 'The hunt for Bane continues.', publisher: 'DC', year: '1993', group: 'Main story', source: 'Comic Vine' },
  { title: 'Shadow of the Bat #16', description: 'Arkham escapees run loose.', publisher: 'DC', year: '1993', group: 'Tie-in', source: 'Comic Vine' },
];

/** Opens Search from the guest's dashboard */
const openSearch = async (page: Page) => {
  await openDashboard(page);
  const userId = page.url().split('/').pop();
  await page.goto(`/search/${userId}`);
  await expect(page.getByRole('heading', { name: 'Search the Multiverse' })).toBeVisible();
};

test.describe('Storyline search', () => {
  test('All Comics streams results in and groups them', async ({ page }) => {
    let query = '';
    await page.route('**/search/search-all/stream?*', route => {
      query = new URL(route.request().url()).searchParams.get('q') ?? '';
      return route.fulfill({ status: 200, contentType: 'application/x-ndjson', body: searchStream(KNIGHTFALL) });
    });

    await openSearch(page);
    await page.getByRole('button', { name: 'All Comics' }).click();
    await page.getByRole('textbox', { name: 'Search comics' }).fill('Knightfall');
    await page.getByRole('button', { name: 'Search', exact: true }).click();

    await expect(page.getByRole('heading', { name: 'Results for "Knightfall"' })).toBeVisible();
    for (const comic of KNIGHTFALL) {
      await expect(page.getByRole('heading', { name: comic.title })).toBeVisible();
    }
    await expect(page.getByRole('heading', { name: /Main story/ })).toBeVisible();
    await expect(page.getByRole('heading', { name: /Tie-in/ })).toBeVisible();
    expect(query).toBe('Knightfall');
  });

  test('Find Missing leaves out what you own and says so', async ({ page }) => {
    await page.route('**/search/search-missing/*/stream?*', route =>
      route.fulfill({
        status: 200,
        contentType: 'application/x-ndjson',
        body:
          [
            { type: 'start' },
            { type: 'comic', comic: KNIGHTFALL[1] },
            { type: 'done', owned_counts: { 'Main story': 1 } },
          ]
            .map(line => JSON.stringify(line))
            .join('\n') + '\n',
      })
    );

    await openSearch(page);
    await page.getByRole('button', { name: 'Find Missing' }).click();
    await page.getByRole('textbox', { name: 'Search comics' }).fill('Knightfall');
    await page.getByRole('button', { name: 'Search', exact: true }).click();

    await expect(page.getByRole('heading', { name: 'Detective Comics #664' })).toBeVisible();
    await expect(page.getByRole('heading', { name: 'Batman #497' })).toHaveCount(0);
    await expect(page.getByText(/1 missing · you own 1/)).toBeVisible();
  });

  test('a search that fails part-way keeps the comics already found', async ({ page }) => {
    await page.route('**/search/search-all/stream?*', route =>
      route.fulfill({
        status: 200,
        contentType: 'application/x-ndjson',
        body:
          [{ type: 'start' }, { type: 'comic', comic: KNIGHTFALL[0] }, { type: 'error', error: 'overloaded' }]
            .map(line => JSON.stringify(line))
            .join('\n') + '\n',
      })
    );

    await openSearch(page);
    await page.getByRole('button', { name: 'All Comics' }).click();
    await page.getByRole('textbox', { name: 'Search comics' }).fill('Knightfall');
    await page.getByRole('button', { name: 'Search', exact: true }).click();

    await expect(page.getByRole('heading', { name: 'Batman #497' })).toBeVisible();
    await expect(page.getByText(/stopped before it finished/)).toBeVisible();
  });
});
