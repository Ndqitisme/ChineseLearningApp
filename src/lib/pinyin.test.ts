import { describe, expect, it } from 'vitest';
import {
  acceptedTones,
  detectVietnameseIme,
  joinWord,
  matchPinyin,
  measurePhrase,
  searchKey,
  splitWritten,
  spokenTones,
  toSyllables,
} from './pinyin.ts';

const word = (hanzi: string, ...py: string[]) => ({
  hanzi,
  pinyin: joinWord(py),
  syllables: toSyllables(py),
});

describe('searchKey', () => {
  it('finds ü syllables whether the learner types ü, v or u', () => {
    const w = searchKey('yílǜ');
    for (const typed of ['yilu', 'yilv', 'yílǜ', 'yi lü']) expect(searchKey(typed)).toBe(w);
  });
});

describe('splitWritten', () => {
  it('splits written words into syllables, so each one takes its own tone colour', () => {
    expect(splitWritten('Guǎngdōng de diǎnxin hěn yǒumíng.')).toEqual([
      'Guǎng', 'dōng', 'de', 'diǎn', 'xin', 'hěn', 'yǒu', 'míng',
    ]);
  });
  it('n/ng before a vowel starts the next syllable; a/o/e syllables need the apostrophe', () => {
    expect(splitWritten('dàngāo')).toEqual(['dàn', 'gāo']);
    expect(splitWritten("Xī'ān nǚ'ér")).toEqual(['Xī', 'ān', 'nǚ', 'ér']);
    expect(splitWritten('piányi xiànzài')).toEqual(['pián', 'yi', 'xiàn', 'zài']);
  });
  it('keeps erhua on its syllable and leaves an unparsable word whole', () => {
    expect(splitWritten('yìdiǎnr')).toEqual(['yì', 'diǎnr']);
    expect(splitWritten('Qǐng jìn, qǐng zuò.')).toEqual(['Qǐng', 'jìn', 'qǐng', 'zuò']);
    expect(splitWritten('OK, hǎo')).toEqual(['OK', 'hǎo']);
  });
  it('splits very long strings iteratively without stack overflow', () => {
    const longValid = 'ma'.repeat(8000);
    const split = splitWritten(longValid);
    expect(split).toHaveLength(8000);
    expect(split[0]).toBe('ma');
    expect(split[7999]).toBe('ma');

    const longBad1 = 'na'.repeat(5000) + 'z';
    expect(splitWritten(longBad1)).toEqual([longBad1]);

    const longBad2 = 'shishi'.repeat(3000) + 'q';
    expect(splitWritten(longBad2)).toEqual([longBad2]);
  });
});

describe('detectVietnameseIme', () => {
  it('flags Vietnamese-specific letters and tone marks from Unikey VNI/Telex', () => {
    expect(detectVietnameseIme('mỉfãn')).toBe(true);
    expect(detectVietnameseIme('công')).toBe(true);
    expect(detectVietnameseIme('được')).toBe(true);
    expect(detectVietnameseIme('MỈFÃN')).toBe(true);
    expect(detectVietnameseIme('mi3fãn')).toBe(true);
    expect(detectVietnameseIme('a\u0309')).toBe(true); // NFD decomposed hook above
  });

  it('does not trigger on valid Pinyin with tone marks, digits, or ü', () => {
    expect(detectVietnameseIme('mǐfàn')).toBe(false);
    expect(detectVietnameseIme('mi3fan4')).toBe(false);
    expect(detectVietnameseIme("nǚ'ér")).toBe(false);
    expect(detectVietnameseIme('Běijīng')).toBe(false);
    expect(detectVietnameseIme('lǜ')).toBe(false);
    expect(detectVietnameseIme('')).toBe(false);
  });
});

