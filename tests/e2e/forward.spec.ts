import { expect, test } from '@playwright/test';
import type { Page } from '@playwright/test';
import { BattlefieldCamera } from '../../apps/client/src/camera';

const button = (page: Page, name: string) => page.getByRole('button', { name, exact: true });
const mode = (page: Page) => page.getByLabel('Reinforcement Orders', { exact: true });
const commands = (page: Page) => button(page, 'Fleet commands');
const count = (page: Page) => page.getByTestId('selected-count');

async function point(page: Page, x: number, y: number, focus = 1510) {
  await expect(page.locator('.frontier')).toHaveAttribute('data-camera-x', focus.toFixed(2));
  const rect = (await page.getByLabel('Battlefield controls').boundingBox())!;
  const camera = new BattlefieldCamera(6000, 4000, { x: 600, y: 2000 });
  camera.x = focus;
  camera.y = 2000;
  camera.resize(rect.width, rect.height);
  camera.update(0);
  return camera.screen({ x, y }, rect.width, rect.height, 7);
}

test('direct partial selection, shortcuts, flag placement and disablement preserve selection scope', async ({ page }) => {
  await page.goto('/?sandbox=forwardRally');
  const lead = await point(page, 2090, 2000);
  await page.mouse.click(lead.x, lead.y);
  await expect(count(page)).toHaveText('1');
  await expect(mode(page)).toHaveCount(0);
  await page.keyboard.press('Control+1');
  await button(page, 'Advance 1 second').click();
  await commands(page).click();
  await expect(mode(page)).toBeInViewport();
  await expect(mode(page)).toHaveValue('fleet');
  await expect(page.locator('.dispatch')).toContainText('entire fleet');
  await mode(page).selectOption('home');
  await expect(page.locator('#fleet')).toHaveValue('a-fleet-1');
  await button(page, 'Set Fleet Rally Point').click();
  await page.mouse.click(610, 254);
  await expect(count(page)).toHaveText('1');
  await commands(page).click();
  await button(page, 'Disable selected (1)').click();
  await expect(mode(page)).toHaveCount(0);
  await button(page, 'Instant once').click();
  await expect(mode(page)).toHaveValue('home');
  await commands(page).click();
  await page.keyboard.press('Escape');
  await expect(count(page)).toHaveText('0');
  await page.keyboard.press('1');
  await expect(count(page)).toHaveText('1');
  await commands(page).click();
  await expect(mode(page)).toHaveValue('home');
  await page.locator('#fleet').selectOption('a-fleet-1');
  await expect(count(page)).toHaveText('4');
  await mode(page).selectOption('rejoin');
  await button(page, 'Disband Kestrel').click();
  await expect(mode(page)).toHaveCount(0);
  await expect(count(page)).toHaveText('0');
});

test('ambiguous, unassigned and different fleet selections never edit an unrelated fleet', async ({ page }) => {
  await page.goto('/?sandbox=forwardRally');
  const first = await point(page, 2090, 2000);
  const second = await point(page, 2045, 2055);
  const picket = await point(page, 1210, 2000);
  await page.mouse.click(picket.x, picket.y);
  await commands(page).click();
  await expect(mode(page)).toHaveCount(0);
  await page.mouse.click(second.x, second.y);
  await expect(mode(page)).toHaveValue('fleet');
  await page.getByLabel('New fleet name').fill('Falcon');
  await button(page, 'Create').click();
  await button(page, 'Advance 1 second').click();
  await expect(page.locator('.dispatch')).toContainText('Falcon');
  await expect(mode(page)).toHaveValue('rejoin');
  await page.keyboard.down('Shift');
  await page.mouse.click(first.x, first.y);
  await page.keyboard.up('Shift');
  await expect(count(page)).toHaveText('2');
  await expect(mode(page)).toHaveCount(0);
  await page.locator('#fleet').selectOption('a-fleet-1');
  await expect(mode(page)).toHaveValue('fleet');
  await expect(mode(page)).toBeInViewport();
  await mode(page).selectOption('home');
  await page.mouse.click(first.x, first.y);
  await expect(mode(page)).toHaveValue('home');
  await page.mouse.click(second.x, second.y);
  await expect(mode(page)).toHaveValue('rejoin');
  await page.mouse.click(650, 210);
  await expect(mode(page)).toHaveCount(0);
  await expect(page.locator('#fleet')).toHaveValue('');
});

test('missing flag prompts, cancels, commits atomically and explains the home fallback', async ({ page }) => {
  await page.goto('/?sandbox=reinforcementOrders');
  await commands(page).click();
  await button(page, 'Clear Fleet Rally Point').click();
  await mode(page).selectOption('fleet');
  await expect(page.getByText(/Fleet rally point required/)).toBeVisible();
  await button(page, 'Cancel rally placement').click();
  await commands(page).click();
  await expect(mode(page)).toHaveValue('rejoin');
  await mode(page).selectOption('fleet');
  await page.mouse.click(605, 265);
  await commands(page).click();
  await expect(mode(page)).toHaveValue('fleet');
  await button(page, 'Clear Fleet Rally Point').click();
  await expect(mode(page)).toHaveValue('fleet');
  await expect(page.getByText(/Fleet point unavailable/)).toBeVisible();
  await button(page, 'Set Fleet Rally Point').click();
  await page.mouse.click(665, 245);
  await commands(page).click();
  await expect(page.getByText(/Fleet point unavailable/)).toHaveCount(0);
  await expect(mode(page)).toHaveValue('fleet');
});

test.describe('landscape fleet commands', () => {
  test.use({ hasTouch: true, viewport: { width: 1100, height: 520 } });
  test('tap a member and stage without selecting the whole fleet', async ({ page }) => {
    await page.goto('/?sandbox=reinforcementOrders');
    const lead = await point(page, 2090, 2000);
    await page.touchscreen.tap(lead.x, lead.y);
    await commands(page).tap();
    await expect(mode(page)).toBeInViewport();
    await mode(page).selectOption('fleet');
    await expect(mode(page)).toHaveValue('fleet');
    await expect(count(page)).toHaveText('1');
  });
});

test('forward deployments keep assignments until their next launch', async ({ page }) => {
  test.setTimeout(120_000);
  await page.goto('/?sandbox=forwardRally');
  await page.getByText('Reinforcement diagnostics').click();
  await commands(page).click();
  await page.getByLabel('Speed').selectOption('5');
  const click = (name: string) => button(page, name).click();
  const job = (n: number) => page.locator('[data-assignment="a-sandbox-' + n + '"]');
  const stage = async (n: number, where: string) => {
    await click('Resume');
    await expect(job(n)).toContainText(where + ' rally · Staged', { timeout: 24000 });
    await click('Pause');
  };
  await click('Disable up to two · Kestrel');
  await click('Instant once');
  await click('Instant once');
  await stage(2, 'Fleet');
  await expect(job(1)).toContainText('Fleet rally · Staged');
  const original = await job(1).textContent();
  const second = await job(2).textContent();
  await mode(page).selectOption('home');
  await click('Advance 1 second');
  await click('Advance 1 second');
  await expect(job(1)).toHaveText(original!);
  await click('Disable member 3');
  await click('Instant once');
  await stage(3, 'Home');
  await expect(job(1)).toHaveText(original!);
  await click('Disable member 1');
  await click('Instant once');
  await stage(1, 'Home');
  await expect(job(2)).toHaveText(second!);
  await expect(job(3)).toContainText('Home rally · Staged');
  await expect(page.getByText(/a-sandbox-4 · Manual/)).toBeVisible();
});
