// Bidirectional FSRS review: new cards (reps=0) and even reps ask Hanzi → Vietnamese, while odd reps
// ask Vietnamese → Hanzi (hiding Hanzi, pinyin and Hán Việt on the front with data-hover-pinyin="off").
// Space flips to reveal sandhi, false-friend trap and measure word when present; keys 1–4 grade in both
// directions; grading "Quên" re-queues at the end of the session without increasing the completed count;
// locked HSK cards are skipped without error.
import { readFileSync } from 'node:fs';

const core = JSON.parse(readFileSync('src/generated/dataset.json', 'utf8'));
const hsk5 = JSON.parse(readFileSync('src/generated/hsk5.json', 'utf8'));
const coreIds = new Set(core.words.map((w) => w.id));

const workWord = core.words.find((w) => w.id === '工作');
const productWord = core.words.find((w) => w.id === '产品');
const planeWord = core.words.find((w) => w.id === '飞机');
const lockedWord = hsk5.words.find((w) => !coreIds.has(w.id));

const day = 86_400_000;
const nowMin = Math.floor(Date.now() / 60_000);
const reviewCard = (reps, daysLate) => ({
  due: new Date(Date.now() - daysLate * day).toISOString(),
  stability: 3, difficulty: 5, elapsed_days: 3, scheduled_days: 3,
  learning_steps: 0, reps, lapses: 0, state: 2,
  last_review: new Date(Date.now() - (daysLate + 3) * day).toISOString(),
});

// Queue order (oldest due first, then fresh exposure):
// 1. 工作 (reps=1, odd → vi-to-hanzi, has false-friend trap + measure word + example)
// 2. 产品 (reps=2, even → hanzi-to-vi, has 3-3 sandhi + measure word + example)
// 3. 飞机 (new reps=0 from exposure → hanzi-to-vi, has Hán Việt distinct from vi + measure word + example)
// Plus a locked HSK 5 card (hskOpen=3) that must be ignored and kept untouched.
export const seed = {
  'settings.json': { settings: { settingsVersion: 5, onboarded: true, petEnabled: false, hskOpen: 3, hskEdition: 2025 } },
  'progress.json': {
    srs: {
      [lockedWord.id]: reviewCard(1, 5),
      [workWord.id]: reviewCard(1, 3),
      [productWord.id]: reviewCard(2, 2),
    },
    exposure: {
      [planeWord.id]: { n: 5, t: nowMin - 15 },
    },
  },
};

