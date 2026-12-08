import { expect, test } from '@playwright/test';
import type { Page } from '@playwright/test';
import { BattlefieldCamera } from '../../apps/client/src/camera';

const battlefield = (page: Page) => page.getByRole('region', { name: 'The Frontier battlefield' });
const tool = (page: Page, name: string) => page.getByRole('navigation', { name: 'Battlefield toolbar' }).getByRole('button', { name, exact: true });
const surface = (page: Page) => page.locator('canvas[aria-label="Battlefield controls"]');

async function cameraValue(page: Page, key: string) {
  return Number(await battlefield(page).getAttribute(`data-camera-${key}`));
}

async function canvasPoint(page: Page, x: number, y: number, elevation = 7) {
  const rect = await surface(page).boundingBox();
  if (!rect) throw new Error('The battlefield canvas is outside the viewport');
  const camera = new BattlefieldCamera(6000, 4000, { x: 600, y: 2000 });
  camera.x = await cameraValue(page, 'x');
  camera.y = await cameraValue(page, 'y');
  camera.pitch = await cameraValue(page, 'pitch');
  camera.distance = await cameraValue(page, 'distance');
  camera.yaw = await cameraValue(page, 'yaw');
  camera.resize(rect.width, rect.height);
  camera.update(0);
  const position = camera.screen({ x, y }, rect.width, rect.height, elevation);
  return { x: rect.x + position.x, y: rect.y + position.y };
}

async function openBattlefield(page: Page) {
  const response = await page.goto('/');
  expect(response?.status()).toBe(200);
  await expect(battlefield(page)).toHaveAttribute('data-renderer', 'webgl');
  await expect(battlefield(page)).toHaveAttribute('data-camera-x', '830.00');
}

test('renders the built Frontier and preserves the Milestone 00 local probe', async ({ page }) => {
  const errors: string[] = [];
  page.on('pageerror', error => errors.push(error.message));
  await openBattlefield(page);
  await expect(page.getByRole('heading', { name: 'Star Realms RTS' })).toBeVisible();
  await expect(page.getByRole('heading', { name: 'The Frontier' })).toBeVisible();
  await expect(page.getByRole('region', { name: 'Trade Row' }).getByRole('listitem')).toHaveCount(5);
  await expect(page.getByText('Development performance')).toHaveCount(0);
  await tool(page, 'Settings').click();
  await expect(page.getByText('Catalog validated · 50 designs · 80 market cards')).toBeVisible();
  await expect(page.getByTestId('simulation-tick')).toHaveText(/^[1-9]\d*$/);
  await page.getByRole('button', { name: 'Run simulation probe' }).click();
  await expect(page.getByRole('status')).toHaveText(/^Probe processed · [0-9A-F]+$/);
  expect(errors).toEqual([]);
});

