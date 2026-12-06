import { test, expect, openDashboard, addPublisher } from './fixtures';

test('a guest who signs up and signs in keeps their collection', async ({ page }, testInfo) => {
  // Sign-up, sign-in and two full page loads: the longest flow in the suite
  test.slow();

  // Unique per run and per browser, since the database outlives the test
  const stamp = `${Date.now().toString(36)}${testInfo.workerIndex}${testInfo.project.name.slice(0, 2)}`;
  const username = `guest${stamp}`;
  const password = 'kryptonite42';

  await openDashboard(page);
  await addPublisher(page, 'Image');

  // Sign up
  await page.goto('/signup');
  await page.getByLabel('First name').fill('Bruce');
  await page.getByLabel('Last name').fill('Wayne');
  await page.getByLabel('Username').fill(username);
  await page.getByLabel('Email').fill(`${username}@example.com`);
  await page.getByLabel('Password').fill(password);
  await page.getByRole('button', { name: 'Submit' }).click();
  await page.waitForURL(url => !url.pathname.startsWith('/signup'));

  // Signing in moves the guest collection to the account
  if (!/\/signin/.test(page.url())) await page.goto('/signin');
  await page.getByLabel('Username').fill(username);
  await page.getByLabel('Password').fill(password);
  const claimed = page.waitForResponse(r => r.url().includes('/auth/claim-guest'));
  await page.locator('form').getByRole('button', { name: /sign in|submit/i }).first().click();
  expect((await claimed).ok()).toBe(true);

  await page.waitForURL(url => !url.pathname.startsWith('/signin'));
  await expect(page.evaluate(() => localStorage.getItem('token'))).resolves.toBeTruthy();

  const accountId = await page.evaluate(() => localStorage.getItem('id'));
  await page.goto(`/dashboard/${accountId}`);
  await expect(page.getByRole('link', { name: 'Image', exact: true })).toBeVisible();
});
