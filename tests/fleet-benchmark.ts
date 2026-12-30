// Run with npx tsx tests/fleet-benchmark.ts against the production preview.
import { chromium } from '@playwright/test';
const browser = await chromium.launch({
  executablePath: process.env.PLAYWRIGHT_CHROMIUM_EXECUTABLE_PATH ?? '/usr/bin/chromium',
});
try {
  const page = await browser.newPage({ viewport: { width: 1280, height: 800 }, reducedMotion: 'reduce' });
  const client = await page.context().newCDPSession(page);
  page.setDefaultTimeout(300000);
  const files: string[] = [];
  page.on('response', (r) => {
    if (r.url().endsWith('.glb')) files.push(r.url());
  });
  page.on('pageerror', (e) => console.error(e));
  const url = process.env.YARD_URL ?? 'http://127.0.0.1:4173/';
  const click = async (name: string) =>
    page.getByRole('button', { name, exact: true }).evaluate((b) => (b as HTMLButtonElement).click());
  const choose = async (name: string, value: string) =>
    page.getByRole('combobox', { name, exact: true }).evaluate((b, v) => {
      (b as HTMLSelectElement).value = v;
      b.dispatchEvent(new Event('change', { bubbles: true }));
    }, value);
  const shot = async (id: string) => {
    if (process.argv.includes('--capture'))
      await page.screenshot({ path: 'docs/playtest/fleet-' + id + '.jpg', quality: 91 });
  };
  async function sample(id: string, n = 8) {
    await page.waitForSelector('.yard[data-status=Ready]');
    const data = await page.evaluate(async (n) => {
      const canvas = document.querySelector('canvas')!;
      let last = 0;
      const times: number[] = [];
      for (let i = -3; i < n; i++) {
        const now = await new Promise<number>((r) => requestAnimationFrame(r));
        if (i >= 0) times.push(now - last);
        last = now;
      }
      const gl = canvas.getContext('webgl2')!;
      if (gl.isContextLost()) throw Error('Context lost');
      return {
        times,
        render: canvas.dataset.render,
        materials: canvas.dataset.materials,
        load: canvas.dataset.loadMs,
        engine: canvas.dataset.engines,
      };
    }, n);
    const { times, ...metrics } = data;
    times.sort((a, b) => a - b);
    const q = (p: number) => +times[Math.ceil(times.length * p) - 1]!.toFixed(1);
    await client.send('HeapProfiler.collectGarbage');
    console.log(
      JSON.stringify({
        id,
        n,
        fps: +(1000 / q(0.5)).toFixed(2),
        p50: q(0.5),
        p95: q(0.95),
        p99: q(0.99),
        ...metrics,
        heap: +((await client.send('Runtime.getHeapUsage')).usedSize / 1048576).toFixed(1),
        files: files.length,
      }),
    );
  }
  await page.goto(url + '?shipyard=true&ship=federation_shuttle');
  await page.waitForSelector('.yard[data-status=Ready]');
  console.log(
    await page.evaluate(() => {
      const gl = document.querySelector('canvas')!.getContext('webgl2')!;
      return gl.getParameter(gl.getExtension('WEBGL_debug_renderer_info')!.UNMASKED_RENDERER_WEBGL);
    }),
  );
  for (const name of [
    'Federation Shuttle',
    'Cutter',
    'Embassy Yacht',
    'Freighter',
    'Trade Escort',
    'Flagship',
    'Command Ship',
  ]) {
    if (name !== 'Federation Shuttle') await click(name);
    await sample(name);
    await shot(name.toLowerCase().replaceAll(' ', '-'));
  }
  await page
    .locator('summary')
    .filter({ hasText: 'Components' })
    .evaluate((b) => (b as HTMLElement).click());
  await click('CommandShip_Ring');
  await page.getByLabel('Origin, forward & sockets').evaluate((b) => (b as HTMLInputElement).click());
  await shot('components');
  await page.getByLabel('Origin, forward & sockets').evaluate((b) => (b as HTMLInputElement).click());
  await click('Compare');
  await sample('Federation');
  await shot('federation');
  await choose('Faction', 'All Ships');
  await click('Compare All Ships');
  await sample('All');
  await shot('relative');
  await choose('Scale', 'Normalized');
  await sample('Normalized');
  await shot('normalized');
  await choose('View', 'Top');
  await sample('Top');
  await shot('top');
  await choose('Scale', 'Relative');
  await choose('View', 'Three-quarter');
  for (let i = 0; i < 3; i++) {
    await click('Compare All Ships');
    await sample('Reset ' + i, 3);
  }
  await click('Stress');
  for (const count of [25, 50, 100, 200]) {
    if (count !== 25) await choose('Instances', String(count));
    await sample('Mixed ' + count, 6);
    if (count === 25) {
      await click('Command Ship');
      await sample('Command 25', 6);
      await click('Mixed All Ships');
    }
  }
  console.log(files);
} finally {
  await browser.close();
}
