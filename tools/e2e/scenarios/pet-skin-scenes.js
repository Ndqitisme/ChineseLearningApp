// The modelled skins (panda, swords, books): each is picked in Settings, fits the window to its own margin, paints,
// takes clicks on its parts, moves on a new word and then stands still, so an idle panel costs nothing.
import { readFileSync } from 'node:fs';

const SKINS = [['panda', 'Gấu trúc'], ['swords', 'Tu tiên'], ['books', 'Sách vở']];
const padOf = (id) => JSON.parse(readFileSync(`src/pet/frames/${id}.json`, 'utf8')).pad;
const wait = (ms) => new Promise((done) => setTimeout(done, ms));

export const seed = { 'settings.json': { settings: { settingsVersion: 5, onboarded: true, wordSec: 60, guessFirst: false, topics: ['greetings'], hsk: [] } } };

/** @param {import('../run.ts').T} t */
export default async function (t) {
  const main = await t.open('main', '#/settings');
  const pet = await t.open('pet');
  const pick = async (label) => {
    await main.bringToFront();
    await t.click(main, '.select-trigger');
    await t.click(main, '[role="option"]', label);
    await pet.bringToFront();
  };
  /** A fingerprint of what each of the skin's canvases shows, and how much of it is painted. */
  const look = () => pet.evaluate(() => [...document.querySelectorAll('.frame canvas, canvas.over')].map((c) => {
    if (!c.width) return { sum: 0, painted: 0 };
    const d = c.getContext('2d').getImageData(0, 0, c.width, c.height).data;
    let sum = 0, painted = 0;
    for (let i = 0; i < d.length; i += 4) {
      if (d[i + 3]) painted++;
      sum = (sum * 31 + d[i] + d[i + 1] * 3 + d[i + 2] * 7 + d[i + 3] * 11) % 1000000007;
    }
    return { sum, painted: painted / (c.width * c.height) };
  }));
  const print = async () => (await look()).map((l) => l.sum).join();
  /** True once two looks 400 ms apart are the same. */
  const still = async (ms) => {
    const end = Date.now() + ms;
    let a = await print();
    while (Date.now() < end) {
      await wait(400);
      const b = await print();
      if (a === b) return true;
      a = b;
    }
    return false;
  };

  for (const [id, label] of SKINS) {
    await t.step(`${label}: picked in Settings, the window fits it and it is painted`, async () => {
      await pick(label);
      await pet.waitForFunction((p) => {
        const b = document.querySelector('.bubble-slot'), size = window.__e2e.windowSize;
        return document.querySelector('.frame canvas') && b && size?.width === 264 + 2 * p.side && size.height >= b.offsetHeight + p.top + p.bottom;
      }, { timeout: 8000 }, padOf(id));
      let painted = 0;
      for (let i = 0; i < 40 && painted < 0.02; i++) { await wait(100); painted = (await look())[0]?.painted ?? 0; }
      t.assert(painted > 0.02 && painted < 0.7, `${id}: ${(painted * 100).toFixed(1)}% of the frame painted`);
      const saved = (await t.store(main, 'settings.json')).settings;
      t.assert(saved.petSkin === id, `saved skin ${saved.petSkin}`);
      const over = (await pet.$$('canvas.over')).length;
      t.assert(over === (id === 'panda' ? 1 : 0), `${id}: ${over} canvases over the bubble`);
    });

    await t.step(`${label}: comes to rest; a click on it brings the next word and moves it`, async () => {
      t.assert(await still(15_000), `${id} never stands still`);
      const hits = await pet.$$eval('.frame .hit', (els) => els.length);
      await pet.waitForFunction((n) => window.__e2e.hitRects?.length > n, { timeout: 4000 }, hits);
      const spot = await pet.evaluate(() => {
        for (const el of document.querySelectorAll('.frame .hit')) {
          const r = el.getBoundingClientRect(), x = r.x + r.width / 2, y = r.y + r.height / 2;
          if (document.elementFromPoint(x, y) === el) return { x, y };
        }
        return null;
      });
      t.assert(spot, `${id}: no part takes the pointer`);
      const word = await t.text(pet, '.bubble .hanzi'), rest = await print();
      await pet.mouse.click(spot.x, spot.y);
      await pet.waitForFunction((w) => document.querySelector('.bubble .hanzi')?.innerText.trim() !== w, { timeout: 5000 }, word);
      let moved = false;
      for (let i = 0; i < 20 && !moved; i++) { await wait(100); moved = (await print()) !== rest; }
      t.assert(moved, `${id} did not move on a new word`);
    });
  }

  await t.step('back to Trợ lý: the skin and its canvas over the bubble are gone', async () => {
    await pick('Gấu trúc');
    await pet.waitForFunction(() => document.querySelector('canvas.over'), { timeout: 5000 });
    await pick('Trợ lý');
    await pet.waitForFunction(() => document.querySelector('.sprite-slot') && !document.querySelector('canvas.over') && !document.querySelector('.frame'), { timeout: 8000 });
  });
}
