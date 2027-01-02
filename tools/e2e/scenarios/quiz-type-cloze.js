// Type-Pinyin (#/quiz/type) and Context-Cloze (#/quiz/cloze) quiz modes:
// - Type mode: empty Enter does not grade or write FSRS; Vietnamese diacritics trigger IME warning;
//   right base with wrong tone grades Hard and reports tone error; marked (mǐfàn), numeric (mi3fan4)
//   and v-for-ü (nv3) grade Good; question area keeps data-hover-pinyin="off" until answered.
// - Cloze mode: blanks mask every occurrence of the target word (including repeated words), picking
//   the right option fills every blank and reveals the full example sentence pinyin.
import { readFileSync } from 'node:fs';

const core = JSON.parse(readFileSync('src/generated/dataset.json', 'utf8'));
const mifan = core.words.find((w) => w.id === '米饭');
const nv = core.words.find((w) => w.id === '女');
// Six open topic words whose example sentence contains the target word at least twice (>= MIN_DECK_CLOZE = 5).
const repeatedClozeWords = core.words
  .filter((w) => w.topics.length > 0 && w.ex && w.ex.zh.split(w.hanzi).length - 1 >= 2)
  .slice(0, 6);

const nowMin = Math.floor(Date.now() / 60_000);
export const seed = {
  'settings.json': { settings: { settingsVersion: 5, onboarded: true, petEnabled: false, hskOpen: 3, hskEdition: 2025 } },
  'progress.json': {
    exposure: Object.fromEntries(repeatedClozeWords.map((w, i) => [w.id, { n: 1, t: nowMin - i, s: 1 }])),
  },
};

