import { wallTime } from './timing';
import { expect, test } from '@playwright/test';
import type { Page } from '@playwright/test';
import { BattlefieldCamera } from '../../apps/client/src/camera';

const stage = (page: Page) => page.getByRole('region', { name: 'The Frontier battlefield' });
const sandbox = (page: Page) => page.getByRole('region', { name: 'Local combat sandbox' });
const fleet = (page: Page) => page.getByRole('button', { name: 'Fleet commands', exact: true });
const simulationTime = (page: Page) => sandbox(page).getByRole('timer', { name: 'Simulation time' });

async function battlefieldPoint(page: Page, x: number, y: number) {
  const rect = (await page.getByLabel('Battlefield controls').boundingBox())!;
  const camera = new BattlefieldCamera(6000, 4000, { x: 600, y: 2000 });
  camera.x = Number(await stage(page).getAttribute('data-camera-x'));
  camera.y = Number(await stage(page).getAttribute('data-camera-y'));
  camera.pitch = Number(await stage(page).getAttribute('data-camera-pitch'));
  camera.distance = Number(await stage(page).getAttribute('data-camera-distance'));
  camera.yaw = Number(await stage(page).getAttribute('data-camera-yaw'));
  camera.resize(rect.width, rect.height);
  camera.update(0);
  const projected = camera.screen({ x, y }, rect.width, rect.height, 7);
  return { x: rect.x + projected.x, y: rect.y + projected.y };
}

test('pauses a duel, offers fixed stepping and shows visible effects and tactical controls', async ({ page }) => {
  await page.goto('/?sandbox=duel');
  await expect(sandbox(page)).toBeVisible();
  await expect(simulationTime(page)).toHaveText('0.00 s');
  await expect(sandbox(page).getByRole('button', { name: 'Resume' })).toBeVisible();
  await expect(stage(page)).toHaveAttribute('data-camera-x', '2295.00');
  const surface = page.getByLabel('Battlefield controls');
  await surface.focus();
  await page.keyboard.down('KeyD');
  try {
    await expect(stage(page)).not.toHaveAttribute('data-camera-x', '2295.00');
  } finally {
    await page.keyboard.up('KeyD');
  }
  await expect(simulationTime(page)).toHaveText('0.00 s');

  await fleet(page).click();
  await page.getByRole('button', { name: 'Select all' }).click();
  await expect(page.getByTestId('selected-count')).toHaveText('1');
  await expect(page.getByTestId('ship-hull')).toContainText('3 / 3');
  await expect(simulationTime(page)).toHaveText('0.00 s');
  await page.getByRole('button', { name: 'Advance 1 second' }).click();
  await expect(simulationTime(page)).toHaveText('1.00 s');
  await expect(page.getByTestId('ship-hull')).toContainText('2.9 / 3');

  await sandbox(page).getByLabel('Speed').selectOption('0.25');
  await sandbox(page).getByRole('button', { name: 'Resume' }).click();
  await expect(page.getByRole('button', { name: 'Advance 1 second' })).toBeDisabled();
  await expect.poll(async () => Number(await stage(page).getAttribute('data-combat-effects'))).toBeGreaterThan(0);
  await expect.poll(async () => Number(await stage(page).getAttribute('data-health-bars'))).toBe(2);
  await sandbox(page).getByRole('button', { name: 'Pause' }).click();
  const pausedAt = await simulationTime(page).textContent();
  await page.getByLabel('Engagement stance').selectOption('hold');
  await expect(simulationTime(page)).toHaveText(pausedAt!);
  await page.getByRole('button', { name: 'Advance 1 second' }).click();
  await expect(page.getByLabel('Engagement stance')).toHaveValue('hold');
  await page.getByLabel('Targeting priority').selectOption('ships');
  await page.getByRole('button', { name: 'Attack', exact: true }).click();
  await expect(page.getByText('Choose a hostile target')).toBeVisible();
  // Repositioning changes the hostile's coordinates after the first shot.
  const target = await battlefieldPoint(page, 2368, 2000);
  await page.mouse.click(target.x, target.y);
  await page.getByRole('button', { name: 'Advance 1 second' }).click();
  await expect(page.getByRole('status')).toHaveText('Order received');
  await fleet(page).click();
  await expect(page.getByLabel('Engagement stance')).toHaveValue('hold');
  await expect(page.getByLabel('Targeting priority')).toHaveValue('ships');
});

