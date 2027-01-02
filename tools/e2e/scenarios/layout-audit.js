// Every page against the layout rules of docs/UI.md, measured by tools/ui/audit.js: edges, heights, gaps, corners,
// contrast and target sizes, at the smallest and the default window, light and dark, whole and split.
import audit from '../../ui/audit.js';

const PAGES = ['#/', '#/topics', '#/topic/family', '#/hsk/1', '#/practice', '#/quiz/meaning/hsk/1', '#/quiz/hanzi/hsk/1', '#/quiz/type/hsk/1', '#/quiz/cloze', '#/write/hsk/1',
  '#/tones/hsk/1', '#/tones/pairs', '#/sprint', '#/build/order', '#/build/qa', '#/review', '#/search/an', `#/word/${encodeURIComponent('学生')}`, '#/notebook', '#/settings', '#/about', '#/support'];
const SIZES = [{ width: 860, height: 600 }, { width: 1120, height: 760 }, { width: 1232, height: 760 }];

export const seed = { 'settings.json': { settings: { settingsVersion: 5, theme: 'sakura', mode: 'light', topics: ['greetings', 'numbers'], hsk: [1], hskOpen: 4 } } };

/** @param {import('../run.ts').T} t */
export default async function (t) {
  const main = await t.open('main');
  const found = [];
  const sweep = async (name) => {
    for (const hash of PAGES) {
      await main.evaluate((h) => new Promise((resolve) => {
        if (location.hash === h) return resolve();
        const done = () => { clearTimeout(timer); resolve(); };
        const timer = setTimeout(done, 300);
        window.addEventListener('hashchange', done, { once: true });
        location.hash = h;
      }), hash);
      await t.waitFor(main, '.content:not([hidden]) .page');
      // Wait for fonts and all finite entrance/stagger/transition animations to finish (capped at 700 ms).
      await main.evaluate(async () => {
        await document.fonts.ready;
        await new Promise((r) => requestAnimationFrame(() => requestAnimationFrame(r)));
        const running = document.getAnimations().filter((a) => {
          const timing = a.effect?.getComputedTiming?.();
          return (a.playState === 'running' || a.pending) && timing?.iterations !== Infinity;
        });
        if (running.length) {
          await Promise.race([
            Promise.allSettled(running.map((a) => a.finished)),
            new Promise((r) => setTimeout(r, 700)),
          ]);
          await new Promise((r) => requestAnimationFrame(r));
        }
      });
      for (const line of await main.evaluate(audit)) found.push(`${name} ${hash}: ${line}`);
    }
  };
  for (const size of SIZES) {
    await t.step(`light ${size.width}×${size.height}`, async () => {
      await main.setViewport(size);
      await sweep(`light ${size.width}`);
    });
  }
  await t.step('two panes', async () => {
    await t.click(main, '.tool.split');
    await main.waitForFunction(() => document.querySelectorAll('.pane').length === 2, { timeout: 3000 });
    await sweep('split');
  });
  await t.step('dark', async () => {
    await main.evaluate(() => { location.hash = '#/settings'; });
    await t.click(main, 'button.chip', 'Tối');
    await sweep('dark');
  });
  t.assert(!found.length, `${found.length} breaks:\n${found.slice(0, 20).join('\n')}`);
}
