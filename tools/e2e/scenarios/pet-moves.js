// Her moves with the word bubble: "Đu sang bên kia" in the right-click menu takes her along the bubble to its other
// side while the window and the bubble stay put; saving a word gets the bubble a hug; a drag cuts a move short; dropped
// on the other half of the screen she swings to the side nearer its edge; a fullscreen
// app may hide her halfway; with reduced motion she changes sides without the swing.
export const seed = {
  'settings.json': { settings: { settingsVersion: 5, onboarded: true, wordSec: 60, guessFirst: false, topics: ['greetings'], hsk: [] } },
};

/** @param {import('../run.ts').T} t */
export default async function (t) {
  const pet = await t.open('pet');
  await pet.bringToFront();
  const sleep = (ms) => pet.evaluate((m) => new Promise((r) => setTimeout(r, m)), ms);
  const look = () => pet.evaluate(() => {
    const r = (s) => { const b = document.querySelector(s).getBoundingClientRect(); return { x: b.x, y: b.y, w: b.width, h: b.height }; };
    const c = document.querySelector('.rig canvas'), cb = c.getBoundingClientRect();
    return {
      side: document.querySelector('.bubble').classList.contains('right') ? 'right' : 'left',
      bubble: r('.bubble'), sprite: r('.sprite-slot'), canvas: { x: cb.x, y: cb.y, w: cb.width, h: cb.height },
      stage: r('.stage'), tilt: document.querySelector('.bubble-slot').style.transform,
    };
  });
  const near = (a, b, d = 1) => Math.abs(a - b) <= d;
  const playing = (on) => pet.waitForFunction((want) => {
    const c = document.querySelector('.rig canvas').getBoundingClientRect(), s = document.querySelector('.stage').getBoundingClientRect();
    return (Math.abs(c.width - s.width) < 1) === want;
  }, { timeout: 12_000, polling: 50 }, on);
  /** The talk clip after a word runs about five seconds; a move only starts from rest. */
  const swingFromMenu = async () => {
    for (let i = 0; i < 12; i++) {
      await pet.click('.sprite-slot', { button: 'right' });
      await t.waitFor(pet, '.menu button:not([disabled])', 'Đu sang bên kia', 3000);
      await t.click(pet, '.menu button', 'Đu sang bên kia');
      if (await playing(true).then(() => true, () => false)) return;
    }
    t.assert(false, 'the swing never started');
  };

  await t.step('she starts on the right, with room on the other side', async () => {
    await t.waitFor(pet, '.bubble .hanzi', undefined, 10_000);
    await t.waitFor(pet, '.rig[data-ready]');
    const a = await look();
    t.assert(a.side === 'right', `side ${a.side}`);
    t.assert(near(a.sprite.x + a.sprite.w, a.stage.w), 'she stands at the window\'s right edge');
    await sleep(6000);
  });

  await t.step('the menu swings her to the left; bubble and window stay where they are', async () => {
    const a = await look();
    const before = { move: (await t.calls(pet, 'plugin:window|set_position')).length, size: (await t.calls(pet, 'plugin:window|set_size')).length };
    await swingFromMenu();
    let tilted = false;
    for (let i = 0; i < 12; i++) { await sleep(120); tilted ||= !!(await look()).tilt; }
    t.assert(tilted, 'the bubble gave under her');
    await playing(false);
    await sleep(300);
    const b = await look();
    t.assert(b.side === 'left', `side after the swing ${b.side}`);
    t.assert(near(b.sprite.x, 0), `sprite at ${b.sprite.x}`);
    t.assert(near(a.bubble.x, b.bubble.x) && near(a.bubble.y, b.bubble.y), `bubble moved ${JSON.stringify([a.bubble, b.bubble])}`);
    t.assert(!b.tilt, `bubble left tilted: ${b.tilt}`);
    t.assert(near(b.canvas.w, b.sprite.w) && near(b.canvas.h, b.sprite.h), 'the canvas is back to her frame');
    t.assert((await t.calls(pet, 'plugin:window|set_position')).length === before.move, 'the window moved');
    t.assert((await t.calls(pet, 'plugin:window|set_size')).length === before.size, 'the window was resized');
    const saved = await pet.evaluate(() => JSON.parse(localStorage.getItem('petPlacement2')));
    t.assert(saved.anchor.h === 'left', `saved side ${saved.anchor.h}`);
  });

  await t.step('saving the word gets the bubble a hug, and she stays on her side', async () => {
    await sleep(500);
    await pet.click('.bubble .star');
    await playing(true);
    await sleep(1500);
    await playing(false);
    t.assert((await look()).side === 'left', 'she changed sides in a hug');
  });

  await t.step('a drag cuts a move short and leaves her at rest', async () => {
    await pet.click('.bubble .star');
    await pet.click('.bubble .star');
    await playing(true);
    const b = (await look()).bubble;
    await pet.mouse.move(b.x + b.w / 2, b.y + 6);
    await pet.mouse.down();
    await pet.mouse.move(b.x + b.w / 2 + 12, b.y + 12);
    await playing(false);
    t.assert(!(await look()).tilt, 'the bubble is straight again');
    await pet.mouse.up();
  });

  await t.step('dropped on the other half of the screen, she swings to the side nearer its edge', async () => {
    await sleep(2500);
    const from = (await look()).side, b = (await look()).bubble;
    await pet.mouse.move(b.x + b.w / 2, b.y + 6);
    await pet.mouse.down();
    await pet.mouse.move(b.x + b.w / 2 + 12, b.y + 12);
    await pet.evaluate((side) => window.__e2e.moveWindow(side === 'left' ? 1300 : 200, 700), from);
    await pet.mouse.up();
    await pet.mouse.move(b.x + b.w / 2, b.y + 8);
    await sleep(600);
    t.assert((await look()).side === from, 'she changed sides without a swing');
    await playing(true);
    await playing(false);
    t.assert((await look()).side !== from, 'she did not cross');
  });

  await t.step('hidden by a fullscreen app halfway across, she comes back at rest on the side she had reached', async () => {
    await sleep(2500);
    const from = (await look()).side;
    await swingFromMenu();
    await sleep(2500);
    await t.emitTo(pet, 'pet', 'system:busy', true);
    await playing(false);
    await sleep(300);
    await t.emitTo(pet, 'pet', 'system:busy', false);
    await t.waitFor(pet, '.bubble .hanzi', undefined, 10_000);
    const b = await look();
    t.assert(b.side !== from, 'she lost the side she had reached');
    t.assert(near(b.side === 'left' ? b.sprite.x : b.stage.w - b.sprite.x - b.sprite.w, 0), `sprite at ${b.sprite.x}, side ${b.side}`);
  });

  await t.step('reduced motion: she changes sides without swinging', async () => {
    await sleep(2500);
    await pet.emulateMediaFeatures([{ name: 'prefers-reduced-motion', value: 'reduce' }]);
    const from = (await look()).side;
    await pet.click('.sprite-slot', { button: 'right' });
    await t.click(pet, '.menu button', 'Đu sang bên kia');
    await pet.waitForFunction((s) => document.querySelector('.bubble').classList.contains('right') === (s === 'left'), { timeout: 3000 }, from);
    const c = await look();
    t.assert(near(c.canvas.w, c.sprite.w), 'no stage was opened');
  });
}