describe('matchPinyin', () => {
  it('1. grades numeric, tone-marked, spaced, toneless and wrong-tone input for 米饭', () => {
    const mifan = word('米饭', 'mǐ', 'fàn');

    const toneless = matchPinyin('mifan', mifan);
    expect(toneless.verdict).toBe('tone-only');
    expect(toneless.syllables.map((s) => s.status)).toEqual(['tone', 'tone']);
    expect(toneless.syllables.map((s) => s.typedTone)).toEqual([null, null]);

    for (const ok of ['mi3fan4', 'mǐfàn', 'mi3 fan4', 'MI3 FAN4', 'mǐfan4']) {
      const res = matchPinyin(ok, mifan);
      expect(res.verdict).toBe('exact');
      expect(res.usedSandhi).toBe(false);
      expect(res.syllables.map((s) => s.status)).toEqual(['ok', 'ok']);
    }

    const wrongFirstTone = matchPinyin('mi2fan4', mifan);
    expect(wrongFirstTone.verdict).toBe('tone-only');
    expect(wrongFirstTone.syllables[0]).toMatchObject({
      typed: 'mí',
      typedTone: 2,
      baseOk: true,
      toneOk: false,
      status: 'tone',
    });
    expect(wrongFirstTone.syllables[1]).toMatchObject({
      typed: 'fàn',
      typedTone: 4,
      baseOk: true,
      toneOk: true,
      status: 'ok',
    });

    const partialToneless = matchPinyin('mifan4', mifan);
    expect(partialToneless.verdict).toBe('tone-only');
    expect(partialToneless.syllables.map((s) => s.status)).toEqual(['tone', 'ok']);
  });

  it('2. handles ü / v / u: while keeping nü/lü distinct from nu/lu and accepting j/q/x/y+v', () => {
    const nv = word('女', 'nǚ');
    for (const ok of ['nü3', 'nv3', 'nu:3', 'nǚ']) {
      expect(matchPinyin(ok, nv).verdict).toBe('exact');
    }
    const nu = matchPinyin('nu3', nv);
    expect(nu.verdict).toBe('wrong');
    expect(nu.syllables[0]).toMatchObject({ baseOk: false, status: 'wrong' });

    const lv = word('绿', 'lǜ');
    for (const ok of ['lü4', 'lv4', 'lu:4', 'lǜ']) {
      expect(matchPinyin(ok, lv).verdict).toBe('exact');
    }
    expect(matchPinyin('lu4', lv).verdict).toBe('wrong');

    const qu = word('去', 'qù');
    for (const ok of ['qu4', 'qv4', 'qu:4', 'qù']) {
      expect(matchPinyin(ok, qu).verdict).toBe('exact');
    }

    // Multi-syllable j/q/x/y + v concatenation
    const youqu = word('有趣', 'yǒu', 'qù');
    expect(matchPinyin('you3qv4', youqu).verdict).toBe('exact');
    expect(matchPinyin('youqv', youqu).verdict).toBe('tone-only');

    // Non-erhua "er" syllable paired with ü/v
    const nver = word('女儿', 'nǚ', 'ér');
    for (const ok of ["nǚ'ér", 'nv3er2', "nu:3'er2", 'nü3 er2']) {
      expect(matchPinyin(ok, nver).verdict).toBe('exact');
    }
    expect(matchPinyin('nver', nver).verdict).toBe('tone-only');
  });

  it('3. accepts neutral tone typed as omitted, 5, or 0', () => {
    const xiexie = word('谢谢', 'xiè', 'xie');
    for (const ok of ['xie4xie', 'xie4xie5', 'xie4xie0', 'xièxie', 'xie4 xie']) {
      const res = matchPinyin(ok, xiexie);
      expect(res.verdict).toBe('exact');
      expect(res.syllables.map((s) => s.status)).toEqual(['ok', 'ok']);
    }
    const droppedAll = matchPinyin('xiexie', xiexie);
    expect(droppedAll.verdict).toBe('tone-only');
    expect(droppedAll.syllables.map((s) => s.status)).toEqual(['tone', 'ok']);
  });

  it('4. segments apostrophe and concatenated words using target syllable guidance', () => {
    const xian = word('西安', 'Xī', 'ān');
    for (const ok of ["Xī'ān", "xī'ān", "xi1'an1", 'xi1an1', 'xi1 an1', 'xīān']) {
      const res = matchPinyin(ok, xian);
      expect(res.verdict).toBe('exact');
      expect(res.syllables.map((s) => s.status)).toEqual(['ok', 'ok']);
    }
    for (const toneless of ['xian', "xi'an"]) {
      const res = matchPinyin(toneless, xian);
      expect(res.verdict).toBe('tone-only');
      expect(res.syllables.map((s) => s.typed)).toEqual(['xi', 'an']);
      expect(res.syllables.map((s) => s.status)).toEqual(['tone', 'tone']);
    }
  });

  it('5. accepts valid tone sandhi and sets usedSandhi when it differs from written tone', () => {
    const nihao = word('你好', 'nǐ', 'hǎo');
    const sandhi = matchPinyin('ni2hao3', nihao);
    expect(sandhi.verdict).toBe('exact');
    expect(sandhi.usedSandhi).toBe(true);

    const written = matchPinyin('ni3hao3', nihao);
    expect(written.verdict).toBe('exact');
    expect(written.usedSandhi).toBe(false);

    const bushi = word('不是', 'bú', 'shì');
    const citation = matchPinyin('bu4shi4', bushi);
    expect(citation.verdict).toBe('exact');
    expect(citation.usedSandhi).toBe(true);

    const spoken = matchPinyin('bu2shi4', bushi);
    expect(spoken.verdict).toBe('exact');
    expect(spoken.usedSandhi).toBe(false);

    // Ordinal 一月 does NOT allow sandhi
    const yiyue = word('一月', 'yī', 'yuè');
    expect(matchPinyin('yi1yue4', yiyue).verdict).toBe('exact');
    expect(matchPinyin('yi2yue4', yiyue).verdict).toBe('tone-only');
  });

  it('6. handles erhua in both split ([nǎ, r]) and merged ([nǎr]) word shapes', () => {
    const narSplit = word('哪儿', 'nǎ', 'r');
    const narMerged = word('哪儿', 'nǎr');
    for (const w of [narSplit, narMerged]) {
      for (const ok of ['na3r', 'nar3', 'nǎr', 'na3 r', 'na3r5']) {
        expect(matchPinyin(ok, w).verdict).toBe('exact');
      }
      expect(matchPinyin('nar', w).verdict).toBe('tone-only');
      expect(matchPinyin('na3', w).verdict).toBe('wrong');
    }

    const yidianr = word('一点儿', 'yì', 'diǎn', 'r');
    for (const ok of ['yi4dian3r', 'yi4dianr3', 'yìdiǎnr', 'yi1dian3r']) {
      expect(matchPinyin(ok, yidianr).verdict).toBe('exact');
    }
  });

  it('7. reports wrong base, missing, extra, empty, invalid digits, and IME input accurately', () => {
    const mifan = word('米饭', 'mǐ', 'fàn');

    const wrongBase = matchPinyin('mofan', mifan);
    expect(wrongBase.verdict).toBe('wrong');
    expect(wrongBase.syllables.map((s) => s.status)).toEqual(['wrong', 'tone']);

    const missing = matchPinyin('mi3', mifan);
    expect(missing.verdict).toBe('wrong');
    expect(missing.syllables.map((s) => s.status)).toEqual(['ok', 'missing']);
    expect(missing.syllables[1]).toMatchObject({ typed: '', typedTone: null });

    const extra = matchPinyin('mi3fan4le', mifan);
    expect(extra.verdict).toBe('wrong');
    expect(extra.extraCount).toBe(1);
    expect(extra.syllables.map((s) => s.status)).toEqual(['ok', 'ok']);

    const empty = matchPinyin('   ', mifan);
    expect(empty.verdict).toBe('wrong');
    expect(empty.syllables.map((s) => s.status)).toEqual(['missing', 'missing']);

    const badDigit = matchPinyin('mi6fan4', mifan);
    expect(badDigit.verdict).toBe('wrong');

    const doubleDigit = matchPinyin('mi34fan4', mifan);
    expect(doubleDigit.verdict).toBe('wrong');

    const ime = matchPinyin('mỉfãn', mifan);
    expect(ime.verdict).toBe('wrong');
    expect(ime.imeWarning).toBe(true);
  });

  it('8. handles very long input without stack overflow', () => {
    const mifan = word('米饭', 'mǐ', 'fàn');

    const longValid = matchPinyin('ma'.repeat(5000), mifan);
    expect(longValid.verdict).toBe('wrong');
    expect(longValid.extraCount).toBe(4998);

    const longBad1 = matchPinyin('na'.repeat(5000) + 'z', mifan);
    expect(longBad1.verdict).toBe('wrong');

    const longBad2 = matchPinyin('shishi'.repeat(3000) + 'q', mifan);
    expect(longBad2.verdict).toBe('wrong');
  });

  it('9. rejects conflicting tone mark + digit and multiple tone marks on one syllable', () => {
    const mifan = word('米饭', 'mǐ', 'fàn');
    const conflict = matchPinyin('mí3fàn', mifan);
    expect(conflict.verdict).toBe('tone-only');
    expect(conflict.syllables[0]).toMatchObject({ baseOk: true, toneOk: false, status: 'tone' });
    expect(conflict.syllables[1]).toMatchObject({ baseOk: true, toneOk: true, status: 'ok' });

    const conflictNeutral = matchPinyin('mǐ5fàn', mifan);
    expect(conflictNeutral.verdict).toBe('tone-only');
    expect(conflictNeutral.syllables[0].toneOk).toBe(false);

    const neutralWord = word('吗', 'ma');
    const neutralConflict = matchPinyin('má5', neutralWord);
    expect(neutralConflict.verdict).toBe('tone-only');
    expect(neutralConflict.syllables[0].toneOk).toBe(false);

    const hao = word('好', 'hǎo');
    const twoMarksDiff = matchPinyin('hàǒ', hao);
    expect(twoMarksDiff.verdict).toBe('tone-only');
    expect(twoMarksDiff.syllables[0]).toMatchObject({ baseOk: true, toneOk: false, status: 'tone' });

    const twoMarksSame = matchPinyin('hǎǒ', hao);
    expect(twoMarksSame.verdict).toBe('tone-only');
    expect(twoMarksSame.syllables[0]).toMatchObject({ baseOk: true, toneOk: false, status: 'tone' });

    const wrongBaseConflict = matchPinyin('mó3fàn', mifan);
    expect(wrongBaseConflict.verdict).toBe('wrong');
    expect(wrongBaseConflict.syllables[0]).toMatchObject({ baseOk: false, toneOk: false, status: 'wrong' });

    // Erhua syllable with conflicting mark + digit
    expect(matchPinyin('nár3', word('哪儿', 'nǎr')).verdict).toBe('tone-only');
    expect(matchPinyin('nár3', word('哪儿', 'nǎ', 'r')).verdict).toBe('tone-only');
    expect(matchPinyin('ná3r', word('哪儿', 'nǎr')).verdict).toBe('tone-only');
  });

  it('10. preserves raw "0" for stray zero digits without preceding letters', () => {
    const mifan = word('米饭', 'mǐ', 'fàn');

    const bareZero = matchPinyin('0', mifan);
    expect(bareZero.verdict).toBe('wrong');
    expect(bareZero.syllables[0]).toMatchObject({ typed: '0', typedTone: null, baseOk: false, status: 'wrong' });
    expect(bareZero.syllables[1].status).toBe('missing');

    const midZero = matchPinyin('mi30fan4', mifan);
    expect(midZero.verdict).toBe('wrong');
    expect(midZero.syllables[0]).toMatchObject({ typed: 'mǐ', status: 'ok' });
    expect(midZero.syllables[1]).toMatchObject({ typed: '0', typedTone: null, baseOk: false, status: 'wrong' });
    expect(midZero.extraCount).toBe(1);
  });
});

