// Minimal tone-pair listening (#/tones/pairs):
// - Without a voice provider, shows guidance linking to #/settings/voice instead of a blank page.
// - With a mocked system zh-CN voice, builds a 10-question round with >= 6 Tone 2–3 pairs, reveals
//   tone-coloured pinyin underlining the differing syllable plus per-word compare audio after picking,
//   and writes neither FSRS cards nor reviewDays.
export const seed = {
  'settings.json': { settings: { settingsVersion: 5, onboarded: true, petEnabled: false, hskOpen: 3, hskEdition: 2025 } },
};

/** @param {import('../run.ts').T} t */
export default async function (t) {
  const main = await t.open('main', '#/tones/pairs');
  const go = (hash) => main.evaluate((h) => { location.hash = h; }, hash);

  await t.step('without voice: shows guidance linking to #/settings/voice, not a blank page', async () => {
    await t.waitFor(main, '.card.done h2', 'Cần cài giọng đọc để phân biệt cặp thanh');
    const href = await main.$eval('.card.done a.btn.primary', (a) => a.getAttribute('href'));
    t.assert(href === '#/settings/voice', `expected link to #/settings/voice, got "${href}"`);
    await main.click('.card.done a.btn.primary');
    await t.waitFor(main, '#voice', 'Giọng đọc');
  });

  await t.step('install mock system zh-CN voice and enable it in Settings', async () => {
    await main.evaluate(() => {
      window.__spoken = [];
      const fakeVoice = { voiceURI: 'mock-zh-female', name: 'Microsoft Xiaoxiao', lang: 'zh-CN', localService: true };
      window.SpeechSynthesisUtterance = class FakeUtterance {
        constructor(text) {
          this.text = text;
          this.voice = null;
          this.lang = '';
          this.rate = 1;
          this.onstart = null;
          this.onend = null;
          this.onerror = null;
        }
      };
      const fakeSynth = {
        getVoices: () => [fakeVoice],
        addEventListener: () => {},
        removeEventListener: () => {},
        cancel: () => {},
        speak: (u) => {
          window.__spoken.push(u.text);
          queueMicrotask(() => {
            u.onstart?.();
            u.onend?.();
          });
        },
      };
      const synth = window.speechSynthesis;
      if (synth) {
        Object.assign(synth, fakeSynth);
      } else {
        Object.defineProperty(window, 'speechSynthesis', { configurable: true, value: fakeSynth });
      }
    });

    await t.click(main, '.seg[aria-label="Nguồn"] .chip', 'Hệ thống');
    await main.waitForFunction(
      () => JSON.parse(localStorage.getItem('e2e:store:settings.json') ?? '{}').settings?.speech?.provider === 'system',
      { timeout: 5000 },
    );
  });

  let tone23Count = 0;
  let rightCount = 0;

  await t.step('with mock voice: Q1 plays target, reveals underlined differing syllable and compare buttons', async () => {
    await go('#/tones/pairs');
    await t.waitFor(main, '.pair-card');
    await t.waitFor(main, '.round .count', 'Câu 1/10');
    await main.waitForFunction(() => window.__spoken.length >= 1, { timeout: 3000 });
    t.assert(!(await main.$('.pair-status .pair-speak-err')), `speech error on Q1: "${await t.text(main, '.pair-status .pair-speak-err')}"`);
    t.assert((await main.$eval('.pair-grid', (el) => el.getAttribute('data-hover-pinyin'))) === 'off', 'hover pinyin should be off before picking');
    t.assert(!(await main.$('.pair-reveal')), 'pinyin revealed before picking');

    if (await main.$('.round .chip.hued')) tone23Count++;

    // Replay button speaks the target word again.
    const spokenTarget = await main.evaluate(() => window.__spoken.at(-1));
    const beforeReplay = await main.evaluate(() => window.__spoken.length);
    await t.click(main, '.pair-prompt-bar .btn.primary', 'Nghe lại');
    await main.waitForFunction((n) => window.__spoken.length > n, { timeout: 3000 }, beforeReplay);
    t.assert((await main.evaluate(() => window.__spoken.at(-1))) === spokenTarget, 'replay spoke a different word');

    // Pick the wrong option on Q1 to verify both words still reveal tone-coloured diff pinyin and compare buttons.
    const pairWords = await main.$$eval('.pair-card .pair-hz', (els) => els.map((e) => e.textContent.trim()));
    t.assert(pairWords.length === 2 && pairWords.includes(spokenTarget), `spoken "${spokenTarget}" not in pair ${JSON.stringify(pairWords)}`);
    const wrongIdx = pairWords.findIndex((h) => h !== spokenTarget);
    await (await main.$$('.pair-pick'))[wrongIdx].click();

    await main.waitForFunction(() => document.querySelectorAll('.pair-reveal').length === 2, { timeout: 3000 });
    t.assert((await main.$eval('.pair-grid', (el) => el.getAttribute('data-hover-pinyin'))) !== 'off', 'hover pinyin stayed off after picking');
    t.assert((await main.$$('.pair-card.right')).length === 1 && (await main.$$('.pair-card.wrong')).length === 1, 'expected one right and one wrong card');

    const diffs = await main.$$eval('.pair-card', (cards) => cards.map((c) => {
      const diff = c.querySelectorAll('.pair-syl.diff');
      const toneClass = diff[0] ? [...diff[0].classList].find((k) => /^t[1-5]$/.test(k)) : null;
      const chip = c.querySelector('.pair-tone-chip')?.textContent.trim() ?? '';
      const listen = c.querySelector('.pair-listen')?.textContent.trim() ?? '';
      return { count: diff.length, toneClass, chip, listen };
    }));
    t.assert(diffs.every((d) => d.count === 1 && d.toneClass), `each card needs 1 underlined tone-coloured diff syllable: ${JSON.stringify(diffs)}`);
    t.assert(diffs[0].toneClass !== diffs[1].toneClass, `pair cards share the same differing tone: ${JSON.stringify(diffs)}`);
    t.assert(diffs.every((d) => /Thanh (\d|nhẹ)/.test(d.chip)), `missing tone chip: ${JSON.stringify(diffs)}`);

    // Compare-listen buttons speak each of the two words.
    const listenBtns = await main.$$('.pair-listen');
    t.assert(listenBtns.length === 2, `expected 2 compare buttons, got ${listenBtns.length}`);
    for (let i = 0; i < 2; i++) {
      const prev = await main.evaluate(() => window.__spoken.length);
      await listenBtns[i].click();
      await main.waitForFunction((n) => window.__spoken.length > n, { timeout: 3000 }, prev);
      t.assert((await main.evaluate(() => window.__spoken.at(-1))) === pairWords[i], `compare button ${i} did not speak ${pairWords[i]}`);
    }
    t.assert(!(await main.$('.pair-status .pair-speak-err')), `speech error on compare listen: "${await t.text(main, '.pair-status .pair-speak-err')}"`);

    const prevSpoken = await main.evaluate(() => window.__spoken.length);
    await t.click(main, '.next .btn', 'Tiếp');
    await main.waitForFunction((n) => window.__spoken.length > n, { timeout: 3000 }, prevSpoken);
  });

  await t.step('complete remaining 9 questions: >= 6/10 Tone 2–3 pairs and zero FSRS writes', async () => {
    for (let q = 2; q <= 10; q++) {
      await t.waitFor(main, '.round .count', `Câu ${q}/10`);
      if (await main.$('.round .chip.hued')) tone23Count++;

      const target = await main.evaluate(() => window.__spoken.at(-1));
      const opts = await main.$$eval('.pair-card .pair-hz', (els) => els.map((e) => e.textContent.trim()));
      const rightIdx = opts.indexOf(target);
      t.assert(rightIdx >= 0, `Q${q}: spoken "${target}" not in ${JSON.stringify(opts)}`);

      await main.keyboard.press(String(rightIdx + 1));
      rightCount++;
      await main.waitForFunction(() => document.querySelectorAll('.pair-reveal').length === 2, { timeout: 3000 });
      t.assert((await main.$$('.pair-card.right')).length === 1 && !(await main.$('.pair-card.wrong')), `Q${q}: right pick not marked cleanly`);

      const prevSpoken = await main.evaluate(() => window.__spoken.length);
      await main.keyboard.press('Enter');
      if (q < 10) await main.waitForFunction((n) => window.__spoken.length > n, { timeout: 3000 }, prevSpoken);
    }

    await t.waitFor(main, '.card.done h2', `Đúng ${rightCount}/10 câu`);
    t.assert(tone23Count >= 6, `expected >= 6 Tone 2–3 pairs in 10-question round, got ${tone23Count}`);
    const summaryText = await t.text(main, '.card.done');
    t.assert(summaryText.includes(`Cặp thanh 2-3:`) && summaryText.includes(`/${tone23Count} câu`), `missing Tone 2–3 breakdown in "${summaryText}"`);

    await main.evaluate(() => new Promise((r) => setTimeout(r, 400)));
    const p = await t.store(main, 'progress.json');
    t.assert(!Object.keys(p.srs ?? {}).length, `tone pairs wrote FSRS cards: ${JSON.stringify(p.srs)}`);
    t.assert(!Object.keys(p.reviewDays ?? {}).length, `tone pairs wrote reviewDays: ${JSON.stringify(p.reviewDays)}`);
  });
}
