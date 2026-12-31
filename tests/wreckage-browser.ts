// Run with the Vite client dev server on port 5173.
import { chromium } from '@playwright/test';

const browser = await chromium.launch({ executablePath: process.env.PLAYWRIGHT_CHROMIUM_EXECUTABLE_PATH ?? '/usr/bin/chromium' });
try {
  for (const mobile of [false,true]) {
    const page = await browser.newPage({ hasTouch: mobile, isMobile: mobile,
      viewport: mobile ? { width: 932,height: 430 } : { width: 1280,height: 800 } });
    const stage = page.locator('.frontier');
    const click = (name: string) => page.getByRole('button',{ name, exact:true }).click();
    async function sample(name: string) {
      await page.waitForTimeout(1300);
      const metrics = await page.evaluate(async () => {
        const ctx = document.querySelector<HTMLCanvasElement>('.combat-layer')!.getContext('2d')!;
        const clear = ctx.clearRect;
        const times: number[] = [];
        try {
          ctx.clearRect = (...args) => {
            times.push(performance.now());
            clear.apply(ctx,args);
          };
          await new Promise(resolve => setTimeout(resolve,4000));
        } finally { ctx.clearRect = clear; }
        const gaps = times.slice(1).map((t,i) => t-times[i]!).sort((a,b) => a-b);
        if (!gaps.length) throw new Error('No frames');
        const [median,p95,p99,worst] = [.5,.95,.99,1].map(p => +gaps[Math.ceil(gaps.length*p)-1]!.toFixed(2));
        const data = document.querySelector<HTMLElement>('.frontier')!.dataset;
        return { count: gaps.length, fps:+(1000/median!).toFixed(2), median, p95, p99, worst,
          resources:data.resources, tiles:data.tiles, ships:data.shipCount, canvases:document.querySelectorAll('canvas').length };
      });
      console.log(JSON.stringify({ name, mobile, visible:await stage.getAttribute('data-wrecks'), ...metrics }));
    }
    for (const count of [25,100,200]) {
      await page.goto('http://127.0.0.1:5173/?performance=1&sandbox=massWreckage&hulls='+count);
      await page.locator('[data-renderer=webgl]').waitFor();
      if (count===25) console.log(await page.evaluate(() => {
        const gl = document.querySelector<HTMLCanvasElement>('.battlefield-surface')!.getContext('webgl2')!;
        const ext = gl.getExtension('WEBGL_debug_renderer_info');
        return [navigator.userAgent,ext && gl.getParameter(ext.UNMASKED_RENDERER_WEBGL), matchMedia('(pointer: coarse)').matches];
      }));
      await sample('command '+count);
    }
    await click('Recovery');
    await sample('roster');
    await click('Camera controls');
    await click('Strategic');
    await sample('strategic');
    await click('Reset scenario');
    await click('Camera controls');
    await click('Cinematic');
    await click('Hide HUD');
    await sample('cinematic');
    await page.keyboard.press('Escape');
    for (let i=0;i<5;i++) {
      await click('Reset scenario');
      await page.locator('[data-renderer=webgl]').waitFor();
    }
    await sample('reset');
    await page.close();
  }
} finally { await browser.close(); }
