import { wallTime } from './timing';
import { expect, test } from '@playwright/test';
import type { Page } from '@playwright/test';

const row = (page: Page) => page.getByRole('region', { name: 'Trade Row' });
const details = (page: Page) => page.getByRole('region', { name: 'Market card details' });

async function accelerateSimulation(page: Page) {
  await page.addInitScript(() => {
    const browser: Window = window;
    const every = browser.setInterval.bind(browser);
    browser.setInterval = (callback: TimerHandler, delay?: number, ...args: unknown[]) => {
      if (delay !== 50 || typeof callback !== 'function') return every(callback, delay, ...args);
      return every(() => {
        for (let step = 0; step < 5; step += 1) callback(...args);
      }, delay);
    };
  });
}

test('shows deposits, replaces a bought market card and deploys the purchase', async ({ page }) => {
  await accelerateSimulation(page);
  await page.goto('/');
  const slots = row(page).getByRole('listitem');
  await expect(slots).toHaveCount(5);
  const first = slots.getByRole('button').filter({ hasText: /Trade Bot|Blob Fighter|Imperial Fighter/ }).first();
  const name = (await first.getAttribute('aria-label'))!.replace('Inspect ', '');
  const slot = first.locator('..');
  await first.hover();
  await expect(details(page).getByRole('heading', { name })).toBeVisible();
  const buy = details(page).getByRole('button', { name: 'Buy for 1 Trade' });
  await expect(buy).toBeDisabled();
  await expect(details(page).getByText('Insufficient Trade.')).toBeVisible();
  await first.click();
  await expect(page.getByText(/Trade deposited$/)).toBeVisible({ timeout: wallTime(30_000) });
  await expect(buy).toBeEnabled();
  const oldRemaining = Number((await row(page).getByText(/in deck/).textContent())!.split(' ')[0]);
  await buy.click();
  await expect(row(page).getByText(`${oldRemaining - 1} in deck`)).toBeVisible();
  await expect(slot.getByRole('button')).toHaveCount(1);
  await expect(details(page).getByText('This offer has been replaced.')).toBeVisible();
  const queue = page.getByRole('region', { name: 'Deployment queue' });
  await expect(queue.getByRole('progressbar', { name: `${name} deployment` })).toBeVisible();
  await expect(queue).toHaveCount(0, { timeout: wallTime(6_000) });
  await expect(page.getByText('11 / 30', { exact: true })).toHaveCount(2);
});

test.describe('touch Trade Row', () => {
  test.use({ viewport: { width: 390, height: 844 }, hasTouch: true, isMobile: true, deviceScaleFactor: 1 });

  test('opens neutral details by tap and keeps the canvas size unchanged', async ({ page }) => {
    await page.goto('/');
    const canvas = page.getByLabel('Battlefield controls');
    const before = await canvas.boundingBox();
    await row(page).getByRole('button', { name: 'Inspect Command Relay' }).tap();
    await expect(details(page).getByText('+10 capacity when built')).toBeVisible();
    await expect(details(page).getByRole('button', { name: 'Buy for 8 Trade' })).toBeDisabled();
    await expect(details(page).getByText('Construction unlocks in Milestone 05.')).toBeVisible();
    await details(page).getByRole('button', { name: 'Close market details' }).tap();
    await row(page).getByRole('button', { name: 'Inspect Explorer' }).tap();
    await expect(details(page).getByRole('heading', { name: 'Explorer' })).toBeVisible();
    await expect(details(page).getByText('Safe route yields 0.5 Trade per return.')).toBeVisible();
    expect(await canvas.boundingBox()).toEqual(before);
    expect(await page.locator('body').evaluate(body => body.scrollWidth)).toBeLessThanOrEqual(390);
  });
});