test('keeps the canvas and camera fixed as floating panels open, switch and close', async ({ page }) => {
  await openBattlefield(page);
  const frame = (await surface(page).boundingBox())!;
  const viewport = page.viewportSize()!;
  const trade = (await page.getByRole('region', { name: 'Trade Row' }).boundingBox())!;
  const minimap = (await page.getByRole('button', { name: 'Navigate minimap' }).boundingBox())!;
  const fleet = tool(page, 'Fleet commands');
  const settings = tool(page, 'Settings');
  const fleetIcon = (await fleet.boundingBox())!;
  const camera = () => Promise.all(['x', 'y', 'yaw', 'pitch', 'distance'].map(key => cameraValue(page, key)));
  const initialCamera = await camera();
  const expectSteadyBattlefield = async () => {
    expect(await surface(page).boundingBox()).toEqual(frame);
    expect(await camera()).toEqual(initialCamera);
  };

  expect(frame).toEqual({ x: 0, y: 0, width: viewport.width, height: trade.y });
  expect(trade.y + trade.height).toBe(viewport.height);
  const resourcePointerTarget = await page.getByText('Authority', { exact: true }).evaluate(node => {
    const { x, y, width, height } = node.getBoundingClientRect();
    return document.elementFromPoint(x + width / 2, y + height / 2)?.getAttribute('aria-label');
  });
  expect(resourcePointerTarget).toBe('Battlefield controls');
  expect(minimap.x).toBeLessThan(25);
  expect(frame.height - (minimap.y + minimap.height)).toBeLessThan(25);
  expect(fleetIcon.width).toBe(30);
  expect(fleetIcon.height).toBe(30);
  await expect(fleet).toHaveAttribute('title', 'Fleet commands');
  await expect(page.locator('#hud-panel')).toHaveCount(0);
  await expect(page.getByRole('img', { name: 'Fleet recovery (reserved)' })).toBeVisible();
  await expect(page.getByText('Explorer', { exact: true })).toBeVisible();
  await expect(page.getByText('Command Relay', { exact: true })).toBeVisible();

  await fleet.click();
  const fleetPanel = page.getByRole('region', { name: 'Fleet commands' });
  const panel = (await fleetPanel.boundingBox())!;
  expect(panel.x).toBeGreaterThan(fleetIcon.x + fleetIcon.width);
  expect(panel.y).toBe(fleetIcon.y);
  expect(panel.y + panel.height).toBeLessThan(minimap.y);
  await expectSteadyBattlefield();
  await page.getByRole('button', { name: 'Select all' }).click();
  await page.getByRole('button', { name: 'Pause auto trade' }).click();
  await expect(page.getByText('Holding')).toBeVisible();

  await settings.click();
  await expect(fleetPanel).toHaveCount(0);
  await expect(settings).toHaveAttribute('aria-expanded', 'true');
  const settingsPanel = (await page.getByRole('region', { name: 'Settings' }).boundingBox())!;
  expect(settingsPanel.y).toBe((await settings.boundingBox())!.y);
  await expectSteadyBattlefield();
  await page.getByRole('button', { name: 'Close Settings' }).click();
  await expect(settings).toBeFocused();
  await expect(page.locator('#hud-panel')).toHaveCount(0);
  await fleet.click();
  await expect(page.getByText('Holding')).toBeVisible();
  await fleet.click();
  await expect(page.locator('#hud-panel')).toHaveCount(0);
  await expectSteadyBattlefield();
});

test('pans, rotates, tilts and zooms the camera, navigates the minimap and exits cinematic', async ({ page }) => {
  await openBattlefield(page);
  await surface(page).focus();
  await page.keyboard.down('d');
  await expect.poll(() => cameraValue(page, 'x')).toBeGreaterThan(900);
  await page.keyboard.up('d');
  await page.keyboard.down('e');
  await expect.poll(() => cameraValue(page, 'yaw')).toBeLessThan(-0.1);
  await page.keyboard.up('e');
  const rect = (await surface(page).boundingBox())!;
  await page.mouse.move(rect.x + rect.width / 2, rect.y + rect.height / 2);
  await page.keyboard.down('Alt');
  await page.mouse.down({ button: 'middle' });
  await page.mouse.move(rect.x + rect.width / 2, rect.y + rect.height / 2 + 40, { steps: 7 });
  await page.mouse.up({ button: 'middle' });
  await page.keyboard.up('Alt');
  await expect.poll(() => cameraValue(page, 'pitch')).toBeGreaterThan(1.2);
  await page.mouse.wheel(120, 120);
  await expect.poll(() => cameraValue(page, 'distance')).toBeGreaterThan(1850);

  await tool(page, 'Camera controls').click();
  await page.getByRole('button', { name: 'Strategic', exact: true }).click();
  await expect.poll(() => cameraValue(page, 'distance')).toBeGreaterThan(6000);
  await page.getByRole('button', { name: 'Navigate minimap' }).click({ position: { x: 20, y: 20 } });
  await expect.poll(() => cameraValue(page, 'x')).toBeLessThan(1150);

  await surface(page).focus();
  await page.keyboard.press('Home');
  await expect.poll(async () => Math.abs((await cameraValue(page, 'x')) - 830)).toBeLessThan(3);
  await page.getByRole('button', { name: 'Cinematic', exact: true }).click();
  await expect.poll(() => cameraValue(page, 'distance')).toBeLessThan(720);
  await page.getByRole('button', { name: 'Hide HUD' }).click();
  await expect(page.getByRole('navigation', { name: 'Battlefield toolbar' })).toHaveCount(0);
  await expect(page.getByRole('region', { name: 'Trade Row' })).toHaveCount(0);
  await expect(page.getByRole('button', { name: 'Navigate minimap' })).toBeHidden();
  await expect(page.getByRole('button', { name: 'Exit cinematic' })).toBeVisible();
  expect((await surface(page).boundingBox())?.height).toBe(page.viewportSize()?.height);
  await page.keyboard.press('Escape');
  await expect(tool(page, 'Fleet commands')).toBeVisible();
  await expect(tool(page, 'Camera controls')).toHaveAttribute('aria-expanded', 'false');
});

