import { expect, test, type Page } from '@playwright/test';

const button = (page: Page,name: string) => page.getByRole('button',{name,exact:true});
const stats = (page: Page) => page.locator('.frontier').getAttribute('data-fx');
const empty = '0,0,0,0,0,0,0,0';

test('capital slow motion, paused stepping, retrieval and reset', async ({ page }) => {
  await page.goto('/?sandbox=capitalDestruction');
  await expect(page.locator('.frontier')).toHaveAttribute('data-renderer','webgl');
  await page.locator('.sandbox-speed select').selectOption('0.25');
  await button(page,'Disable all').click();
  await expect.poll(()=>stats(page)).toMatch(/^1,1,/);
  await button(page,'Resume').click();
  await page.waitForTimeout(700);
  await button(page,'Pause').click();
  await expect.poll(()=>stats(page)).toMatch(/^1,1,/);
  await button(page,'Step 0.25 s').click();
  await button(page,'Camera controls').click();
  await button(page,'Hide HUD').click();
  await expect.poll(()=>stats(page)).toMatch(/^1,1,/);
  await page.keyboard.press('Escape');
  await button(page,'Instant once').click();
  await expect.poll(()=>stats(page)).toMatch(/^0,0,0,\d+,0,1,/);
  await button(page,'Reset scenario').click();
  await expect.poll(()=>stats(page)).toBe(empty);
});

test('mass destruction scales within budgets', async ({page}) => {
  await page.goto('/?sandbox=massDestruction');
  await button(page,'Disable all').click();
  await button(page,'Step 0.25 s').click();
  await expect.poll(()=>stats(page)).toMatch(/^32,10,/);
  const values = (await stats(page))!.split(',').map(Number);
  [32,10,180,280,12,16,6].forEach((max,i)=>expect(values[i]).toBeLessThanOrEqual(max));
  await button(page,'Settings').click();
  await page.getByLabel('Wreckage detail').selectOption('low');
  await expect.poll(()=>stats(page)).toMatch(/^32,2,\d+,\d+,0,0,0,/);
  await page.getByLabel('Reduce wreckage motion').check();
  await expect.poll(()=>stats(page)).toBe('0,0,0,0,0,0,0,48');
});

test.describe('touch tactical effects',()=>{
  test.use({hasTouch:true});
  test('withdrawal cancels enemy destruction without replay',async ({page})=>{
    await page.addInitScript(()=>{
      const original = HTMLCanvasElement.prototype.getContext;
      HTMLCanvasElement.prototype.getContext = function(this: HTMLCanvasElement,id:string,...args:unknown[]) {
        return id.startsWith('webgl') ? null : Reflect.apply(original,this,[id,...args]);
      } as typeof original;
    });
    await page.goto('/?sandbox=effectsVisibility');
    await expect(page.locator('.frontier')).toHaveAttribute('data-renderer','fallback');
    await button(page,'Disable enemy').tap();
    await expect.poll(()=>stats(page)).toMatch(/^1,1,/);
    for (const name of ['Withdraw sensor','Restore sensor']) {
      await button(page,name).tap();
      await expect.poll(()=>stats(page)).toBe(empty);
    }
  });
});
