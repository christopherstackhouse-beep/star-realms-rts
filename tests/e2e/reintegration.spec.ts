import { expect, test } from '@playwright/test';

test('recovery roster tracks the clock, reserve, loss locations and capacity without resizing', async ({ page }) => {
  await page.goto('/?sandbox=recoveryUI');
  const stage = page.locator('.frontier');
  const canvas = page.getByLabel('Battlefield controls');
  const open = page.getByRole('button', { name: 'Recovery', exact: true });
  await expect(open).toHaveText('6');
  await expect(stage).toHaveAttribute('data-camera-x', '1040.00');
  const before = await canvas.boundingBox();
  const distance = await stage.getAttribute('data-camera-distance');
  await open.click();
  const panel = page.locator('#hud-panel');
  await expect(panel).toContainText('Over capacity by 10');
  await expect(panel.locator('time').first()).toHaveText('00:04');
  const progress = panel.locator('progress').first();
  const initial = Number(await progress.getAttribute('value'));
  for (let i = 0; i < 6; i++) {
    await page.getByText('Advance 1 second').click();
    if (i === 0) expect(Number(await progress.getAttribute('value'))).toBeGreaterThan(initial);
  }
  await expect(open).toHaveText('7');
  await expect(panel).toContainText('2 awaiting capacity');
  await expect(panel).toContainText('New purchase');
  await panel.hover();
  await page.mouse.wheel(0, 560);
  await expect.poll(() => panel.evaluate(el => el.scrollTop)).toBeGreaterThan(0);
  expect(await stage.getAttribute('data-camera-distance')).toBe(distance);
  expect(await stage.getAttribute('data-camera-x')).toBe('1040.00');
  await panel.getByRole('button', { name: /Dreadnaught/ }).click();
  await expect.poll(async () => Number(await stage.getAttribute('data-camera-x'))).toBeCloseTo(840, 0);
  await panel.getByRole('button', { name: /New purchase/ }).click();
  await expect.poll(async () => Number(await stage.getAttribute('data-camera-x'))).toBeCloseTo(830, 0);
  await page.keyboard.press('Escape');
  await expect(panel).toHaveCount(0);
  expect(await canvas.boundingBox()).toEqual(before);
  await page.getByLabel('Fleet capacity details').click();
  await expect(panel).toContainText('Available for purchase');
});

test('desktop flags, mode change in flight, diagnostics and cinematic cleanup', async ({ page }) => {
  await page.goto('/?sandbox=reinforcementOrders');
  const fleet = page.getByRole('button', { name: 'Fleet commands', exact: true });
  await page.getByText('Disable lead ship').click();
  await page.getByText('Instant once').click();
  await page.getByText('Reinforcement diagnostics').click();
  await expect(page.getByText(/Joining/)).toBeVisible();
  await fleet.click();
  await page.getByLabel('Reinforcement Orders', { exact: true }).selectOption('home');
  await expect(page.getByText(/Standing order · Rally at Homeworld/)).toBeVisible();
  await expect(page.locator('[data-assignment]')).toContainText('Joining');
  await page.getByText('Set Fleet Rally Point').click();
  await page.keyboard.press('Escape');
  await expect(page.getByText('Cancel rally placement')).toHaveCount(0);
  await fleet.click();
  await page.getByText('Set Fleet Rally Point').click();
  await page.mouse.click(600, 320);
  await expect(page.getByRole('status')).toContainText('Order received');
  await page.getByRole('button', { name: 'Camera controls', exact: true }).click();
  await page.getByText('Hide HUD').click();
  await expect(page.locator('.hud-toolbar,.sandbox-overlays')).toHaveCount(0);
});

test.describe('landscape touch', () => {
  test.use({ hasTouch: true, viewport: { width: 844, height: 390 } });
  test('taps to place a home rally, reset and open recovery', async ({ page }) => {
    await page.goto('/?sandbox=rallyPoints');
    const fleet = page.getByRole('button', { name: 'Fleet commands', exact: true });
    await fleet.tap();
    await page.getByText('Set Rally Point', { exact: true }).tap();
    await page.getByText('Cancel rally placement').tap();
    await fleet.tap();
    await page.getByText('Set Rally Point', { exact: true }).tap();
    await page.touchscreen.tap(415, 170);
    await fleet.tap();
    await page.getByText('Reset Rally Point').tap();
    await expect(page.getByText('Reset Rally Point')).toBeDisabled();
    await page.getByRole('button', { name: 'Recovery', exact: true }).tap();
    await expect(page.getByText('All ships operational')).toBeVisible();
    await page.getByLabel('Close Recovery').tap();
  });
});