test('inspects hostile hull after Last Stand only while revealed, with a read-only selection and resolved log', async ({ page }) => {
  await page.goto('/?sandbox=lastStand');
  const log = page.getByRole('region', { name: 'Combat log entries' });
  const enemy = page.getByRole('region', { name: 'Enemy ship inspection' });
  await expect(stage(page)).toHaveAttribute('data-camera-x', '2260.00');
  const explorerPoint = await battlefieldPoint(page, 2240, 1985);
  await page.mouse.click(explorerPoint.x, explorerPoint.y);
  await fleet(page).click();
  await expect(page.getByTestId('ship-hull')).toContainText('1.1 / 2');

  const fighterPoint = await battlefieldPoint(page, 2290, 1985);
  await page.mouse.click(fighterPoint.x, fighterPoint.y);
  await expect(enemy.getByTestId('enemy-hull')).toHaveText('Hull 3 / 3');
  await expect(enemy).toContainText('2 damage per 10s');
  await expect(page.getByTestId('selected-count')).toHaveText('0');
  await expect(page.getByRole('button', { name: 'Attack', exact: true })).toBeDisabled();

  await sandbox(page).getByRole('button', { name: 'Combat event log' }).click();
  await expect(log).toContainText('No combat events yet');
  await page.getByRole('button', { name: 'Advance 1 second' }).click();
  await page.getByRole('button', { name: 'Advance 1 second' }).click();
  await expect(page.getByText('Disabled ships: 1')).toBeVisible();
  await expect(enemy).toHaveCount(0);
  await expect(log).toContainText('Targets outside sensor coverage');
  await expect(log).not.toContainText('Last Stand damage');

  const reveal = sandbox(page).getByLabel('Reveal Battlefield');
  await reveal.check();
  await page.mouse.click(fighterPoint.x, fighterPoint.y);
  await expect(enemy.getByTestId('enemy-hull')).toHaveText('Hull 2.3333 / 3');
  await expect(log.getByText('Last Stand damage', { exact: true })).toHaveCount(3);
  await expect(log).toContainText('Hull 3 → 2.3333');
  await expect(log).toContainText('2 total damage assigned');
  await expect(log).toContainText('lost 0.5. Hull 0.5 → 0');
  await reveal.uncheck();
  await expect(enemy).toHaveCount(0);
  await expect(log).not.toContainText('Last Stand damage');

  await sandbox(page).getByRole('button', { name: 'Reset scenario' }).click();
  await expect(simulationTime(page)).toHaveText('0.00 s');
  await expect(sandbox(page).getByRole('button', { name: 'Resume' })).toBeVisible();
  await expect(sandbox(page).getByLabel('Reveal Battlefield')).not.toBeChecked();
  await expect(log).toHaveCount(0);
});

test('switches to a paused siege, reaches defeat and restarts paused', async ({ page }) => {
  await page.goto('/?sandbox=duel');
  await sandbox(page).getByLabel('Local combat sandbox').selectOption('siege');
  await expect(simulationTime(page)).toHaveText('0.00 s');
  await expect(sandbox(page)).toContainText('starting at 5 Authority');
  await sandbox(page).getByLabel('Speed').selectOption('2');
  await sandbox(page).getByRole('button', { name: 'Resume' }).click();
  await expect(page.getByRole('region', { name: 'Match result' })).toBeVisible({ timeout: 16_000 });
  await page.getByRole('button', { name: 'Restart match' }).click();
  await expect(page.getByRole('region', { name: 'Match result' })).toHaveCount(0);
  await expect(simulationTime(page)).toHaveText('0.00 s');
  await expect(sandbox(page).getByLabel('Local combat sandbox')).toHaveValue('siege');
  await sandbox(page).getByRole('link', { name: 'Leave sandbox' }).click();
  await expect(sandbox(page)).toHaveCount(0);
});

