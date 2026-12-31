import { wallTime } from './timing';
import { expect, test } from '@playwright/test';

test('runs 25 independent repairs at 5× without moving the battlefield', async ({ page }) => {
  await page.goto('/?sandbox=massRecovery');
  const lab = page.getByRole('region', { name: 'Recovery lab' });
  const stage = page.getByLabel('Battlefield controls');
  const bounds = await stage.boundingBox();
  await expect(lab).toContainText('Active ships 25');
  await lab.getByText('Disable all').click();
  await expect(lab).toContainText('Repairing 25');
  await expect(lab).toContainText('15s left / 15s');
  await page.getByRole('combobox', { name: 'Speed' }).selectOption('5');
  await page.getByRole('button', { name: 'Resume', exact: true }).click();
  await expect(lab).toContainText('Active ships 5', { timeout: 12000 });
  await page.getByRole('button', { name: 'Pause', exact: true }).click();
  expect(await stage.boundingBox()).toEqual(bounds);
  await page.getByText('Reset scenario').click();
  await expect(lab).toContainText('Active ships 25');
  await expect(lab).toContainText('Repairing 0');
});

test('uses the recovery controls for selection, instant repair and relay loss', async ({ page }) => {
  await page.goto('/?sandbox=recovery');
  const lab = page.getByRole('region', { name: 'Recovery lab' });
  await page.getByRole('button', { name: 'Fleet commands', exact: true }).click();
  await page.getByRole('button', { name: 'Select all', exact: true }).click();
  await lab.getByText('Disable selected (5)').click();
  await expect(lab).toContainText('Repairing 5');
  await page.locator('#scenario').selectOption('instantRepair');
  await lab.getByText('Instant once').click();
  await expect(lab).toContainText('Repairing 3');
  await lab.getByText(/Recovery events/).click();
  await expect(lab).toContainText('instant repair');
  await page.locator('#scenario').selectOption('capacityCrisis');
  await lab.getByText('Lose relay').click();
  await expect(lab).toContainText('Max 30');
  await expect(lab).toContainText('Active 34');
  await page.getByRole('button', { name: 'Inspect Explorer' }).click();
  await expect(page.getByRole('region', { name: 'Market card details' })).toContainText('Insufficient contracted capacity');
  await page.goto('/?sandbox=readyReserve');
  for (let i = 0; i < 6; i++) await page.getByText('Advance 1 second').click();
  await expect(lab).toContainText('Waiting for active capacity');
  await expect(lab).toContainText('Active ships 29');
  await lab.getByText('Add relay').click();
  await expect(lab).toContainText('Ready reserve 0');
  await page.goto('/');
  await expect(page.getByLabel('Battlefield controls')).toBeVisible();
  await expect(lab).toHaveCount(0);
});

test('keeps touch recovery controls reachable inside the floating panel', async ({ page }) => {
  await page.setViewportSize({ width: 390, height: 844 });
  await page.goto('/?sandbox=recovery');
  const controls = page.getByLabel('Battlefield controls');
  const before = await controls.boundingBox();
  const lab = page.getByRole('region', { name: 'Recovery lab' });
  await lab.getByText('Recurring repair').click();
  await expect(lab).toContainText('Stored charges 1');
  await lab.getByText('Disable all').click();
  await expect(lab).toContainText('Repairing 4');
  await expect(page.getByRole('region', { name: 'Trade Row' })).toBeInViewport();
  expect(await controls.boundingBox()).toEqual(before);
});

for (const speed of [1, 2, 5]) {
  test(`Mass Casualty returns every contract at ${speed}× after disabling a running fleet`, async ({ page }) => {
    test.setTimeout(wallTime(145_000));
    const errors: string[] = [];
    page.on('pageerror', error => errors.push(error.message));
    await page.goto('/?sandbox=massRecovery');
    const lab = page.getByRole('region', { name: 'Recovery lab' });
    const timer = lab.getByRole('timer');
    await page.getByRole('combobox', { name: 'Speed' }).selectOption(String(speed));
    await page.getByRole('button', { name: 'Resume', exact: true }).click();
    await lab.getByText('Disable all').click();
    await expect(lab).toContainText('Active ships 0');
    await expect(lab).toContainText('Repairing 25');
    await expect(page.getByText('Running', { exact: true })).toBeVisible();
    const start = await timer.innerText();
    await expect(timer).not.toHaveText(start);
    await expect(lab).toContainText('Active ships 5', { timeout: wallTime(25000) });
    await expect(lab).toContainText('Active ships 25', { timeout: wallTime(100000) });
    await expect(lab).toContainText('Repairing 0');
    await expect(lab).toContainText('Ready reserve 0');
    await expect(lab).toContainText('Contracted 30');
    expect(errors).toEqual([]);
  });
}

test('paused Mass Casualty keeps Resume accessible at the end of the repair list', async ({ page }) => {
  await page.setViewportSize({ width: 390, height: 844 });
  await page.goto('/?sandbox=massRecovery');
  const lab = page.getByRole('region', { name: 'Recovery lab' });
  await lab.getByText('Disable all').click();
  await lab.locator('article').last().scrollIntoViewIfNeeded();
  await expect(page.getByText('Paused', { exact: true })).toBeInViewport();
  const resume = page.getByRole('button', { name: 'Resume', exact: true });
  await expect(resume).toBeInViewport();
  await expect(lab.getByRole('timer')).toContainText('Tick 1 · 0.05 s');
  await resume.click();
  await expect(lab.getByRole('timer')).not.toContainText('Tick 1 ·');
});
