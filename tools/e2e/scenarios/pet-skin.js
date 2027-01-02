// Skin: the assistant character skin is excluded from the hint-panel skin list (while Tiểu Mai stays in the main app
// sidebar), Viền hoa lá is the default border skin, and turning Skin off leaves a plain bubble.
import { readFileSync } from 'node:fs';

const { pad } = JSON.parse(readFileSync('src/pet/frames/meadow.json', 'utf8'));
const LEAF_MARGIN = pad.top + pad.bottom;

export const seed = { 'settings.json': { settings: { settingsVersion: 5, onboarded: true, wordSec: 60, guessFirst: false, topics: ['greetings'], hsk: [] } } };

/** @param {import('../run.ts').T} t */
export default async function (t) {
  const main = await t.open('main', '#/settings');
  const pet = await t.open('pet');
  const look = () => pet.evaluate(() => ({
    character: !!document.querySelector('.sprite-slot'),
    frame: !!document.querySelector('.frame'),
    tail: getComputedStyle(document.querySelector('.bubble .tail')).display,
    width: window.__e2e.windowSize?.width,
    height: window.__e2e.windowSize?.height,
  }));

  await t.step('default skin is Viền hoa lá without Trợ lý in skin options, while Tiểu Mai stays in main sidebar', async () => {
    await main.bringToFront();
    await t.waitFor(main, 'nav.side .avatar .rig[data-ready]', undefined, 10_000);
    await t.click(main, '.select-trigger', 'Viền hoa lá');
    const options = await t.texts(main, '[role="option"]');
    t.assert(!options.some((o) => o.includes('Trợ lý') || o.includes('Tiểu Mai')), `assistant still listed in skins: ${JSON.stringify(options)}`);
    t.assert(JSON.stringify(options) === JSON.stringify(['Viền hoa lá', 'Gấu trúc', 'Tu tiên', 'Sách vở']), `unexpected skin list: ${JSON.stringify(options)}`);
    await t.click(main, '[role="option"]', 'Viền hoa lá');
    const hasSizeRow = await main.evaluate(() => [...document.querySelectorAll('.set')].some((r) => r.textContent.includes('Cỡ trợ lý')));
    t.assert(!hasSizeRow, 'obsolete Cỡ trợ lý row still rendered');

    await pet.bringToFront();
    await t.waitFor(pet, '.bubble .hanzi', undefined, 10_000);
    const l = await look();
    t.assert(!l.character && l.frame && l.tail === 'none', `start ${JSON.stringify(l)}`);
    await pet.waitForFunction((margin) => {
      const b = document.querySelector('.bubble-slot');
      return b && window.__e2e.windowSize?.height >= b.offsetHeight + margin;
    }, { timeout: 5000 }, LEAF_MARGIN).catch(() => {});
    const fit = await pet.evaluate(() => ({ win: window.__e2e.windowSize?.height, bubble: document.querySelector('.bubble-slot').offsetHeight }));
    t.assert(fit.win >= fit.bubble + LEAF_MARGIN, `leaf window ${fit.win}px tall for a ${fit.bubble}px bubble`);
  });

  await t.step('Viền hoa lá: a pointer passing over the plants brushes them, a click there shows the next word', async () => {
    await pet.bringToFront();
    await pet.waitForFunction(() => (window.__e2e.hitRects ?? []).length > 3, { timeout: 5000 }).catch(() => {});
    const spot = await pet.evaluate(() => {
      const bubble = document.querySelector('.bubble').getBoundingClientRect();
      for (const el of document.querySelectorAll('.frame .hit')) {
        const r = el.getBoundingClientRect();
        const x = r.x + r.width / 2, y = Math.max(r.y + 2, bubble.bottom + 6);
        if (y < r.bottom - 2 && document.elementFromPoint(x, y) === el) return { x, y, rects: window.__e2e.hitRects?.length ?? 0 };
      }
      return null;
    });
    t.assert(spot, 'no plant takes the pointer below the bubble');
    t.assert(spot.rects > 3, `only ${spot.rects} hit rects reported: the plants are not clickable`);
    const pose = () => pet.evaluate(() => [...document.querySelectorAll('.frame g.sprite')].map((g) => g.getAttribute('transform')).join('|'));
    const rest = await pose();
    await pet.mouse.move(spot.x - 50, spot.y);
    await pet.mouse.move(spot.x + 50, spot.y, { steps: 10 });
    const brushed = await pet.waitForFunction((r) => [...document.querySelectorAll('.frame g.sprite')].map((g) => g.getAttribute('transform')).join('|') !== r,
      { timeout: 2000 }, rest).then(() => true, () => false);
    t.assert(brushed, 'passing the pointer over the plants did not move them');
    console.log(`      brushed: ${(await pose()).split('|').filter((s) => !/skewX\(0(\.00)?\)/.test(s)).length} plants leaning`);
    const word = await pet.$eval('.bubble .hanzi', (e) => e.textContent);
    await pet.mouse.click(spot.x, spot.y);
    const next = await pet.waitForFunction((w) => document.querySelector('.bubble .hanzi')?.textContent !== w, { timeout: 5000 }, word).then(() => true, () => false);
    t.assert(next, `a click on the plants kept the word ${word}`);
  });

  await t.step('Skin off from the sidebar: a plain bubble, and the skin list greys out', async () => {
    await main.bringToFront();
    await t.click(main, '.pet-toggle', 'Skin');
    await pet.bringToFront();
    await pet.waitForFunction(() => !document.querySelector('.frame') && !document.querySelector('.sprite-slot'), { timeout: 5000 });
    const l = await look();
    t.assert(!l.character && !l.frame && l.tail === 'none', `off ${JSON.stringify(l)}`);
    t.assert(await main.$eval('.select-trigger', (b) => b.disabled), 'skin list enabled with Skin off');
    t.assert((await t.store(main, 'settings.json')).settings.petSkin === 'leaf', 'Skin off forgot the chosen skin');
  });

  await t.step('Skin on again from the pet menu: the border comes back', async () => {
    await pet.click('.bubble-slot', { button: 'right' });
    await t.waitFor(pet, '.menu button', 'Bật Skin');
    await t.click(pet, '.menu button', 'Bật Skin');
    await pet.waitForFunction(() => document.querySelector('.frame') && !document.querySelector('.sprite-slot'), { timeout: 5000 });
  });
}