/** @param {import('../run.ts').T} t */
export default async function (t) {
  const main = await t.open('main', '#/review');

  const gradeByKey = async (key, id, expectedReps) => {
    await main.keyboard.press(String(key));
    await main.waitForFunction(
      (wid, want) => JSON.parse(localStorage.getItem('e2e:store:progress.json') ?? '{}').srs?.[wid]?.reps === want,
      { timeout: 5000 },
      id,
      expectedReps,
    );
    await main.evaluate(() => new Promise((r) => requestAnimationFrame(r)));
  };

  await t.step('odd-rep card (工作, reps=1) starts Nghĩa → Chữ without leaking answer', async () => {
    await t.waitFor(main, '.flash[data-direction="vi-to-hanzi"] .vi-front', workWord.vi);
    t.assert((await t.text(main, '.status .remaining')) === 'Còn 3 thẻ cần ôn', `remaining "${await t.text(main, '.status .remaining')}"`);
    t.assert(!(await main.$('.status .chip')), 'completed chip shown before any grade');
    t.assert((await t.text(main, '.dir-chip'))?.includes('Nghĩa → Chữ'), `dir chip "${await t.text(main, '.dir-chip')}"`);
    t.assert((await main.$eval('.flash', (el) => el.getAttribute('data-hover-pinyin'))) === 'off', 'hover pinyin should be off before flip');
    t.assert(!(await main.$('.flash .hz')), 'Hanzi leaked on vi-to-hanzi front');
    t.assert(!(await main.$('.back')), 'back shown before flipping');

    const frontText = await t.text(main, '.flash');
    t.assert(!frontText.includes(workWord.hanzi), `front leaked hanzi: "${frontText}"`);
    t.assert(!frontText.includes(workWord.pinyin), `front leaked pinyin: "${frontText}"`);
    t.assert(!frontText.includes('Hán Việt'), `front leaked Hán Việt label: "${frontText}"`);
    t.assert(!frontText.includes(workWord.trap.hv), `front leaked trap Hán Việt: "${frontText}"`);
    t.assert((await t.text(main, '.front-clues'))?.includes('2 chữ'), `missing char count clue: "${await t.text(main, '.front-clues')}"`);
  });

  await t.step('Space flips odd-rep card to show Hanzi, false-friend trap and measure word; key 2 grades it', async () => {
    await main.keyboard.press(' ');
    await t.waitFor(main, '.back .back-hz', workWord.hanzi);
    t.assert((await main.$eval('.flash', (el) => el.getAttribute('data-hover-pinyin'))) === 'on', 'hover pinyin should turn on after flip');
    t.assert((await t.text(main, '.back .py'))?.replace(/\s/g, '') === workWord.pinyin.replace(/\s/g, ''), `back pinyin "${await t.text(main, '.back .py')}"`);
    t.assert((await t.text(main, '.back .vi')) === workWord.vi, `back meaning "${await t.text(main, '.back .vi')}"`);

    const mwText = await t.text(main, '.back .mw-row');
    t.assert(mwText?.includes(`一${workWord.mw}${workWord.hanzi}`), `measure word missing on back: "${mwText}"`);
    const trapText = await t.text(main, '.back .trap-box');
    t.assert(trapText?.includes('Bẫy Hán Việt') && trapText.includes(workWord.trap.vi), `false-friend trap missing: "${trapText}"`);
    t.assert((await t.text(main, '.back .ex'))?.includes(workWord.ex.zh), 'example missing on back');

    await gradeByKey(2, workWord.id, 2);
    await t.waitFor(main, '.status .chip', 'Đã xong 1');
    await t.waitFor(main, '.status .remaining', 'Còn 2 thẻ cần ôn');
  });

  await t.step('even-rep card (产品, reps=2) asks Chữ → Nghĩa, blocks hover pinyin, shows sandhi and re-queues on Quên (1)', async () => {
    await t.waitFor(main, '.flash[data-direction="hanzi-to-vi"] .hz', productWord.hanzi);
    t.assert((await t.text(main, '.dir-chip'))?.includes('Chữ → Nghĩa'), `dir chip "${await t.text(main, '.dir-chip')}"`);
    t.assert((await main.$eval('.flash', (el) => el.getAttribute('data-hover-pinyin'))) === 'off', 'hover pinyin should be off on front');
    t.assert(!(await main.$('.flash .vi-front')), 'vi-front should not appear on hanzi-to-vi card');

    const pt = await main.$eval('.flash .hz', (el) => {
      const node = [...el.childNodes].find((c) => c.nodeType === Node.TEXT_NODE && c.textContent.trim());
      const r = document.createRange();
      r.setStart(node, 0);
      r.setEnd(node, 1);
      const b = r.getBoundingClientRect();
      return { x: b.left + b.width / 2, y: b.top + b.height / 2 };
    });
    await main.mouse.move(pt.x - 30, pt.y);
    await main.mouse.move(pt.x, pt.y, { steps: 3 });
    await main.evaluate(() => new Promise((r) => setTimeout(r, 150)));
    t.assert(!(await main.$('.tip')), 'hover tooltip appeared despite data-hover-pinyin="off"');

    await main.keyboard.press(' ');
    await t.waitFor(main, '.back .vi', productWord.vi);
    const spokenText = await t.text(main, '.back .spoken');
    t.assert(spokenText?.includes('Đọc thực tế:') && spokenText.replace(/\s+/g, '').includes('chánpǐn'), `3-3 sandhi missing: "${spokenText}"`);
    const mwText = await t.text(main, '.back .mw-row');
    t.assert(mwText?.includes(`一${productWord.mw}${productWord.hanzi}`), `measure word missing for ${productWord.hanzi}: "${mwText}"`);

    // Grade "Quên" (1): card moves to end of session and completed count stays at 1.
    await gradeByKey(1, productWord.id, 3);
    await t.waitFor(main, '.flash[data-direction="hanzi-to-vi"] .hz', planeWord.hanzi);
    t.assert((await t.text(main, '.status .remaining')) === 'Còn 2 thẻ cần ôn', `queue shrank on Again: "${await t.text(main, '.status .remaining')}"`);
    t.assert((await t.text(main, '.status .chip')) === 'Đã xong 1', `done count increased on Again: "${await t.text(main, '.status .chip')}"`);
  });

  await t.step('new card (飞机, reps=0) asks Chữ → Nghĩa; grading Nhớ (3) schedules next step as Nghĩa → Chữ', async () => {
    await t.waitFor(main, '.flash[data-direction="hanzi-to-vi"] .hz', planeWord.hanzi);
    await main.keyboard.press(' ');
    await t.waitFor(main, '.back .vi', planeWord.vi);
    t.assert((await t.text(main, '.back .hv'))?.includes(planeWord.hanviet), `Hán Việt missing on back: "${await t.text(main, '.back .hv')}"`);
    t.assert((await t.text(main, '.back .mw-row'))?.includes(`一${planeWord.mw}${planeWord.hanzi}`), `measure word missing on back: "${await t.text(main, '.back .mw-row')}"`);

    await gradeByKey(3, planeWord.id, 1);
    // New card graded Good stays in the learn-ahead queue (reps=1); re-queued 产品 (reps=3) is next.
    await t.waitFor(main, '.flash[data-direction="vi-to-hanzi"] .vi-front', productWord.vi);
    t.assert((await t.text(main, '.status .remaining')) === 'Còn 2 thẻ cần ôn', `remaining "${await t.text(main, '.status .remaining')}"`);
    t.assert((await t.text(main, '.status .chip')) === 'Đã xong 1', `done count "${await t.text(main, '.status .chip')}"`);
  });

  await t.step('re-queued 产品 (now reps=3) flips to Nghĩa → Chữ and finishes on key 4 (Dễ)', async () => {
    await main.keyboard.press(' ');
    await t.waitFor(main, '.back .back-hz', productWord.hanzi);
    await gradeByKey(4, productWord.id, 4);
    await t.waitFor(main, '.status .chip', 'Đã xong 2');
    await t.waitFor(main, '.status .remaining', 'Còn 1 thẻ cần ôn');
  });

  await t.step('new card 飞机 returns at reps=1 in Nghĩa → Chữ, hiding Hanzi/pinyin/Hán Việt, then finishes on key 3', async () => {
    await t.waitFor(main, '.flash[data-direction="vi-to-hanzi"] .vi-front', planeWord.vi);
    t.assert((await main.$eval('.flash', (el) => el.getAttribute('data-hover-pinyin'))) === 'off', 'hover pinyin should be off on reverse front');
    t.assert(!(await main.$('.flash .hz')), 'Hanzi leaked on reverse front');

    const frontText = await t.text(main, '.flash');
    t.assert(!frontText.includes(planeWord.hanzi), `reverse front leaked hanzi: "${frontText}"`);
    t.assert(!frontText.includes(planeWord.pinyin), `reverse front leaked pinyin: "${frontText}"`);
    t.assert(!frontText.includes(planeWord.hanviet), `reverse front leaked Hán Việt "${planeWord.hanviet}": "${frontText}"`);
    t.assert(!frontText.includes('Hán Việt'), `reverse front leaked Hán Việt label: "${frontText}"`);

    await main.keyboard.press(' ');
    await t.waitFor(main, '.back .back-hz', planeWord.hanzi);
    t.assert((await t.text(main, '.back .hv'))?.includes(planeWord.hanviet), 'Hán Việt missing after flipping reverse card');

    await gradeByKey(3, planeWord.id, 2);
    await t.waitFor(main, '.empty-card', 'Không còn thẻ cần ôn');

    const srs = (await t.store(main, 'progress.json')).srs;
    t.assert(srs[lockedWord.id]?.reps === 1, `locked HSK 5 card was modified: ${JSON.stringify(srs[lockedWord.id])}`);
  });
}