test('runs a normal Scout delivery, deploys and withdraws raiders, and resumes trade', async ({ page }) => {
  test.setTimeout(wallTime(80_000));
  await page.goto('/?sandbox=tradeBlockade');
  const controls = sandbox(page);
  const deploy = controls.getByRole('button', { name: 'Deploy raiders' });
  const withdraw = controls.getByRole('button', { name: 'Withdraw raiders' });
  const balance = page.getByTestId('trade-balance');
  const log = page.getByRole('region', { name: 'Combat log entries' });
  const bounds = await stage(page).boundingBox();
  await expect(deploy).toBeDisabled();
  await controls.getByLabel('Speed').selectOption('2');
  await controls.getByRole('button', { name: 'Combat event log' }).click();
  await controls.getByRole('button', { name: 'Resume' }).click();
  await expect(deploy).toBeEnabled({ timeout: wallTime(22_000) });
  await expect.poll(async () => Number(await balance.textContent())).toBeGreaterThan(0);

  await deploy.click();
  await expect(log.getByText('Trade retreat', { exact: true })).not.toHaveCount(0, { timeout: wallTime(14_000) });
  await expect(log.getByText('Trade suspended', { exact: true })).toHaveCount(5, { timeout: wallTime(14_000) });
  await expect(log.getByText('Trade resumed', { exact: true })).toHaveCount(0);
  const blockadedBalance = Number(await balance.textContent());
  await withdraw.click();
  await expect(log.getByText('Trade resumed', { exact: true })).toHaveCount(5, { timeout: wallTime(19_000) });
  await expect.poll(async () => Number(await balance.textContent()), { timeout: wallTime(23_000) }).toBeGreaterThan(blockadedBalance);
  expect(await stage(page).boundingBox()).toEqual(bounds);
});

test('shows active raider target acquisition, pursuit, and weapon damage in the local log', async ({ page }) => {
  test.setTimeout(wallTime(60_000));
  await page.goto('/?sandbox=tradeRaid');
  const controls = sandbox(page);
  const log = page.getByRole('region', { name: 'Combat log entries' });
  await expect(controls).toContainText('aggressive Blob Fighters');
  await controls.getByLabel('Reveal Battlefield').check();
  await controls.getByRole('button', { name: 'Combat event log' }).click();
  await controls.getByLabel('Speed').selectOption('2');
  await controls.getByRole('button', { name: 'Resume' }).click();
  const deploy = controls.getByRole('button', { name: 'Deploy raiders' });
  await expect(deploy).toBeEnabled({ timeout: wallTime(22_000) });
  await deploy.click();
  await expect(log.getByText('Raider acquired target').first()).toBeAttached({ timeout: wallTime(15_000) });
  await expect(log.getByText('Raider pursuit').first()).toBeAttached({ timeout: wallTime(15_000) });
  await expect(log.getByText('Weapon damage').first()).toBeAttached({ timeout: wallTime(15_000) });
  await expect(log).toContainText(/Scout.*lost/);
});

test('opens the four combat trials with diagnostics opt-in and independent playback', async ({ page }) => {
  await page.goto('/?sandbox=ranges');
  const controls = sandbox(page);
  for (const id of ['ranges', 'swarm', 'screened', 'harassment']) {
    await controls.getByLabel('Local combat sandbox').selectOption(id);
    const diagnostics = controls.getByLabel('Range diagnostics');
    await expect(diagnostics).not.toBeChecked();
    await diagnostics.check();
    await expect(controls).toContainText('Solid maximum');
    await controls.getByRole('button', { name: 'Advance 1 second' }).click();
    await expect(simulationTime(page)).toHaveText('1.00 s');
    await expect.poll(async () => Number(await stage(page).getAttribute('data-health-bars'))).toBeGreaterThan(0);
  }
});
