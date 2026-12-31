// Run against the built client on port 4190. Short diagnostic, not a hardware baseline.
import { chromium } from '@playwright/test';
const browser = await chromium.launch({ executablePath: process.env.PLAYWRIGHT_CHROMIUM_EXECUTABLE_PATH ?? '/usr/bin/chromium' });
try {
  for (const id of ['normal', 'approvedFleet', 'mixedBattle', 'largeBattle&fleetSize=100', 'largeBattle']) {
    const page = await browser.newPage({ viewport: { width: 1500, height: 820 } });
    page.setDefaultTimeout(360000);
    const client = await page.context().newCDPSession(page);
    const heap = async () => {
      await client.send('HeapProfiler.collectGarbage');
      return Math.round((await client.send('Runtime.getHeapUsage')).usedSize / 1048576);
    };
    const click = (label: string, n = 1) =>
      page.getByRole('button', { name: label, exact: true }).evaluate((b, n) => {
        for (let i = 0; i < n; i++) (b as HTMLButtonElement).click();
      }, n);
    const sample = async (label: string, active: boolean) => {
      if (!active) await page.keyboard.down('e');
      const ms = await page.evaluate(async () => {
        const t: number[] = [];
        for (let i = 0; i < 8; i++) t.push(await new Promise<number>((resolve) => requestAnimationFrame(resolve)));
        return t.slice(2).map((v, i) => Math.round(v - t[i + 1]!));
      });
      if (!active) await page.keyboard.up('e');
      console.log(label, ms, await heap(), await page.locator('.perf-panel pre').textContent());
    };
    await page.goto('http://127.0.0.1:4190/?performance=1&sandbox=' + (id === 'normal' ? '' : id), {
      waitUntil: 'domcontentloaded',
    });
    await page.waitForFunction(() =>
      /GLB [1-9]\d* · Placeholders 0/.test(document.querySelector('.perf-panel pre')?.textContent ?? ''),
    );
    console.log(
      id,
      await page.evaluate(() => {
        const a = (performance.getEntriesByType('resource') as PerformanceResourceTiming[]).filter((e) =>
          e.name.endsWith('.glb'),
        );
        return [
          a.length,
          Math.round(Math.max(...a.map((e) => e.responseEnd)) - a[0]!.startTime),
          Math.round(performance.now()),
        ];
      }),
      await heap(),
    );
    await sample(id, id === 'normal');
    if (id === 'largeBattle') {
      await click('Advance 1 second', 4);
      await click('Resume');
      await sample('combat', true);
    }
    if (id === 'approvedFleet') {
      await click('Fleet commands');
      await click('Select all');
      await page.locator('.fleet-tools summary').evaluate((v) => (v as HTMLElement).click());
      await click('Disable selected');
      await page.locator('.perf-panel pre').filter({ hasText: 'Wrecks 30' }).waitFor();
      await click('Resume');
      await sample('recovery', true);
    }
    await page.close();
  }
} finally {
  await browser.close();
}