/** @param {import('../run.ts').T} t */
export default async function (t) {
  const main = await t.open('main', `#/quiz/type/word/${encodeURIComponent(mifan.id)}`);
  const go = (hash) => main.evaluate((h) => { location.hash = h; }, hash);
  const waitReps = (id, want) => main.waitForFunction(
    (wid, reps) => JSON.parse(localStorage.getItem('e2e:store:progress.json') ?? '{}').srs?.[wid]?.reps === reps,
    { timeout: 5000 },
    id,
    want,
  );
  const dueMinutes = (card) => (Date.parse(card.due) - Date.parse(card.last_review)) / 60_000;
  const clearInput = async () => {
    await main.click('.py-input');
    await main.keyboard.down('Control');
    await main.keyboard.press('a');
    await main.keyboard.up('Control');
    await main.keyboard.press('Backspace');
    await main.waitForFunction(() => document.querySelector('.py-input')?.value === '', { timeout: 3000 });
  };

  await t.step('type mode: data-hover-pinyin="off", empty Enter does nothing and Vietnamese IME warns', async () => {
    await t.waitFor(main, '.type-prompt .prompt', mifan.hanzi);
    t.assert((await t.text(main, '.type-vi')) === mifan.vi, `meaning "${await t.text(main, '.type-vi')}"`);
    t.assert((await main.$eval('.type-prompt', (el) => el.getAttribute('data-hover-pinyin'))) === 'off', 'hover pinyin must be off before grading');

    const pt = await main.$eval('.type-prompt .prompt', (el) => {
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
    t.assert(!(await main.$('.tip')), 'hover pinyin tooltip appeared on type-mode prompt');

    // Empty Enter must neither grade nor persist FSRS.
    t.assert(await main.$eval('.check-btn', (b) => b.disabled), 'check button should be disabled when input is empty');
    await main.click('.py-input');
    await main.keyboard.press('Enter');
    await main.evaluate(() => new Promise((r) => setTimeout(r, 250)));
    t.assert(!(await main.$('.type-verdict')), 'empty Enter produced a verdict');
    const p = await t.store(main, 'progress.json');
    t.assert(!Object.keys(p.srs ?? {}).length, `empty Enter wrote FSRS: ${JSON.stringify(p.srs)}`);
    t.assert(!Object.keys(p.reviewDays ?? {}).length, `empty Enter wrote reviewDays: ${JSON.stringify(p.reviewDays)}`);

    // Vietnamese diacritics trigger the IME warning, which clears once removed.
    await main.type('.py-input', 'mỉfãn');
    await t.waitFor(main, '.ime-warn', 'Bộ gõ tiếng Việt');
    await clearInput();
    await main.waitForFunction(() => !document.querySelector('.ime-warn'), { timeout: 3000 });
  });

  await t.step('type mode: right base with wrong tone grades Hard and reports tone error', async () => {
    await main.type('.py-input', 'mifan');
    await main.keyboard.press('Enter');
    await t.waitFor(main, '.type-verdict.tone', 'Đúng âm, sai thanh');
    t.assert((await main.$$('.syl-chip.tone')).length === 2, `expected 2 tone-error chips, got ${(await main.$$('.syl-chip.tone')).length}`);
    t.assert((await main.$eval('.type-prompt', (el) => el.getAttribute('data-hover-pinyin'))) === 'on', 'hover pinyin should re-enable after grading');

    await waitReps(mifan.id, 1);
    const card = (await t.store(main, 'progress.json')).srs[mifan.id];
    const mins = dueMinutes(card);
    // FSRS new card: Again ~1 min, Hard ~5–6 min (learning_steps=0), Good ~10 min (learning_steps=1).
    t.assert(card.learning_steps === 0 && mins >= 3 && mins <= 8, `expected Hard schedule (~5-6m, step 0), got ${mins.toFixed(1)}m step ${card.learning_steps}`);

    await main.keyboard.press('Enter');
    await t.waitFor(main, '.done h2', 'Đúng 0/1 câu');
    t.assert((await t.text(main, '.missed-list'))?.includes(mifan.hanzi), 'missed word missing from summary');
  });

  await t.step('type mode: mǐfàn and mi3fan4 both grade Good', async () => {
    await t.click(main, '.done .btn.primary', 'Làm lượt mới');
    await main.waitForFunction(() => {
      const i = document.querySelector('.py-input');
      return i && !i.disabled;
    }, { timeout: 5000 });
    await main.click('.py-input');
    await main.type('.py-input', 'mǐfàn');
    await main.keyboard.press('Enter');
    await t.waitFor(main, '.type-verdict.ok', 'Chính xác');
    t.assert((await main.$$('.syl-chip.ok')).length === 2, 'expected 2 ok syllable chips for mǐfàn');

    await waitReps(mifan.id, 2);
    const afterMarked = (await t.store(main, 'progress.json')).srs[mifan.id];
    t.assert(afterMarked.learning_steps === 1, `expected Good (learning_steps=1), got ${JSON.stringify(afterMarked)}`);

    await main.keyboard.press('Enter');
    await t.waitFor(main, '.done h2', 'Đúng 1/1 câu');

    await t.click(main, '.done .btn.primary', 'Làm lượt mới');
    await main.waitForFunction(() => {
      const i = document.querySelector('.py-input');
      return i && !i.disabled;
    }, { timeout: 5000 });
    await main.click('.py-input');
    await main.type('.py-input', 'mi3fan4');
    await main.keyboard.press('Enter');
    await t.waitFor(main, '.type-verdict.ok', 'Chính xác');
    t.assert((await main.$$('.syl-chip.ok')).length === 2, 'expected 2 ok syllable chips for mi3fan4');

    await waitReps(mifan.id, 3);
    const afterNumeric = (await t.store(main, 'progress.json')).srs[mifan.id];
    t.assert(afterNumeric.state === 2 && Date.parse(afterNumeric.due) > Date.now() + 3_600_000, `expected Good graduation to Review, got ${JSON.stringify(afterNumeric)}`);
  });

  await t.step('type mode: nv3 maps v → ü and grades Good for 女', async () => {
    await go(`#/quiz/type/word/${encodeURIComponent(nv.id)}`);
    await t.waitFor(main, '.type-prompt .prompt', nv.hanzi);
    await main.click('.py-input');
    await main.type('.py-input', 'nv3');
    await main.keyboard.press('Enter');
    await t.waitFor(main, '.type-verdict.ok', 'Chính xác');
    t.assert((await t.text(main, '.syl-chip.ok'))?.includes('nǚ'), `expected nǚ chip, got "${await t.text(main, '.syl-chip.ok')}"`);

    await waitReps(nv.id, 1);
    const card = (await t.store(main, 'progress.json')).srs[nv.id];
    const mins = dueMinutes(card);
    t.assert(card.learning_steps === 1 && mins >= 8 && mins <= 12, `expected Good schedule (~10m, step 1), got ${mins.toFixed(1)}m step ${card.learning_steps}`);
  });

  await t.step('cloze mode (#/quiz/cloze): default route renders masked sentence and 4 options', async () => {
    await go('#/quiz/cloze');
    await t.waitFor(main, '.cloze-sentence .cloze-blank');
    t.assert((await main.$$('.option')).length === 4, 'cloze should offer 4 options');
    t.assert((await main.$eval('.cloze-sentence', (el) => el.getAttribute('data-hover-pinyin'))) === 'off', 'cloze sentence hover pinyin should be off before answer');
  });

  await t.step('cloze mode: repeated target word is fully masked, then filled with sentence pinyin revealed', async () => {
    await go('#/quiz/cloze/starred');
    await t.waitFor(main, '.lead', 'Sổ tay');
    await t.waitFor(main, '.cloze-sentence .cloze-blank');

    const viText = await t.text(main, '.cloze-vi');
    const target = repeatedClozeWords.find((w) => w.ex.vi === viText);
    t.assert(target, `cloze question "${viText}" not found in seeded repeated-word deck`);

    const expectedBlanks = target.ex.zh.split(target.hanzi).length - 1;
    t.assert(expectedBlanks >= 2, `seeded word ${target.hanzi} must repeat in example: ${target.ex.zh}`);
    const blankCount = (await main.$$('.cloze-blank')).length;
    t.assert(blankCount === expectedBlanks, `expected ${expectedBlanks} blanks for repeated "${target.hanzi}", got ${blankCount}`);

    const beforeSentence = await t.text(main, '.cloze-sentence');
    t.assert(!beforeSentence.includes(target.hanzi), `target "${target.hanzi}" leaked in masked sentence "${beforeSentence}"`);
    t.assert((await main.$eval('.cloze-sentence', (el) => el.getAttribute('data-hover-pinyin'))) === 'off', 'hover pinyin must stay off before choosing');
    t.assert(!(await main.$eval('.cloze-answer', (el) => el.textContent.trim())), 'cloze answer visible before choosing');

    const options = await main.$$eval('.option .opt-han', (els) => els.map((e) => e.textContent.trim()));
    const rightIdx = options.indexOf(target.hanzi);
    t.assert(options.length === 4 && new Set(options).size === 4 && rightIdx >= 0, `invalid cloze options ${JSON.stringify(options)} for ${target.hanzi}`);

    await (await main.$$('.option'))[rightIdx].click();
    await t.waitFor(main, '.option.right');
    await t.waitFor(main, '.cloze-blank.filled');

    const filledTexts = await main.$$eval('.cloze-blank.filled .cloze-fill', (els) => els.map((e) => e.textContent.trim()));
    t.assert(
      filledTexts.length === expectedBlanks && filledTexts.every((s) => s === target.hanzi),
      `blanks not filled with "${target.hanzi}": ${JSON.stringify(filledTexts)}`,
    );
    t.assert((await main.$eval('.cloze-sentence', (el) => el.getAttribute('data-hover-pinyin'))) === 'on', 'hover pinyin should turn on after answering');

    const answerPy = await t.text(main, '.cloze-answer .pinyin');
    t.assert(
      answerPy?.replace(/\s+/g, '') === target.ex.py.replace(/\s+/g, ''),
      `sentence pinyin "${answerPy}" does not match "${target.ex.py}"`,
    );
    t.assert((await main.$$('.cloze-answer .pinyin span')).length > 0, 'sentence pinyin has no tone-coloured spans');
    t.assert((await t.text(main, '.cloze-answer'))?.includes(`${target.hanzi}: ${target.vi}`), `cloze gloss missing in "${await t.text(main, '.cloze-answer')}"`);

    await waitReps(target.id, 1);
    await main.keyboard.press('Enter');
    await t.waitFor(main, '.count', `Câu 2/${repeatedClozeWords.length}`);
    t.assert(!(await main.$('.cloze-blank.filled')), 'previous filled blank lingered on next question');
  });
}