describe('spokenTones', () => {
  it('computes 3-3 and 3-3-3 sandhi and marks sandhiDiffersFromWritten', () => {
    const nihao = spokenTones('你好', toSyllables(['nǐ', 'hǎo']));
    expect(nihao.pinyin).toBe('ní hǎo');
    expect(nihao.changed).toBe(true);
    expect(nihao.sandhiDiffersFromWritten).toBe(true);
    expect(nihao.rules).toEqual(['3-3']);
    expect(nihao.syllables[0]).toMatchObject({ py: 'ní', tone: 2, writtenTone: 3, rule: '3-3' });
    expect(nihao.syllables[1]).toMatchObject({ py: 'hǎo', tone: 3, writtenTone: 3 });

    const scp = spokenTones('水产品', toSyllables(['shuǐ', 'chǎn', 'pǐn']));
    expect(scp.pinyin).toBe('shuí chán pǐn');
    expect(scp.changed).toBe(true);
    expect(scp.sandhiDiffersFromWritten).toBe(true);
    expect(scp.rules).toEqual(['3-3']);
  });

  it('computes 不 sandhi for both citation and pre-written HSK tones, and skips non-tone-4', () => {
    const fromCitation = spokenTones('不是', toSyllables(['bù', 'shì']));
    expect(fromCitation.pinyin).toBe('bú shì');
    expect(fromCitation.changed).toBe(true);
    expect(fromCitation.sandhiDiffersFromWritten).toBe(true);
    expect(fromCitation.rules).toEqual(['bu']);

    const fromHsk = spokenTones('不是', toSyllables(['bú', 'shì']));
    expect(fromHsk.pinyin).toBe('bú shì');
    expect(fromHsk.changed).toBe(true);
    expect(fromHsk.sandhiDiffersFromWritten).toBe(false);
    expect(fromHsk.rules).toEqual(['bu']);

    const buhao = spokenTones('不好', toSyllables(['bù', 'hǎo']));
    expect(buhao.pinyin).toBe('bù hǎo');
    expect(buhao.changed).toBe(false);
    expect(buhao.sandhiDiffersFromWritten).toBe(false);
    expect(buhao.rules).toEqual([]);

    const duibuqi = spokenTones('对不起', toSyllables(['duì', 'bu', 'qǐ']));
    expect(duibuqi.changed).toBe(false);
  });

  it('computes 一 sandhi, respects ordinal/counting exceptions, and aligns trailing 儿', () => {
    const yigeCit = spokenTones('一个', toSyllables(['yī', 'ge']));
    expect(yigeCit.pinyin).toBe('yí ge');
    expect(yigeCit.changed).toBe(true);
    expect(yigeCit.sandhiDiffersFromWritten).toBe(true);
    expect(yigeCit.rules).toEqual(['yi']);

    const yigeHsk = spokenTones('一个', toSyllables(['yí', 'ge']));
    expect(yigeHsk.pinyin).toBe('yí ge');
    expect(yigeHsk.changed).toBe(true);
    expect(yigeHsk.sandhiDiffersFromWritten).toBe(false);
    expect(yigeHsk.rules).toEqual(['yi']);

    const yitian = spokenTones('一天', toSyllables(['yī', 'tiān']));
    expect(yitian.pinyin).toBe('yì tiān');
    expect(yitian.changed).toBe(true);
    expect(yitian.sandhiDiffersFromWritten).toBe(true);
    expect(yitian.rules).toEqual(['yi']);

    for (const [h, py, expected] of [
      ['第一', ['dì', 'yī'], 'dì yī'],
      ['一月', ['yī', 'yuè'], 'yī yuè'],
      ['第一天', ['dì', 'yī', 'tiān'], 'dì yī tiān'],
      ['一二三', ['yī', 'èr', 'sān'], 'yī èr sān'],
      ['一一', ['yī', 'yī'], 'yī yī'],
      ['统一', ['tǒng', 'yī'], 'tǒng yī'],
      ['米饭', ['mǐ', 'fàn'], 'mǐ fàn'],
    ] as const) {
      const res = spokenTones(h, toSyllables([...py]));
      expect(res.pinyin).toBe(expected);
      expect(res.changed).toBe(false);
      expect(res.sandhiDiffersFromWritten).toBe(false);
      expect(res.rules).toEqual([]);
    }

    // Trailing 儿 alignment: merged [yī, diǎnr] AND dataset split [yì, diǎn, r]
    const yidianrMerged = spokenTones('一点儿', toSyllables(['yī', 'diǎnr']));
    expect(yidianrMerged.pinyin).toBe('yì diǎnr');
    expect(yidianrMerged.changed).toBe(true);
    expect(yidianrMerged.sandhiDiffersFromWritten).toBe(true);
    expect(yidianrMerged.rules).toEqual(['yi']);

    const yidianrSplit = spokenTones('一点儿', toSyllables(['yì', 'diǎn', 'r']));
    expect(yidianrSplit.pinyin).toBe('yì diǎnr');
    expect(yidianrSplit.changed).toBe(true);
    expect(yidianrSplit.sandhiDiffersFromWritten).toBe(false);
    expect(yidianrSplit.rules).toEqual(['yi']);

    // Combined 一 + 3-3 sandhi
    const yidiandian = spokenTones('一点点', toSyllables(['yì', 'diǎn', 'diǎn']));
    expect(yidiandian.pinyin).toBe('yì dián diǎn');
    expect(yidiandian.rules).toEqual(['yi', '3-3']);
    expect(yidiandian.sandhiDiffersFromWritten).toBe(true);

    // Unaligned non-erhua input returns unchanged safely
    const unaligned = spokenTones('你好吗', toSyllables(['nǐ', 'hǎo']));
    expect(unaligned.changed).toBe(false);
    expect(unaligned.pinyin).toBe('nǐ hǎo');
  });
});