test('routes Ctrl-wheel trackpad input and Safari gesture events to the camera', async ({ page }) => {
  await openBattlefield(page);
  const rect = (await surface(page).boundingBox())!;
  const browserZoom = () => page.evaluate(() => ({
    width: window.innerWidth,
    visualScale: window.visualViewport?.scale,
    devicePixelRatio: window.devicePixelRatio,
  }));
  const initial = await browserZoom();
  await page.mouse.move(rect.width / 2, rect.height / 2);
  await page.keyboard.down('Control');
  await page.mouse.wheel(0, -125);
  await page.keyboard.up('Control');
  await expect.poll(() => cameraValue(page, 'distance')).toBeLessThan(1380);
  expect(await browserZoom()).toEqual(initial);

  const cancelled = await surface(page).evaluate(element => {
    return ['gesturestart', 'gesturechange', 'gestureend'].map(type => {
      const event = new Event(type, { bubbles: true, cancelable: true });
      Object.defineProperty(event, 'scale', { value: type === 'gesturechange' ? 1.4 : 1 });
      return !element.dispatchEvent(event);
    });
  });
  expect(cancelled).toEqual([true, true, true]);
  await expect.poll(() => cameraValue(page, 'distance')).toBeLessThan(1010);
  expect(await browserZoom()).toEqual(initial);
});

test('reorganizes stationary ships directly from the formation panel', async ({ page }) => {
  await openBattlefield(page);
  await tool(page, 'Fleet commands').click();
  await page.getByRole('button', { name: 'Select all' }).click();
  await page.getByRole('button', { name: 'Pause auto trade' }).click();
  await expect(page.getByText('Holding')).toBeVisible();
  const before = await page.getByTestId('ship-position').textContent();
  await expect(page.getByText('Holding')).toBeVisible();
  await tool(page, 'Fleet formations').click();
  // Balanced is already highlighted. Choosing it still applies the formation.
  await page.getByRole('button', { name: 'Balanced', exact: true }).click();
  await expect(page.getByRole('status')).toHaveText('Order received');
  await tool(page, 'Fleet commands').click();
  await expect(page.getByText('Underway')).toBeVisible();
  await expect(page.getByTestId('ship-position')).not.toHaveText(before!);
});

async function holdStartingScouts(page: Page) {
  await tool(page, 'Fleet commands').click();
  await page.getByRole('button', { name: 'Select all' }).click();
  await page.getByRole('button', { name: 'Pause auto trade' }).click();
  await expect(page.getByText('Holding', { exact: true })).toBeVisible();
  await page.getByRole('button', { name: 'Clear', exact: true }).click();
  await tool(page, 'Fleet commands').click();
}

