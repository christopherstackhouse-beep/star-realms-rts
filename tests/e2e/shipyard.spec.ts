import { expect, test, type Page } from '@playwright/test';

test.setTimeout(300000);
test.use({ viewport: { width: 1100, height: 640 } });
const button = (p: Page, name: string) => p.getByRole('button', { name, exact: true });
const ready = async (p: Page) =>
  expect(p.locator('.yard')).toHaveAttribute('data-status', 'Ready', { timeout: 75000 });
const choose = (p: Page, label: string, value: string) =>
  p.getByRole('combobox', { name: label, exact: true }).selectOption(value);
const open = (p: Page, title: string) => p.locator('summary').filter({ hasText: title }).click();
test('inspects actual geometry, changes cameras and isolates preview state', async ({ page }) => {
  const loads: string[] = [];
  page.on('response', (r) => {
    if (r.url().endsWith('.glb') && r.ok()) loads.push(r.url());
  });
  await page.goto('/?shipyard=true');
  await ready(page);
  await expect(page.locator('.frontier')).toHaveCount(0);
  await open(page, 'Diagnostics');
  await expect(page.getByText('10688', { exact: true })).toBeVisible();
  const canvas = page.locator('canvas');
  await expect.poll(async () => canvas.getAttribute('data-frame')).toBeTruthy();
  const view = () => canvas.getAttribute('data-view');
  await choose(page, 'View', 'Rear');
  await expect.poll(view, { timeout: 10000 }).toMatch(/^-/);
  await button(page, 'Perspective').click();
  await button(page, 'Reset View').click();
  await expect.poll(view, { timeout: 10000 }).toMatch(/^[1-9]/);
  const rect = (await canvas.boundingBox())!;
  const x = rect.x + rect.width / 2,
    y = rect.y + rect.height / 2;
  await page.mouse.move(x, y);
  const before = await view();
  await page.mouse.down();
  await page.mouse.move(x + 80, y + 40, { steps: 4 });
  await page.mouse.up();
  await expect.poll(view).not.toBe(before);
  const orbit = await view();
  await page.mouse.wheel(0, -320);
  await expect.poll(view).not.toBe(orbit);
  await button(page, 'Viper').click();
  await ready(page);
  await expect(page.getByText('6620', { exact: true })).toBeVisible();
  await choose(page, 'Engines', 'Maximum');
  await button(page, 'Fire').click();
  await page.getByLabel('Repeat').check();
  await page.getByLabel('Wireframe').check();
  await open(page, 'Lighting');
  await choose(page, 'Lighting preset', 'Inspection');
  await open(page, 'Components');
  await page.getByLabel('Show Viper_Cannon1').uncheck();
  await button(page, 'Viper_Hull').click();
  await button(page, 'Reset Components').click();
  await expect(page.getByLabel('Show Viper_Cannon1')).toBeChecked();
  await choose(page, 'Preview', 'Critical');
  await choose(page, 'Preview', 'Disablement');
  await expect(canvas).toHaveAttribute('data-preview', 'Disablement', { timeout: 15000 });
  await button(page, 'Pause').click();
  await button(page, 'Reset model').click();
  await expect(page.getByRole('combobox', { name: 'Preview', exact: true })).toHaveValue('Operational');
  await button(page, 'Explorer').click();
  await ready(page);
  await expect(page.getByText('17396', { exact: true })).toBeVisible();
  await choose(page, 'Preview', 'Last Stand');
  await expect(button(page, 'Fire')).toHaveCount(0);
  await button(page, 'Compare').click();
  await ready(page);
  await expect(page.locator('.yard-names strong')).toHaveText(['Scout 1.0×', 'Viper 1.2×', 'Explorer 1.6×']);
  expect(loads).toHaveLength(3);
  await button(page, 'Present').click();
  await expect(page.locator('header')).toBeHidden();
  await page.keyboard.press('Escape');
  await page.getByText('Return to game', { exact: false }).click();
  await expect(page.locator('.frontier')).toBeVisible({ timeout: 20000 });
});
test.describe('landscape', () => {
  test.use({ hasTouch: true, viewport: { width: 844, height: 390 } });
  test('touch controls and delayed asset switch', async ({ page }) => {
    let resume!: () => void;
    const hold = new Promise<void>((resolve) => {
      resume = resolve;
    });
    await page.route('**/Viper.glb', async (route) => {
      await hold;
      await route.continue();
    });
    await page.goto('/?shipyard=true&ship=viper');
    await button(page, 'Ships').tap();
    await button(page, 'Explorer').tap();
    await ready(page);
    resume();
    await button(page, 'Reset View').tap();
    await expect(page.locator('.yard-caption h2')).toHaveText('Explorer');
    await expect(page.locator('canvas')).toHaveCSS('touch-action', 'none');
    await expect(button(page, 'Reset View')).toBeInViewport();
  });
});
test('a broken GLB gives an actionable error and another ship can load', async ({ page }) => {
  await page.route('**/Scout.glb', (r) => r.fulfill({ status: 404 }));
  await page.goto('/?shipyard=true&ship=missing');
  await expect(page.getByRole('alert')).toContainText('404', { timeout: 70000 });
  await button(page, 'Viper').click();
  await ready(page);
});
test('reports unavailable WebGL without starting the battlefield', async ({ page }) => {
  await page.addInitScript(() => {
    const original = HTMLCanvasElement.prototype.getContext;
    HTMLCanvasElement.prototype.getContext = function (
      this: HTMLCanvasElement,
      id: string,
      ...options: unknown[]
    ) {
      return id.startsWith('webgl') ? null : Reflect.apply(original, this, [id, ...options]);
    } as typeof original;
  });
  await page.goto('/?shipyard=true');
  await expect(page.getByRole('alert')).toContainText('WebGL 2 unavailable', { timeout: 20000 });
  await expect(page.locator('.frontier')).toHaveCount(0);
});
