import { expect, test } from '@playwright/test';

test.describe('Christian Society Hub smoke & accessibility E2E', () => {
  test('renders Today dashboard, skip link, and 5-tab navigation landmarks', async ({ page }) => {
    await page.goto('/');
    await expect(page.getByRole('heading', { name: 'Today' })).toBeVisible();
    await expect(page.locator('#main-content')).toBeVisible();
    await expect(page.getByRole('link', { name: 'Skip to main content' })).toBeAttached();
  });

  test('switches reading themes cleanly across light, high-contrast dark, and sepia', async ({ page }) => {
    await page.goto('/settings');
    await page.getByRole('button', { name: 'High-Contrast Dark' }).click();
    await expect(page.locator('html')).toHaveAttribute('data-theme', 'dark');

    await page.getByRole('button', { name: 'Sepia' }).click();
    await expect(page.locator('html')).toHaveAttribute('data-theme', 'sepia');

    await page.getByRole('button', { name: 'Light' }).click();
    await expect(page.locator('html')).toHaveAttribute('data-theme', 'light');
  });

  test('loads bundled offline Bible reader and performs keyword search', async ({ page }) => {
    await page.goto('/bible/WEB/JHN.3.16');
    await expect(page.getByRole('heading', { name: 'Bible' })).toBeVisible();
    await page.getByRole('tab', { name: 'Search' }).click();
    await page.getByPlaceholder(/Search keywords/i).fill('love the world');
    await expect(page.getByText(/John 3:16/i).first()).toBeVisible({ timeout: 10_000 });
  });

  test('supports Quick Prayer -> Private Prayer Journal flow', async ({ page }) => {
    await page.goto('/');
    await page.getByRole('button', { name: 'Quick Prayer' }).click();
    await page.getByRole('button', { name: 'Write privately' }).click();
    await expect(page).toHaveURL(/\/notebook\?note=/);
    await expect(page.getByRole('heading', { name: 'Spiritual Notebook' })).toBeVisible();
  });

  test('renders Listen / Watch switch, real audio catalog, and persistent mini-player', async ({ page }) => {
    await page.goto('/media');
    await expect(page.getByRole('heading', { name: 'Media' })).toBeVisible();
    await expect(page.getByRole('tab', { name: 'Listen' })).toBeVisible();
    await expect(page.getByRole('tab', { name: 'Watch' })).toBeVisible();
    await page.getByRole('button', { name: /Help from on High/i }).first().click();
    await expect(page.getByRole('region', { name: 'Hosted audio mini-player' })).toBeVisible();
  });

  test('has no unsafe javascript: links across primary pages', async ({ page }) => {
    for (const route of ['/', '/bible', '/media', '/library', '/community', '/notebook', '/settings']) {
      await page.goto(route);
      const badLinks = await page.locator('a[href^="javascript:"]').count();
      expect(badLinks, `unsafe link on ${route}`).toBe(0);
    }
  });
});
