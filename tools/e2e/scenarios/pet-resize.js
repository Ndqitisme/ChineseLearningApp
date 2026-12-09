// The word bubble: dragging its corner grip zooms it (saved, the window widens) and the arrow keys on the grip step it;
// in guess mode the meaning shows after the wait set in Settings.
import { readFileSync } from 'node:fs';

const core = JSON.parse(readFileSync('src/generated/dataset.json', 'utf8'));
const words = core.topics.find((x) => x.id === 'greetings').words;
export const seed = {
  'settings.json': { settings: { settingsVersion: 5, onboarded: true, wordSec: 60, guessFirst: true, revealSec: 1.5, topics: ['greetings'], hsk: [] } },
  // Seen often enough that every word starts in guess mode.
  'progress.json': { exposure: Object.fromEntries(words.map((id) => [id, { n: 3, t: 1 }])) },
};

/** @param {import('../run.ts').T} t */
export default async function (t) {
  const main = await t.open('main', '#/settings');
  const pet = await t.open('pet');
  await pet.bringToFront();
  const sleep = (ms) => pet.evaluate((m) => new Promise((r) => setTimeout(r, m)), ms);

  await t.step('guess mode: the meaning shows after the set wait', async () => {
    await t.waitFor(pet, '.bubble .guess', undefined, 10_000);
    const t0 = Date.now();
    await t.waitFor(pet, '.bubble .reveal', undefined, 6000);
    const waited = Date.now() - t0;
    t.assert(waited < 3500, `meaning took ${waited} ms with a 1.5 s wait`);
  });

  const width = () => pet.evaluate(() => document.querySelector('.bubble').getBoundingClientRect().width);
  const winW = () => pet.evaluate(() => window.__e2e.windowSize?.width ?? window.__e2e.windowSize?.w);
  let w0 = 0, win0 = 0;
  await t.step('dragging the corner grip makes the bubble bigger and saves it', async () => {
    w0 = await width();
    win0 = await winW();
    const g = await pet.evaluate(() => { const r = document.querySelector('.bubble .grip').getBoundingClientRect(); return { x: r.x + r.width / 2, y: r.y + r.height / 2 }; });
    await pet.mouse.move(g.x, g.y);
    await pet.mouse.down();
    for (let i = 1; i <= 8; i++) await pet.mouse.move(g.x, g.y + i * 10);
    await pet.mouse.up();
    await pet.waitForFunction(() => (JSON.parse(localStorage.getItem('e2e:store:settings.json') ?? '{}').settings?.bubbleScale ?? 1) > 1.05, { timeout: 5000 });
    await sleep(400);
    const w1 = await width(), win1 = await winW();
    t.assert(w1 > w0 * 1.05, `bubble width ${w0} -> ${w1}`);
    t.assert(win1 > win0, `window width ${win0} -> ${win1}`);
  });

  await t.step('arrow down on the grip steps the zoom back', async () => {
    const before = (await t.store(pet, 'settings.json')).settings.bubbleScale;
    await pet.focus('.bubble .grip');
    await pet.keyboard.press('ArrowDown');
    await pet.waitForFunction((b) => JSON.parse(localStorage.getItem('e2e:store:settings.json')).settings.bubbleScale < b - 0.01, { timeout: 3000 }, before);
  });

  await t.step('the Settings slider shows the saved size', async () => {
    await main.bringToFront();
    await t.waitFor(main, 'label', 'Cỡ khung chữ');
    const scale = (await t.store(main, 'settings.json')).settings.bubbleScale;
    await t.waitFor(main, 'label b', `${Math.round(scale * 100)}%`);
  });
}
