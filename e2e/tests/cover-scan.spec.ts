import { test, expect, guestWithBatman, openNewIssue, TINY_PNG, SCAN_RESULT } from './fixtures';

test.describe('Cover scan', () => {
  test.beforeEach(async ({ page }) => {
    await guestWithBatman(page);
    await openNewIssue(page, 'Batman');
  });

  test('uploading a cover on an empty form fills it in from the scan', async ({ page }) => {
    let scanned = 0;
    page.on('request', request => {
      if (request.url().includes('/ai/scan-comic-cover')) scanned += 1;
    });

    await page.locator('input[type="file"]').first().setInputFiles({
      name: 'batman-497.png',
      mimeType: 'image/png',
      buffer: TINY_PNG,
    });

    await expect(page.getByText(/Cover scanned \(94% confidence\)/)).toBeVisible();
    await expect(page.getByLabel('Title *')).toHaveValue(SCAN_RESULT.comicBookTitle);
    await expect(page.getByLabel('Issue *')).toHaveValue(SCAN_RESULT.comicIssue);
    expect(scanned).toBe(1);
  });

  test('a cover over 1MB is turned away before it uploads', async ({ page }) => {
    let signed = false;
    page.on('request', request => {
      if (request.url().includes('/s3/sign')) signed = true;
    });

    await page.locator('input[type="file"]').first().setInputFiles({
      name: 'huge-cover.png',
      mimeType: 'image/png',
      buffer: Buffer.alloc(1024 * 1024 + 1),
    });

    await expect(page.getByRole('alertdialog', { name: /That image is too large/ })).toBeVisible();
    await expect(page.getByText('Please choose an image smaller than 1MB.')).toBeVisible();
    expect(signed).toBe(false);
  });

  test("a file that isn't JPG or PNG is turned away", async ({ page }) => {
    await page.locator('input[type="file"]').first().setInputFiles({
      name: 'cover.gif',
      mimeType: 'image/gif',
      buffer: Buffer.from('GIF89a'),
    });

    await expect(page.getByRole('alertdialog', { name: /That file type won't work/ })).toBeVisible();
  });
});