describe('measurePhrase', () => {
  it('combines 一 + measure word + noun and applies 一 sandhi before the classifier tone', () => {
    const book = measurePhrase(word('书', 'shū'), word('本', 'běn'));
    expect(book.hanzi).toBe('一本书');
    expect(book.spoken.pinyin).toBe('yì běn shū');
    expect(book.spoken.changed).toBe(true);
    expect(book.spoken.rules).toEqual(['yi']);

    const paper = measurePhrase(word('纸', 'zhǐ'), word('张', 'zhāng'));
    expect(paper.hanzi).toBe('一张纸');
    expect(paper.spoken.pinyin).toBe('yì zhāng zhǐ');
    expect(paper.spoken.rules).toEqual(['yi']);

    const person = measurePhrase(word('人', 'rén'), word('个', 'gè'));
    expect(person.hanzi).toBe('一个人');
    expect(person.spoken.pinyin).toBe('yí gè rén');
    expect(person.spoken.rules).toEqual(['yi']);

    const bareGeNeutral = measurePhrase({ hanzi: '', syllables: [] }, word('个', 'ge'));
    expect(bareGeNeutral.hanzi).toBe('一个');
    expect(bareGeNeutral.spoken.pinyin).toBe('yí ge');

    const bareGeFourth = measurePhrase({ hanzi: '', syllables: [] }, word('个', 'gè'));
    expect(bareGeFourth.hanzi).toBe('一个');
    expect(bareGeFourth.spoken.pinyin).toBe('yí gè');

    // Classifier (tone 3) + noun (tone 3) triggers both 一 and 3-3 sandhi
    const umbrella = measurePhrase(word('伞', 'sǎn'), word('把', 'bǎ'));
    expect(umbrella.hanzi).toBe('一把伞');
    expect(umbrella.spoken.pinyin).toBe('yì bá sǎn');
    expect(umbrella.spoken.rules).toEqual(['yi', '3-3']);
  });
});

describe('acceptedTones (exported from pinyin.ts)', () => {
  it('is directly usable from pinyin.ts and respects ordinal 一', () => {
    expect(acceptedTones('你好', toSyllables(['nǐ', 'hǎo']))).toEqual([[2, 3], [3]]);
    expect(acceptedTones('一月', toSyllables(['yī', 'yuè']))).toEqual([[1], [4]]);
  });
});
