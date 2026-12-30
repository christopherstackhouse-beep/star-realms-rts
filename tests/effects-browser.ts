// Run with the Vite dev server on 5173. Frame intervals are measured at actual paints.
import { chromium } from '@playwright/test';
const browser = await chromium.launch({ executablePath: process.env.PLAYWRIGHT_CHROMIUM_EXECUTABLE_PATH ?? '/usr/bin/chromium' });
try {
  const page = await browser.newPage({ viewport: { width: 1280,height: 800 } });
  for (const trial of ['hulls=25','hulls=100','hulls=200','hulls=200&panel','burst=5','burst=20','burst=40','burst=100']) {
    await page.goto('http://127.0.0.1:5173/?performance=1&sandbox=massWreckage&'+trial);
    await page.locator('[data-renderer=webgl]').waitFor();
    if (trial.includes('panel')) await page.getByRole('button',{name:'Recovery',exact:true}).click();
    await page.waitForTimeout(1200);
    const live = trial.startsWith('burst');
    const frames = await page.evaluate(async live => {
      const stage = document.querySelector<HTMLElement>('.frontier')!.dataset;
      const canvas = document.querySelector<HTMLCanvasElement>('.combat-layer')!.getContext('2d')!;
      const clear = canvas.clearRect;
      const samples: { t: number; ms: number; fx: number[]; resources: string }[] = [];
      let last = performance.now();
      try {
        canvas.clearRect = (...args) => {
          const now = performance.now();
          samples.push({ t:Number(stage.frameTick), ms:now-last, fx:stage.fx?.split(',').map(Number) ?? [], resources:stage.resources ?? '' });
          last = now;
          clear.apply(canvas,args);
        };
        if (live) Array.from(document.querySelectorAll('button')).find(b=>b.textContent==='Resume')!.click();
        await new Promise(resolve=>setTimeout(resolve,live ? 6600 : 3800));
        // Slow software renderers can hit the catch-up cap before retrieval.
        for (let i=0;live && Number(stage.frameTick)<112 && i<100;i++) {
          await new Promise(resolve=>setTimeout(resolve,100));
        }
      } finally { canvas.clearRect = clear; }
      return samples.slice(1);
    },live);
    for (const phase of live ? ['burst','peak','retrieval'] : ['static']) {
      const segment = frames.filter(({t}) => phase==='static' || (phase==='burst' ? t>=6 && t<86 :
        phase==='peak' ? (t>=6 && t<=21 || t>=38 && t<=47) : t>=86 && t<=111));
      const gaps = segment.map(f=>f.ms).sort((a,b)=>a-b);
      if (!gaps.length) throw new Error('No frames '+trial+phase);
      const q = (p: number)=>+gaps[Math.ceil(gaps.length*p)-1]!.toFixed(2);
      const peaks = segment.reduce<number[]>((out,f)=>f.fx.map((x,i)=>Math.max(out[i]??0,x)),[]);
      console.log(JSON.stringify({ trial,phase,n:gaps.length,fps:+(1000/q(.5)).toFixed(2),p95:q(.95),p99:q(.99),
        worst:q(1),peaks,resources:segment.at(-1)!.resources }));
    }
  }
  await page.goto('http://127.0.0.1:5173/?performance=1&sandbox=massDestruction');
  const cdp = await page.context().newCDPSession(page);
  for (let pass=0;pass<=6;pass++) {
    if (pass) {
      await page.getByRole('button',{name:'Disable all',exact:true}).click();
      await page.waitForSelector('[data-fx^="32,"]');
      await page.getByRole('button',{name:'Reset scenario',exact:true}).click();
    }
    await page.waitForSelector('[data-fx="0,0,0,0,0,0,0,0"]');
    await page.waitForTimeout(1200);
    await cdp.send('HeapProfiler.collectGarbage');
    const heap = await cdp.send('Runtime.getHeapUsage');
    const counts = await page.evaluate(()=>({
      resources:document.querySelector<HTMLElement>('.frontier')!.dataset.resources,
      canvases:document.querySelectorAll('canvas').length,
    }));
    console.log(JSON.stringify({pass,heap:heap.usedSize,...counts}));
  }
} finally { await browser.close(); }