test('selects individual and multiple ships, controls fleets and issues simulated movement', async ({ page }) => {
  await openBattlefield(page);
  await holdStartingScouts(page);
  const first = await canvasPoint(page, 835, 1886);
  const second = await canvasPoint(page, 835, 1943);
  const selected = page.getByTestId('selected-count');
  await page.mouse.click(first.x, first.y);
  await expect(selected).toHaveText('1');
  await page.keyboard.down('Shift');
  await page.mouse.click(second.x, second.y);
  await page.keyboard.up('Shift');
  await expect(selected).toHaveText('2');
  await page.keyboard.press('Escape');
  const corner = await canvasPoint(page, 901, 2114);
  await page.mouse.move(first.x - 15, first.y - 14);
  await page.mouse.down();
  await page.mouse.move(corner.x + 18, corner.y + 14, { steps: 12 });
  await page.mouse.up();
  await expect(selected).toHaveText('10');

  await tool(page, 'Fleet commands').click();
  await page.getByRole('textbox', { name: 'New fleet name' }).fill('Pathfinders');
  await page.getByRole('button', { name: 'Create', exact: true }).click();
  await expect(page.getByRole('option', { name: 'Pathfinders (10)' })).toBeAttached();
  await page.getByLabel('Named fleets').selectOption({ label: 'Pathfinders (10)' });
  await tool(page, 'Fleet formations').click();
  await page.getByRole('button', { name: 'Offensive wedge', exact: true }).click();
  await expect(page.getByRole('button', { name: 'Offensive wedge', exact: true })).toHaveAttribute('aria-pressed', 'true');

  await surface(page).focus();
  await page.keyboard.press('Control+3');
  await tool(page, 'Fleet commands').click();
  await expect(page.getByRole('button', { name: '3', exact: true })).toBeVisible();
  await tool(page, 'Fleet commands').click();
  await page.keyboard.press('Escape');
  await expect(selected).toHaveText('0');
  await page.keyboard.press('3');
  await expect(selected).toHaveText('10');
  await tool(page, 'Fleet commands').click();
  await page.getByRole('button', { name: 'Select fleet', exact: true }).click();

  const before = await page.getByTestId('ship-position').textContent();
  const target = await canvasPoint(page, 1310, 1860, 0);
  await page.mouse.click(target.x, target.y, { button: 'right' });
  await expect(page.getByText('Underway')).toBeVisible();
  await expect(page.getByTestId('ship-position')).not.toHaveText(before!);
});

