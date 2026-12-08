import { expect, test } from '@playwright/test';
import type { Page } from '@playwright/test';
import { BattlefieldCamera } from '../../apps/client/src/camera';

const stage = (page: Page) => page.getByRole('region', { name: 'The Frontier battlefield' });
const sandbox = (page: Page) => page.getByRole('region', { name: 'Local combat sandbox' });
const fleet = (page: Page) => page.getByRole('button', { name: 'Fleet commands', exact: true });

test('plays a duel with visible effects and accepts tactical controls and a designated target', async ({ page }) => {
  await page.goto('/?sandbox=duel');
  await expect(sandbox(page)).toBeVisible();
  await expect.poll(async () => Number(await stage(page).getAttribute('data-combat-effects'))).toBeGreaterThan(0);
  await expect.poll(async () => Number(await stage(page).getAttribute('data-health-bars'))).toBe(2);

  await fleet(page).click();
  await page.getByRole('button', { name: 'Select all' }).click();
  await expect(page.getByTestId('selected-count')).toHaveText('1');
  await expect(page.getByTestId('ship-hull')).toContainText('/ 3');
  await page.getByLabel('Engagement stance').selectOption('hold');
  await expect(page.getByLabel('Engagement stance')).toHaveValue('hold');
  await page.getByLabel('Targeting priority').selectOption('ships');
  await expect(page.getByLabel('Targeting priority')).toHaveValue('ships');
  await page.getByRole('button', { name: 'Attack', exact: true }).click();
  await expect(page.getByText('Choose a hostile target')).toBeVisible();

  const rect = (await page.getByLabel('Battlefield controls').boundingBox())!;
  const camera = new BattlefieldCamera(6000, 4000, { x: 600, y: 2000 });
  camera.x = Number(await stage(page).getAttribute('data-camera-x'));
  camera.y = Number(await stage(page).getAttribute('data-camera-y'));
  camera.pitch = Number(await stage(page).getAttribute('data-camera-pitch'));
  camera.distance = Number(await stage(page).getAttribute('data-camera-distance'));
  camera.yaw = Number(await stage(page).getAttribute('data-camera-yaw'));
  camera.resize(rect.width, rect.height);
  camera.update(0);
  const target = camera.screen({ x: 2330, y: 2000 }, rect.width, rect.height, 7);
  await page.mouse.click(rect.x + target.x, rect.y + target.y);
  await expect(page.getByRole('status')).toHaveText('Order received');
});

test('switches sandbox scenarios, shows disablement and resets a concluded siege', async ({ page }) => {
  await page.goto('/?sandbox=lastStand');
  await expect(sandbox(page).getByLabel('Local combat sandbox')).toHaveValue('lastStand');
  await fleet(page).click();
  await expect(page.getByText('Disabled ships: 1')).toBeVisible();
  await sandbox(page).getByLabel('Local combat sandbox').selectOption('siege');
  await expect(page.getByRole('region', { name: 'Match result' })).toBeVisible({ timeout: 16_000 });
  await page.getByRole('button', { name: 'Restart match' }).click();
  await expect(page.getByRole('region', { name: 'Match result' })).toHaveCount(0);
  await expect(sandbox(page).getByLabel('Local combat sandbox')).toHaveValue('siege');
  await sandbox(page).getByRole('link', { name: 'Leave sandbox' }).click();
  await expect(sandbox(page)).toHaveCount(0);
});
