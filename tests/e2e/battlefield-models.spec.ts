import { test, expect } from '@playwright/test';
test.setTimeout(180000);
test('batches ten opening ships, exposes F3 statistics and copies a local report', async ({ page, context }) => {
  const files: string[] = [];
  page.on('response', (r) => {
    if (r.url().endsWith('.glb')) files.push(r.url());
  });
  await context.grantPermissions(['clipboard-read', 'clipboard-write']);
  await page.goto('/');
  const panel = page.getByRole('complementary', { name: 'Battlefield performance' });
  await expect(panel).toHaveCount(0);
  await page.keyboard.press('F3');
  await expect(panel).toContainText('GLB 10 · Placeholders 0', { timeout: 60000 });
  expect(files).toHaveLength(2);
  await page.getByRole('button', { name: 'Reset statistics' }).click();
  await page.getByRole('button', { name: 'Copy Performance Report' }).click();
  expect(await page.evaluate(() => navigator.clipboard.readText())).toContain('1% low');
  await page.keyboard.press('F3');
  await expect(panel).toHaveCount(0);
  await page.getByRole('button', { name: 'Settings', exact: true }).click();
  await page.getByLabel('Performance overlay (F3)').check();
  await page.getByLabel('Ship scale', { exact: true }).press('End');
  await page.getByLabel('Full models at strategic zoom').check();
  await expect(panel).toContainText('Scale 3.00× · Full', { timeout: 30000 });
  expect(files).toHaveLength(2);
});
test('loads mixed models while paused and retires disabled ships', async ({ page }) => {
  await page.goto('/?sandbox=destructionScale&performance=1');
  const report = page.locator('.perf-panel pre');
  await expect(report).toContainText('GLB 6 · Placeholders 0', { timeout: 60000 });
  await page.getByRole('button', { name: 'Disable all' }).click();
  await expect(report).toContainText('GLB 0 · Placeholders 0', { timeout: 20000 });
  await expect(report).toContainText('Wrecks 6');
});
test('missing model retains selectable silhouettes and the other GLBs', async ({ page }) => {
  await page.route('**/Scout.glb', (route) => route.fulfill({ status: 404 }));
  await page.goto('/?performance=1');
  await expect(page.locator('.perf-panel pre')).toContainText('GLB 2 · Placeholders 8', { timeout: 60000 });
});
test('approved fleet link loads thirty distinct battlefield models with statistics', async ({ page }) => {
  const files = new Set<string>();
  page.on('response', (response) => {
    if (response.ok() && response.url().endsWith('.glb')) files.add(response.url());
  });
  await page.goto('/?sandbox=approvedFleet&performance=1');
  const report = page.locator('.perf-panel pre');
  await expect(report).toContainText('GLB 30 · Placeholders 0', { timeout: 90000 });
  await expect(report).toContainText('Ships 30 · Visible 30');
  expect(files.size).toBe(30);
});
test('local fleet placement filters the playable roster and clears enemy contacts', async ({ page }) => {
  await page.goto('/?sandbox=starEmpire&performance=1');
  const tools = page.locator('.fleet-tools');
  await tools.locator('summary').click();
  const faction = tools.getByLabel('Faction');
  for (const [name, count] of Object.entries({
    'Star Empire': 6,
    'Machine Cult': 6,
    Blob: 8,
    Neutral: 3,
    'Trade Federation': 7,
  })) {
    await faction.selectOption({ label: name });
    await expect(tools.getByLabel('Ship design').locator('option')).toHaveCount(count);
  }
  await faction.selectOption({ label: 'Blob' });
  await tools.getByLabel('Ship design').selectOption('mothership');
  await tools.getByLabel('Owner').selectOption('b');
  await page.getByLabel('Reveal Battlefield').check();
  await tools.getByText('Spawn on map').click();
  await page.mouse.click(640, 360);
  const report = page.locator('.perf-panel pre');
  await expect(report).toContainText('GLB 13 · Placeholders 0', { timeout: 90000 });
  await tools.getByText('Clear enemy fleet').click();
  await expect(report).toContainText('GLB 12 · Placeholders 0', { timeout: 45000 });
});