test.describe('mobile', () => {
  test.use({ viewport: { width: 390, height: 844 }, hasTouch: true, isMobile: true, deviceScaleFactor: 1 });

  test('keeps touch overlays above the minimap without reserving layout space', async ({ page }) => {
    await page.setViewportSize({ width: 680, height: 360 });
    await openBattlefield(page);
    const original = (await surface(page).boundingBox())!;
    const fleet = tool(page, 'Fleet commands');
    expect((await fleet.boundingBox())?.height).toBeGreaterThanOrEqual(44);
    await fleet.tap();
    const panel = (await page.getByRole('region', { name: 'Fleet commands' }).boundingBox())!;
    const map = (await page.getByRole('button', { name: 'Navigate minimap' }).boundingBox())!;
    const trade = (await page.getByRole('region', { name: 'Trade Row' }).boundingBox())!;
    expect(panel.y + panel.height).toBeLessThan(map.y);
    expect(original.height).toBe(trade.y);
    expect(trade.y + trade.height).toBe(360);
    expect(await surface(page).boundingBox()).toEqual(original);
    await page.getByRole('button', { name: 'Close Fleet commands' }).tap();
    await expect(page.locator('#hud-panel')).toHaveCount(0);
  });

  test('taps ships, multi-selects, sends a touch order and pans without browser zoom', async ({ page }) => {
    await openBattlefield(page);
    await holdStartingScouts(page);
    expect(await page.locator('body').evaluate(body => body.scrollWidth)).toBeLessThanOrEqual(390);
    const first = await canvasPoint(page, 835, 1886);
    await page.touchscreen.tap(first.x, first.y);
    await expect(page.getByTestId('selected-count')).toHaveText('1');
    await tool(page, 'Fleet commands').tap();
    await page.getByRole('button', { name: 'Multi-select' }).tap();
    await surface(page).scrollIntoViewIfNeeded();
    const second = await canvasPoint(page, 835, 1943);
    await page.touchscreen.tap(second.x, second.y);
    await expect(page.getByTestId('selected-count')).toHaveText('2');
    await tool(page, 'Fleet commands').tap();
    await page.getByRole('button', { name: 'Tap move' }).tap();
    await surface(page).scrollIntoViewIfNeeded();
    const target = await canvasPoint(page, 1050, 1900, 0);
    await page.touchscreen.tap(target.x, target.y);
    await expect(page.getByRole('status')).toHaveText('Order received');
    await tool(page, 'Fleet commands').tap();
    await expect(page.getByText('Underway')).toBeVisible();
    await tool(page, 'Fleet commands').tap();

    await surface(page).scrollIntoViewIfNeeded();
    const rect = (await surface(page).boundingBox())!;
    const client = await page.context().newCDPSession(page);
    const center = { x: rect.x + rect.width / 2, y: rect.y + rect.height / 2 };
    await client.send('Input.dispatchTouchEvent', { type: 'touchStart', touchPoints: [
      { x: center.x - 27, y: center.y, id: 0 }, { x: center.x + 27, y: center.y, id: 1 },
    ] });
    await client.send('Input.dispatchTouchEvent', { type: 'touchMove', touchPoints: [
      { x: center.x - 65, y: center.y, id: 0 }, { x: center.x + 65, y: center.y, id: 1 },
    ] });
    await client.send('Input.dispatchTouchEvent', { type: 'touchEnd', touchPoints: [] });
    await expect.poll(() => cameraValue(page, 'distance')).toBeLessThan(1300);
    expect(await page.evaluate(() => visualViewport?.scale)).toBe(1);

    const previousX = await cameraValue(page, 'x');
    await client.send('Input.dispatchTouchEvent', { type: 'touchStart', touchPoints: [center] });
    await client.send('Input.dispatchTouchEvent', { type: 'touchMove', touchPoints: [{ x: center.x - 76, y: center.y }] });
    await client.send('Input.dispatchTouchEvent', { type: 'touchEnd', touchPoints: [] });
    await expect.poll(() => cameraValue(page, 'x')).toBeGreaterThan(previousX + 45);
  });
});

test('retains a responsive and usable tactical battlefield without WebGL', async ({ page }) => {
  await page.setViewportSize({ width: 390, height: 844 });
  await page.addInitScript(() => {
    const original = HTMLCanvasElement.prototype.getContext;
    HTMLCanvasElement.prototype.getContext = function (this: HTMLCanvasElement, id: string, ...options: unknown[]) {
      if (id.startsWith('webgl')) return null;
      return Reflect.apply(original, this, [id, ...options]);
    } as typeof original;
  });
  await page.goto('/?stress=1');
  await expect(battlefield(page)).toHaveAttribute('data-renderer', 'fallback');
  expect(await page.locator('body').evaluate(body => body.scrollWidth)).toBeLessThanOrEqual(390);
  await tool(page, 'Fleet commands').click();
  await page.getByRole('button', { name: 'Select all' }).click();
  await expect(page.getByTestId('selected-count')).toHaveText('10');
  await tool(page, 'Settings').click();
  await expect(page.getByText('Show both sides (local dev)', { exact: true })).toHaveCount(0);
  const probe = page.getByRole('button', { name: 'Run simulation probe' });
  await probe.focus();
  await page.keyboard.press('Enter');
  await expect(page.getByRole('status')).toHaveText(/^Probe processed/);
});
