import { expect, test } from '@playwright/test';
import type { Page } from '@playwright/test';
import { BattlefieldCamera } from '../../apps/client/src/camera';

const button = (page: Page, name: string) => page.getByRole('button', { name, exact: true });
const card = (page: Page) => page.getByRole('complementary', { name: 'Wreckage inspection', exact: true });
const count = (page: Page, n: number) => expect(page.locator('.frontier')).toHaveAttribute('data-wrecks', String(n));
async function point(page: Page, x: number, y: number) {
  const bounds = (await page.getByLabel('Battlefield controls').boundingBox())!;
  const camera = new BattlefieldCamera(6000,4000,{ x: 600, y: 2000 });
  camera.resize(bounds.width,bounds.height);
  camera.focus({ x: 1900, y: 2000 });
  camera.update(1);
  return camera.screen({ x,y }, bounds.width,bounds.height,7);
}

test('select, disable, inspect, follow Recovery and retire an individual hull', async ({ page }) => {
  await page.goto('/?sandbox=wreckage');
  await count(page,0);
  const p = await point(page,1900,1945);
  await page.mouse.click(p.x,p.y);
  await button(page,'Disable selected (1)').click();
  await count(page,1);
  await page.mouse.click(p.x,p.y);
  await expect(card(page)).toContainText('Viper');
  await expect(card(page)).toContainText('Kestrel');
  await expect(card(page)).toContainText('Rejoin Fleet');
  await expect(card(page)).toContainText('00:20');
  await button(page,'Advance 1 second').click();
  await expect(card(page)).toContainText('00:19');
  await button(page,'View in Recovery').click();
  await expect(page.locator('.repair-entry[aria-pressed=true]')).toContainText('00:19');
  await button(page,'Instant once').click();
  await count(page,0);
  await expect(card(page)).toHaveCount(0);
});

test('visible wreckage expires with sensor contact, including inspection', async ({ page }) => {
  await page.goto('/?sandbox=wreckageVisibility');
  await count(page,2);
  const p = await point(page,2150,2000);
  await page.mouse.click(p.x,p.y);
  await expect(card(page)).toContainText('ENEMY WRECKAGE');
  await expect(card(page)).not.toContainText('Repair');
  await button(page,'Withdraw sensor').click();
  await count(page,1);
  await expect(card(page)).toHaveCount(0);
  await button(page,'Restore sensor').click();
  await count(page,2);
  await expect(card(page)).toHaveCount(0);
});

test('ready reserve retains hulls and distinguishes purchases', async ({ page }) => {
  await page.goto('/?sandbox=wreckageCapacity');
  await button(page,'Lose relay').click();
  await button(page,'Instant once').click();
  await button(page,'Instant once').click();
  await count(page,2);
  await button(page,'Recovery').click();
  await page.locator('.repair-entry').first().click();
  await expect(card(page)).toContainText('Awaiting fleet capacity');
  await button(page,'Add relay').click();
  await count(page,0);
  await expect(card(page)).toHaveCount(0);
});

test('strategic visibility, cinematic hulls and reset', async ({ page }) => {
  test.setTimeout(60000);
  await page.goto('/?sandbox=massWreckage');
  await button(page,'Disable all').click();
  await count(page,40);
  await button(page,'Camera controls').click();
  await button(page,'Strategic').click();
  await expect.poll(async () => Number(await page.locator('.frontier').getAttribute('data-camera-distance'))).toBeGreaterThan(6000);
  await button(page,'Settings').click();
  await page.getByLabel('Strategic wreckage symbols').uncheck();
  await count(page,0);
  await button(page,'Camera controls').click();
  await button(page,'Hide HUD').click();
  await count(page,40);
  await page.keyboard.press('Escape');
  await button(page,'Reset scenario').click();
  await count(page,0);
  await expect(page.getByLabel('Strategic wreckage symbols')).toHaveCount(0);
  await button(page,'Settings').click();
  await expect(page.getByLabel('Strategic wreckage symbols')).not.toBeChecked();
});

test.describe('touch fallback', () => {
  test.use({ hasTouch: true, viewport: { width: 932,height: 430 } });
  test('tap wreckage in the tactical renderer and close without hover', async ({ page }) => {
    await page.addInitScript(() => {
      const original = HTMLCanvasElement.prototype.getContext;
      HTMLCanvasElement.prototype.getContext = function (this: HTMLCanvasElement, id: string, ...options: unknown[]) {
        if (id.startsWith('webgl')) return null;
        return Reflect.apply(original, this, [id, ...options]);
      } as typeof original;
    });
    await page.goto('/?sandbox=wreckage');
    await expect(page.locator('.frontier')).toHaveAttribute('data-renderer','fallback');
    await button(page,'Disable all').tap();
    await count(page,6);
    const p = await point(page,1900,1945);
    await page.touchscreen.tap(p.x,p.y);
    await expect(card(page)).toContainText('Viper');
    await button(page,'Close wreckage inspection').tap();
    await expect(card(page)).toHaveCount(0);
  });
});
