import { expect, test } from '@playwright/test';

test('renders the built placeholder scene and processes a local probe', async ({ page }) => {
  const errors: string[] = [];
  page.on('pageerror', error => errors.push(error.message));

  const response = await page.goto('/');
  expect(response?.status()).toBe(200);
  await expect(page.getByRole('heading', { name: 'Star Realms RTS' })).toBeVisible();
  await expect(page.getByRole('img', { name: 'Placeholder space scene with teal and violet markers' })).toHaveAttribute('data-renderer', 'webgl');
  await expect(page.getByRole('heading', { name: 'Catalog validated' })).toBeVisible();
  await expect(page.getByText('50 unit designs · 80 finite market cards')).toBeVisible();
  await expect(page.getByText('Running', { exact: true })).toBeVisible();
  await expect(page.getByTestId('simulation-tick')).toHaveText(/^[1-9]\d*$/);
  await page.getByRole('button', { name: 'Run simulation probe' }).click();
  await expect(page.getByRole('status')).toHaveText(/^Probe processed · [0-9A-F]+$/);
  expect(errors).toEqual([]);
});

test('retains a responsive and usable client without WebGL', async ({ page }) => {
  await page.setViewportSize({ width: 390, height: 844 });
  await page.addInitScript(() => {
    const original = HTMLCanvasElement.prototype.getContext;
    HTMLCanvasElement.prototype.getContext = function (this: HTMLCanvasElement, id: string, ...options: unknown[]) {
      if (id.startsWith('webgl')) return null;
      return Reflect.apply(original, this, [id, ...options]);
    } as typeof original;
  });
  await page.goto('/');
  await expect(page.getByRole('img')).toHaveAttribute('data-renderer', 'fallback');
  expect(await page.locator('body').evaluate(body => body.scrollWidth)).toBeLessThanOrEqual(390);
  const probe = page.getByRole('button', { name: 'Run simulation probe' });
  await probe.focus();
  await page.keyboard.press('Enter');
  await expect(page.getByRole('status')).toHaveText(/^Probe processed/);
});
