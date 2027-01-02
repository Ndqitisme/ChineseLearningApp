// Speed Match (#/sprint):
// - 3-set 15-pair mode: left column keeps data-hover-pinyin="off"; Escape while a cell is selected
//   only clears selection without leaving the page; wrong match flashes .wrong and releases; correct
//   matches increment combo (x2, x3...); completing all 3 sets shows summary + missed-word list +
//   saving missed words into the notebook (verified in progress.json and #/notebook).
// - Switching to "Nước rút 60 giây" mode starts the 60s countdown board and counts matched pairs.
export const seed = {
  'settings.json': { settings: { settingsVersion: 5, onboarded: true, petEnabled: false, hskOpen: 3, hskEdition: 2025 } },
};

const norm = (s) => s.replace(/\s+/g, ' ').trim();

/** @param {import('../run.ts').T} t */
export default async function (t) {
  // Open pet first (hidden via petEnabled: false) so exposure:patch events from "Lưu vào sổ tay" persist.
  const pet = await t.open('pet');
  await pet.waitForFunction(() => !!window.__e2e.windowSize, { timeout: 5000 });
  const main = await t.open('main', '#/sprint');

  const go = (hash) => main.evaluate((h) => { location.hash = h; }, hash);
  const readBoard = async () => {
    const left = await main.$$eval('.left-cell .cell-han', (els) => els.map((e) => e.textContent.trim()));
    const right = await main.$$eval('.right-cell .cell-vi', (els) => els.map((e) => e.textContent.replace(/\s+/g, ' ').trim()));
    const pairs = left.map((hz, li) => {
      const candidates = t.data.words.filter((w) => w.hanzi === hz);
      const ri = right.findIndex((vi) => candidates.some((w) => norm(w.vi) === vi));
      t.assert(ri >= 0, `no right cell matches "${hz}" among ${JSON.stringify(right)}`);
      return { li, ri, hz };
    });
    return { left, right, pairs };
  };
  const matchPair = async (li, ri, expectedMatched, currentSetText) => {
    await (await main.$$('.left-cell'))[li].click();
    await (await main.$$('.right-cell'))[ri].click();
    await main.waitForFunction(
      (n, setText) =>
        document.querySelectorAll('.left-cell.matched').length === n ||
        !!document.querySelector('.summary') ||
        (setText !== null && document.querySelector('.sprint-bar .count')?.textContent.trim() !== setText),
      { timeout: 3000 },
      expectedMatched,
      currentSetText ?? null,
    );
  };

  let missedHanzi;

  await t.step('3-set board loads, hover pinyin off on Hanzi, Escape deselects without leaving', async () => {
    await t.waitFor(main, '.grid.board .left-cell');
    await t.waitFor(main, '.sprint-bar .count', 'Đợt 1/3');
    t.assert((await main.$$('.left-cell')).length === 5 && (await main.$$('.right-cell')).length === 5, 'expected 5×2 board');
    const allHoverOff = await main.$$eval('.left-cell', (els) => els.every((e) => e.getAttribute('data-hover-pinyin') === 'off'));
    t.assert(allHoverOff, 'left Hanzi cells must set data-hover-pinyin="off"');

    // Select a cell, then press Escape: must clear selection and stay on #/sprint.
    await (await main.$$('.left-cell'))[0].click();
    await t.waitFor(main, '.left-cell.selected');
    await main.keyboard.press('Escape');
    await main.waitForFunction(() => !document.querySelector('.cell.selected'), { timeout: 3000 });
    await main.evaluate(() => new Promise((r) => setTimeout(r, 200)));
    t.assert((await main.evaluate(() => location.hash)) === '#/sprint', `Escape navigated away to ${await main.evaluate(() => location.hash)}`);
    t.assert(!!(await main.$('.grid.board')), 'board disappeared after Escape');
  });

  await t.step('wrong match flashes error state and releases automatically', async () => {
    const { pairs } = await readBoard();
    const first = pairs[0];
    missedHanzi = first.hz;
    const wrongRi = (first.ri + 1) % pairs.length;

    await (await main.$$('.left-cell'))[first.li].click();
    await t.waitFor(main, '.left-cell.selected');
    const wrongSeen = main.waitForFunction(() => document.querySelectorAll('.cell.wrong').length === 2, { timeout: 2000 });
    await (await main.$$('.right-cell'))[wrongRi].click();
    await wrongSeen;
    await main.waitForFunction(() => !document.querySelector('.cell.wrong'), { timeout: 2000 });
    t.assert(!(await main.$('.cell.selected')), 'selection lingered after wrong match release');
    t.assert(!(await main.$('.cell.matched')), 'wrong match marked a cell matched');
  });

  await t.step('correct pairs build combo and complete all 3 sets (15 pairs)', async () => {
    // Set 1: verify combo x2 and x3 appear on consecutive matches.
    const set1 = await readBoard();
    await matchPair(set1.pairs[0].li, set1.pairs[0].ri, 1);
    t.assert(!(await main.$('.combo')), 'combo chip should not appear at x1');
    await matchPair(set1.pairs[1].li, set1.pairs[1].ri, 2);
    await t.waitFor(main, '.combo', 'x2');
    await matchPair(set1.pairs[2].li, set1.pairs[2].ri, 3);
    await t.waitFor(main, '.combo', 'x3');
    await matchPair(set1.pairs[3].li, set1.pairs[3].ri, 4, 'Đợt 1/3');
    await matchPair(set1.pairs[4].li, set1.pairs[4].ri, 5, 'Đợt 1/3');

    // Wait for Set 2 and clear all 5 pairs.
    await t.waitFor(main, '.sprint-bar .count', 'Đợt 2/3');
    await main.waitForFunction(() => !document.querySelector('.cell.matched'), { timeout: 3000 });
    const set2 = await readBoard();
    for (let i = 0; i < set2.pairs.length; i++) await matchPair(set2.pairs[i].li, set2.pairs[i].ri, i + 1, 'Đợt 2/3');

    // Wait for Set 3 and clear all 5 pairs.
    await t.waitFor(main, '.sprint-bar .count', 'Đợt 3/3');
    await main.waitForFunction(() => !document.querySelector('.cell.matched'), { timeout: 3000 });
    const set3 = await readBoard();
    for (let i = 0; i < set3.pairs.length; i++) await matchPair(set3.pairs[i].li, set3.pairs[i].ri, i + 1, 'Đợt 3/3');

    await t.waitFor(main, '.summary h2', 'Hoàn thành 15 cặp');
  });

  await t.step('summary lists missed word, records FSRS and saves missed word into notebook', async () => {
    const metrics = await main.$$eval('.metric-val', (els) => els.map((e) => e.textContent.trim()));
    t.assert(metrics[0] === '15', `matched metric ${metrics[0]}`);
    t.assert(metrics[1] === '94%', `accuracy metric ${metrics[1]} (expected 94% for 15/16)`);
    t.assert(metrics[2] === 'x15', `best combo metric ${metrics[2]}`);

    const missedHref = await main.$eval('.missed-link', (a) => a.getAttribute('href'));
    const missedId = decodeURIComponent(missedHref.replace('#/word/', ''));
    t.assert((await t.text(main, '.missed-han')) === missedHanzi, `missed word "${await t.text(main, '.missed-han')}", expected "${missedHanzi}"`);

    await main.waitForFunction(
      (id) => !!JSON.parse(localStorage.getItem('e2e:store:progress.json') ?? '{}').srs?.[id],
      { timeout: 5000 },
      missedId,
    );
    const best = await main.evaluate(() => JSON.parse(localStorage.getItem('sprintBest') ?? '{}'));
    t.assert(best.setsBestMs > 0 && best.bestCombo === 15, `sprintBest not saved: ${JSON.stringify(best)}`);

    await t.click(main, '.missed-head .btn', 'Lưu vào sổ tay');
    await t.waitFor(main, '.missed-head .btn', 'Đã lưu sổ tay');
    await main.waitForFunction(
      (id) => JSON.parse(localStorage.getItem('e2e:store:progress.json') ?? '{}').exposure?.[id]?.s === 1,
      { timeout: 5000 },
      missedId,
    );

    await go('#/notebook');
    await t.waitFor(main, 'a.row', missedHanzi);
  });

  await t.step('switch to 60s timed mode ("Nước rút 60 giây") and match a pair', async () => {
    await go('#/sprint');
    await t.waitFor(main, '.topbar .best', 'Kỷ lục:');
    await t.click(main, '.topbar .seg .chip', 'Nước rút 60 giây');
    await t.waitFor(main, '.sprint-bar .progress.timed');
    await t.waitFor(main, '.sprint-bar', '60 giây');
    await t.waitFor(main, '.sprint-bar', '0 cặp');

    const board = await readBoard();
    await matchPair(board.pairs[0].li, board.pairs[0].ri, 1);
    await t.waitFor(main, '.sprint-bar', '1 cặp');
  });
}
