// Run against a local production preview using npx tsx tests/shipyard-benchmark.ts.
import { chromium } from '@playwright/test';
const browser = await chromium.launch({
  executablePath: process.env.PLAYWRIGHT_CHROMIUM_EXECUTABLE_PATH ?? '/usr/bin/chromium',
});
try {
  const page = await browser.newPage({ viewport: { width: 1152, height: 720 } });
  page.setDefaultTimeout(120000);
  const files: string[] = [];
  page.on('response', (r) => {
    if (r.url().endsWith('.glb')) files.push(r.url());
  });
  page.on('pageerror', (e) => console.error(e.message));
  const url = process.env.YARD_URL ?? 'http://127.0.0.1:4173/';
  await page.goto(url + '?shipyard=true&stress=neutral&count=1');
  const ready = () => page.waitForSelector('.yard[data-status=Ready]', { timeout: 90000 });
  await ready();
  console.log(
    'initial',
    await page.evaluate(() => Array.from(document.querySelectorAll('details section')).map((s) => s.textContent)),
  );
  const measure = async (count: number, engine: string, id: string) => {
    const instances = page.getByRole('combobox', { name: 'Instances' });
    if ((await instances.inputValue()) !== String(count)) await instances.selectOption(String(count));
    await ready();
    await page.getByRole('combobox', { name: 'Engines' }).selectOption(engine);
    const data = await page.evaluate(
      async ({ count, engine }) => {
        const canvas = document.querySelector('canvas')!;
        const elapsed: number[] = [];
        let last = 0;
        for (let i = -5; i < (count >= 100 ? 12 : 24); i++) {
          const now = await new Promise<number>((resolve) => requestAnimationFrame(resolve));
          if (i >= 0) elapsed.push(now - last);
          last = now;
        }
        if (document.querySelector('main')!.dataset.status !== 'Ready' || canvas.dataset.engines !== engine)
          throw Error('Renderer unavailable');
        return { elapsed, render: canvas.dataset.render };
      },
      { count, engine },
    );
    const { elapsed, render } = data;
    elapsed.sort((a, b) => a - b);
    const q = (p: number) => +elapsed[Math.ceil(elapsed.length * p) - 1]!.toFixed(2);
    const result = { n: elapsed.length, fps: +(1000 / q(0.5)).toFixed(2), p95: q(0.95), p99: q(0.99), render };
    console.log(JSON.stringify({ id, count, engine, ...result }));
  };
  for (const count of [1, 10, 25, 50, 100, 200])
    for (const engine of ['Off', 'Cruise']) await measure(count, engine, 'Mixed');
  for (const name of ['Scout', 'Viper', 'Explorer']) {
    await page.getByRole('button', { name, exact: true }).evaluate((b) => (b as HTMLButtonElement).click());
    await ready();
    await measure(25, 'Off', name);
  }
  console.log('files', files);
} finally {
  await browser.close();
}
