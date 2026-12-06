import { test, expect, guestWithBatman, openNewIssue, fillIssue } from './fixtures';

test.describe('Duplicate check', () => {
  test('a guest adding the same issue twice is warned before it saves', async ({ page }) => {
    await guestWithBatman(page);

    // First copy saves normally
    await openNewIssue(page, 'Batman');
    await fillIssue(page, 'Knightfall Part 1', '497');
    await page.getByRole('button', { name: 'SUBMIT' }).click();
    await expect(page).toHaveURL(/comicbooklistissues$/);
    await expect(page.getByText('1 issue · #497')).toBeVisible();

    // Same issue again: the dialog stops it
    await page.getByRole('link', { name: 'Add an Issue' }).first().click();
    await fillIssue(page, 'Knightfall Part 1', '497');
    await page.getByRole('button', { name: 'SUBMIT' }).click();

    const dialog = page.getByRole('alertdialog', { name: /Already in your collection/ });
    await expect(dialog).toBeVisible();
    await expect(dialog.getByRole('button', { name: 'Save another copy' })).toBeVisible();

    await dialog.getByRole('button', { name: "Don't save" }).click();
    await expect(dialog).toBeHidden();

    // Still one copy
    await page.goBack();
    await expect(page).toHaveURL(/comicbooklistissues$/);
    await expect(page.getByText('1 issue · #497')).toBeVisible();
  });

  test('"Save another copy" keeps both', async ({ page }) => {
    await guestWithBatman(page);

    await openNewIssue(page, 'Batman');
    await fillIssue(page, 'Knightfall Part 1', '497');
    await page.getByRole('button', { name: 'SUBMIT' }).click();
    await expect(page).toHaveURL(/comicbooklistissues$/);

    // A second copy is allowed once the collector says so
    await page.getByRole('link', { name: 'Add an Issue' }).first().click();
    await fillIssue(page, 'Knightfall Part 1', '497');
    await page.getByRole('button', { name: 'SUBMIT' }).click();
    await page.getByRole('alertdialog').getByRole('button', { name: 'Save another copy' }).click();

    await expect(page).toHaveURL(/comicbooklistissues$/);
    await expect(page.getByText(/2 issues/)).toBeVisible();
  });
});
