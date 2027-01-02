import { describe, expect, it } from 'vitest';
import core from '../generated/dataset.json';
import hsk4 from '../generated/hsk4.json';
import hsk5 from '../generated/hsk5.json';
import hsk6 from '../generated/hsk6.json';
import { toSyllables } from './pinyin.ts';
import { baseSyllableKey, buildTonePairRound, findTonePairs } from './tone-pairs.ts';
import type { Dataset, LevelPack, Word } from './types.ts';

function word(
  hanzi: string,
  syllables: string[],
  opts: Partial<Pick<Word, 'id' | 'vi' | 'topics' | 'freq' | 'hsk' | 'hsk2025'>> = {},
): Word {
  return {
    id: opts.id ?? hanzi,
    hanzi,
    pinyin: syllables.join(''),
    syllables: toSyllables(syllables),
    vi: opts.vi ?? hanzi,
    topics: opts.topics ?? [],
    freq: opts.freq,
    hsk: opts.hsk,
    hsk2025: opts.hsk2025,
  };
}

/** Deterministic PRNG (Mulberry32) so tests check repeatability and distribution without flakiness. */
function mulberry32(seed: number): () => number {
  let a = seed >>> 0;
  return () => {
    a = (a + 0x6d2b79f5) >>> 0;
    let t = Math.imul(a ^ (a >>> 15), 1 | a);
    t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t;
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
}

const coreSet = core as unknown as Dataset;
const packs = [hsk4, hsk5, hsk6] as unknown as LevelPack[];
const coreById = new Map(coreSet.words.map((w) => [w.id, w]));
const defaultOpen2025 = coreSet.words.filter(
  (w) => w.topics.length > 0 || (w.hsk2025 !== undefined && w.hsk2025 <= 3),
);
const defaultOpen2021 = coreSet.words.filter(
  (w) => w.topics.length > 0 || (w.hsk !== undefined && w.hsk <= 3),
);
const allDatasetWords = [...coreSet.words, ...packs.flatMap((p) => p.words)];

describe('baseSyllableKey', () => {
  it('preserves u vs ü across single and multi-syllable words', () => {
    expect(baseSyllableKey(word('路', ['lù']))).toBe('lu');
    expect(baseSyllableKey(word('绿', ['lǜ']))).toBe('lü');
    expect(baseSyllableKey(word('旅', ['lǚ']))).toBe('lü');
    expect(baseSyllableKey(word('女', ['nǚ']))).toBe('nü');
    expect(baseSyllableKey(word('努', ['nǔ']))).toBe('nu');
    expect(baseSyllableKey(word('路程', ['lù', 'chéng']))).toBe('lu|cheng');
    expect(baseSyllableKey(word('旅程', ['lǚ', 'chéng']))).toBe('lü|cheng');
    expect(baseSyllableKey(word('路', ['lù']))).not.toBe(baseSyllableKey(word('绿', ['lǜ'])));
  });

  it('normalizes uppercase letters and preserves syllable boundaries', () => {
    expect(baseSyllableKey(word('请', ['Qǐng']))).toBe('qing');
    expect(baseSyllableKey(word('绿茶', ['Lǜ', 'Chá']))).toBe('lü|cha');
    expect(baseSyllableKey(word('及时', ['jí', 'shí']))).toBe('ji|shi');
    expect(baseSyllableKey({ syllables: [] })).toBe('');
  });
});

describe('findTonePairs', () => {
  it('never pairs u words with ü words', () => {
    const lu = word('路', ['lù']);
    const lu2 = word('炉', ['lú']);
    const lv = word('绿', ['lǜ']);
    const lv3 = word('旅', ['lǚ']);
    const lucheng = word('路程', ['lù', 'chéng']);
    const lvcheng = word('旅程', ['lǚ', 'chéng']);
    const pairs = findTonePairs([], [lu, lu2, lv, lv3, lucheng, lvcheng]);

    expect(pairs.map((p) => [p.baseKey, p.a.hanzi, p.b.hanzi])).toEqual([
      ['lu', '炉', '路'],
      ['lü', '旅', '绿'],
    ]);
  });

  it('ignores single-syllable neutral-tone particles and empty syllables', () => {
    const open = [
      word('吗', ['ma']),
      word('呢', ['ne']),
      word('吧', ['ba']),
      word('的', ['de']),
      word('妈', ['mā']),
      word('马', ['mǎ']),
      word('爸', ['bà']),
      { ...word('空', []), syllables: [] },
    ];
    const pairs = findTonePairs([], open);
    expect(pairs).toHaveLength(1);
    expect([pairs[0].a.hanzi, pairs[0].b.hanzi]).toEqual(['妈', '马']);
    for (const p of pairs) {
      expect(['吗', '呢', '吧', '的']).not.toContain(p.a.hanzi);
      expect(['吗', '呢', '吧', '的']).not.toContain(p.b.hanzi);
    }
  });

  it('selects one representative per tone sequence preferring deck, then topic, then lower freq', () => {
    const deckWord = word('完', ['wán'], { freq: 900 });
    const topicWord = word('玩', ['wán'], { topics: ['daily'], freq: 500 });
    const commonWord = word('丸', ['wán'], { freq: 10 });
    const wan3Topic = word('碗', ['wǎn'], { topics: ['food'], freq: 400 });
    const wan3Common = word('晚', ['wǎn'], { freq: 50 });

    // Deck membership wins over topic and frequency.
    const withDeck = findTonePairs([deckWord], [commonWord, topicWord, deckWord, wan3Common, wan3Topic]);
    expect(withDeck).toHaveLength(1);
    expect(withDeck[0].a.hanzi).toBe('完');
    expect(withDeck[0].b.hanzi).toBe('碗');
    expect(withDeck[0].tier).toBe(2);

    // Without deck, topic membership wins over lower freq.
    const noDeck = findTonePairs([], [commonWord, topicWord, deckWord, wan3Common, wan3Topic]);
    expect(noDeck).toHaveLength(1);
    expect(noDeck[0].a.hanzi).toBe('玩');
    expect(noDeck[0].b.hanzi).toBe('碗');
    expect(noDeck[0].tier).toBe(3);

    // Without deck or topics, lower freq wins.
    const freqOnly = findTonePairs([], [
      word('丸', ['wán'], { freq: 300 }),
      word('完', ['wán'], { freq: 40 }),
      word('晚', ['wǎn'], { freq: 60 }),
      word('碗', ['wǎn'], { freq: 200 }),
    ]);
    expect(freqOnly).toHaveLength(1);
    expect(freqOnly[0].a.hanzi).toBe('完');
    expect(freqOnly[0].b.hanzi).toBe('晚');
  });

  it('keeps only strict minimal pairs differing in exactly one syllable and tags tiers and isTone23', () => {
    const qing2 = word('晴', ['qíng']);
    const qing3 = word('请', ['qǐng']);
    const qing1 = word('清', ['qīng']);
    const zhi1dao4 = word('知道', ['zhī', 'dào']);
    const zhi2dao4 = word('直到', ['zhí', 'dào']);
    const si1ji1 = word('司机', ['sī', 'jī']);
    const si4ji4 = word('四季', ['sì', 'jì']);

    const pairs = findTonePairs([qing2, qing3, zhi1dao4], [qing1, qing2, qing3, zhi1dao4, zhi2dao4, si1ji1, si4ji4]);

    // 司机 / 四季 differs in both syllables and must be excluded.
    expect(pairs.some((p) => p.baseKey === 'si|ji')).toBe(false);

    const t23 = pairs.find((p) => p.a.hanzi === '晴' && p.b.hanzi === '请')!;
    expect(t23).toBeDefined();
    expect(t23.isTone23).toBe(true);
    expect(t23.tier).toBe(1);
    expect(t23.diffIndex).toBe(0);
    expect(t23.tones).toEqual([2, 3]);

    const t12 = pairs.find((p) => p.a.hanzi === '清' && p.b.hanzi === '晴')!;
    expect(t12.isTone23).toBe(false);
    expect(t12.tier).toBe(2);

    const twoSyl = pairs.find((p) => p.baseKey === 'zhi|dao')!;
    expect(twoSyl.diffIndex).toBe(0);
    expect(twoSyl.tones).toEqual([1, 2]);
    expect(twoSyl.tier).toBe(2);
  });

  it('avoids neutral-tone contrasts when the same baseKey has non-neutral pairs, but keeps sole neutral pairs', () => {
    const shi2li4 = word('实力', ['shí', 'lì']);
    const shi4li4 = word('视力', ['shì', 'lì']);
    const shi4li5 = word('势力', ['shì', 'li']);
    const yan3jing5 = word('眼睛', ['yǎn', 'jing']);
    const yan3jing4 = word('眼镜', ['yǎn', 'jìng']);

    const pairs = findTonePairs([], [shi2li4, shi4li4, shi4li5, yan3jing5, yan3jing4]);
    const shili = pairs.filter((p) => p.baseKey === 'shi|li');
    expect(shili).toHaveLength(1);
    expect(shili[0].tones).toEqual([2, 4]);

    const yanjing = pairs.filter((p) => p.baseKey === 'yan|jing');
    expect(yanjing).toHaveLength(1);
    expect(yanjing[0].tones).toEqual([4, 5]);
    expect(yanjing[0].diffIndex).toBe(1);
  });

  it('never leaks words outside openWords even when deckWords contains locked words', () => {
    const lockedA = word('及时', ['jí', 'shí'], { hsk2025: 4 });
    const lockedB = word('即使', ['jí', 'shǐ'], { hsk2025: 4 });
    const openA = word('晴', ['qíng'], { hsk2025: 2 });
    const openB = word('请', ['qǐng'], { hsk2025: 1 });

    const pairs = findTonePairs([lockedA, lockedB], [openA, openB]);
    expect(pairs).toHaveLength(1);
    expect(pairs[0].baseKey).toBe('qing');
    expect(pairs[0].tier).toBe(3);
  });

  it('skips words with any empty or whitespace-only syllable py', () => {
    const emptySingleA = { ...word('空二', []), syllables: [{ py: '', tone: 2 as const }] };
    const emptySingleB = { ...word('空三', []), syllables: [{ py: '', tone: 3 as const }] };
    const spaceSingleA = { ...word('白二', []), syllables: [{ py: '   ', tone: 2 as const }] };
    const spaceSingleB = { ...word('白三', []), syllables: [{ py: '\t', tone: 3 as const }] };
    const emptyTailA = { ...word('妈空二', []), syllables: [{ py: 'mā', tone: 1 as const }, { py: '', tone: 2 as const }] };
    const emptyTailB = { ...word('妈空三', []), syllables: [{ py: 'mā', tone: 1 as const }, { py: ' ', tone: 3 as const }] };

    expect(findTonePairs([], [emptySingleA, emptySingleB])).toEqual([]);
    expect(findTonePairs([], [spaceSingleA, spaceSingleB])).toEqual([]);
    expect(findTonePairs([], [emptyTailA, emptyTailB])).toEqual([]);
  });

  it('excludes heteronym pairs sharing identical hanzi (a.hanzi === b.hanzi)', () => {
    const wei2 = word('为', ['wéi'], { id: '为|wéi' });
    const wei4 = word('为', ['wèi'], { id: '为|wèi' });
    expect(findTonePairs([], [wei2, wei4])).toEqual([]);

    const wei3 = word('尾', ['wěi']);
    const pairs = findTonePairs([], [wei2, wei3, wei4]);
    expect(pairs).toHaveLength(2);
    for (const p of pairs) {
      expect(p.a.hanzi).not.toBe(p.b.hanzi);
    }
  });
});

describe('buildTonePairRound', () => {
  it('reaches >= 6/10 Tone 2-3 pairs without duplicate pairs or repeated baseKeys when pool allows', () => {
    const open: Word[] = [
      // 7 Tone 2-3 pairs
      word('极', ['jí']), word('几', ['jǐ']),
      word('离', ['lí']), word('里', ['lǐ']),
      word('麻', ['má']), word('马', ['mǎ']),
      word('骑', ['qí']), word('起', ['qǐ']),
      word('晴', ['qíng']), word('请', ['qǐng']),
      word('鞋', ['xié']), word('写', ['xiě']),
      word('羊', ['yáng']), word('养', ['yǎng']),
      // 7 non-T23 pairs on distinct baseKeys
      word('八', ['bā']), word('爸', ['bà']),
      word('杯', ['bēi']), word('北', ['běi']),
      word('吃', ['chī']), word('迟', ['chí']),
      word('高', ['gāo']), word('告', ['gào']),
      word('花', ['huā']), word('画', ['huà']),
      word('开', ['kāi']), word('凯', ['kǎi']),
      word('天', ['tiān']), word('甜', ['tián']),
    ];

    for (let seed = 1; seed <= 15; seed++) {
      const round = buildTonePairRound([], open, 10, mulberry32(seed));
      expect(round).toHaveLength(10);
      const t23Count = round.filter((q) => q.pair.isTone23).length;
      expect(t23Count).toBeGreaterThanOrEqual(6);
      expect(new Set(round.map((q) => q.pair.baseKey)).size).toBe(10);
      expect(new Set(round.map((q) => `${q.pair.a.id}|${q.pair.b.id}`)).size).toBe(10);
      for (const q of round) {
        expect(q.options).toHaveLength(2);
        expect(q.options).toContain(q.pair.a);
        expect(q.options).toContain(q.pair.b);
        expect(q.options).toContain(q.target);
      }
    }
  });

  it('prioritizes tier 1 -> 2 -> 3 and 2-syllable words within the same tier', () => {
    const t1MultiA = word('及时', ['jí', 'shí']);
    const t1MultiB = word('即使', ['jí', 'shǐ']);
    const t1SingleA = word('晴', ['qíng']);
    const t1SingleB = word('请', ['qǐng']);
    const t2MultiA = word('实用', ['shí', 'yòng']);
    const t2MultiB = word('使用', ['shǐ', 'yòng']);
    const t3SingleA = word('羊', ['yáng']);
    const t3SingleB = word('养', ['yǎng']);
    const open = [t1MultiA, t1MultiB, t1SingleA, t1SingleB, t2MultiA, t2MultiB, t3SingleA, t3SingleB];
    const deck = [t1MultiA, t1MultiB, t1SingleA, t1SingleB, t2MultiA];

    // Pick 1: must be tier-1 2-syllable (及时/即使) ahead of tier-1 single-syllable (晴/请).
    const r1 = buildTonePairRound(deck, open, 1, mulberry32(42));
    expect(r1.map((q) => q.pair.baseKey)).toEqual(['ji|shi']);

    // Pick 2: both tier-1 pairs before tier-2.
    const r2 = buildTonePairRound(deck, open, 2, mulberry32(42));
    expect(new Set(r2.map((q) => q.pair.baseKey))).toEqual(new Set(['ji|shi', 'qing']));

    // Pick 3: tier-1 + tier-2 before tier-3.
    const r3 = buildTonePairRound(deck, open, 3, mulberry32(42));
    expect(new Set(r3.map((q) => q.pair.baseKey))).toEqual(new Set(['ji|shi', 'qing', 'shi|yong']));
  });

  it('falls back to repeating baseKey only when distinct baseKeys are exhausted, never duplicating a pair', () => {
    // One baseKey ("ma") with 4 tones → 6 unique minimal pairs (1 T2-T3 + 5 others).
    const open = [word('妈', ['mā']), word('麻', ['má']), word('马', ['mǎ']), word('骂', ['mà'])];
    const round = buildTonePairRound([], open, 10, mulberry32(7));
    expect(round).toHaveLength(6);
    expect(round.filter((q) => q.pair.isTone23)).toHaveLength(1);
    expect(new Set(round.map((q) => `${q.pair.a.id}|${q.pair.b.id}`)).size).toBe(6);
  });

  it('independently randomizes target and option order', () => {
    const open = [word('晴', ['qíng']), word('请', ['qǐng'])];
    const rand = mulberry32(12345);
    let targetIsLeft = 0;
    let targetIsA = 0;
    let aIsLeft = 0;
    const runs = 200;
    for (let i = 0; i < runs; i++) {
      const [q] = buildTonePairRound([], open, 1, rand);
      if (q.target === q.options[0]) targetIsLeft++;
      if (q.target === q.pair.a) targetIsA++;
      if (q.options[0] === q.pair.a) aIsLeft++;
    }
    expect(targetIsLeft).toBeGreaterThan(60);
    expect(targetIsLeft).toBeLessThan(140);
    expect(targetIsA).toBeGreaterThan(60);
    expect(targetIsA).toBeLessThan(140);
    expect(aIsLeft).toBeGreaterThan(60);
    expect(aIsLeft).toBeLessThan(140);
  });

  it('returns empty array when count is non-positive, non-finite, or no pairs exist', () => {
    const open = [word('晴', ['qíng']), word('请', ['qǐng'])];
    expect(buildTonePairRound([], open, 0)).toEqual([]);
    expect(buildTonePairRound([], open, -3)).toEqual([]);
    expect(buildTonePairRound([], open, 0.5)).toEqual([]);
    expect(buildTonePairRound([], open, Number.NaN)).toEqual([]);
    expect(buildTonePairRound([], open, Number.POSITIVE_INFINITY)).toEqual([]);
    expect(buildTonePairRound([], open, Number.NEGATIVE_INFINITY)).toEqual([]);
    expect(buildTonePairRound([], [])).toEqual([]);
    expect(buildTonePairRound([], [word('好', ['hǎo']), word('天', ['tiān'])])).toEqual([]);
  });

  it('clamps shuffle index safely when rand() returns 1 or out-of-range values', () => {
    for (const badRand of [() => 1, () => 1.5, () => -0.5]) {
      const round = buildTonePairRound([], defaultOpen2025, 10, badRand);
      expect(round).toHaveLength(10);
      for (const q of round) {
        expect(q.pair).toBeDefined();
        expect(q.options).toHaveLength(2);
        expect(q.options).toContain(q.target);
      }
    }
  });
});

describe('real dataset (src/generated/dataset.json)', () => {
  it('always builds a full 10-question round with >= 6 T2-T3 pairs from default openWords (HSK 1-3 2025 + topics)', () => {
    const openIds = new Set(defaultOpen2025.map((w) => w.id));
    // HSK 1 Lesson 1 (25 words) has 0 internal T2-T3 pairs; tiered fallback must still produce a full round.
    const hsk1Lesson1 = coreSet.hsk2025['1'].slice(0, 25).map((id) => coreById.get(id)!);
    expect(findTonePairs(hsk1Lesson1, hsk1Lesson1).filter((p) => p.isTone23)).toHaveLength(0);

    for (const deck of [[], hsk1Lesson1]) {
      for (let seed = 1; seed <= 20; seed++) {
        const round = buildTonePairRound(deck, defaultOpen2025, 10, mulberry32(seed));
        expect(round).toHaveLength(10);
        expect(round.filter((q) => q.pair.isTone23).length).toBeGreaterThanOrEqual(6);
        expect(new Set(round.map((q) => q.pair.baseKey)).size).toBe(10);
        for (const q of round) {
          expect(openIds.has(q.pair.a.id)).toBe(true);
          expect(openIds.has(q.pair.b.id)).toBe(true);
          expect(q.pair.a.syllables.length === 1 && q.pair.a.syllables[0].tone === 5).toBe(false);
          expect(q.pair.b.syllables.length === 1 && q.pair.b.syllables[0].tone === 5).toBe(false);
        }
      }
    }
  });

  it('also builds a full 10-question round with >= 6 T2-T3 pairs under HSK 2021 default openWords', () => {
    const round = buildTonePairRound([], defaultOpen2021, 10, mulberry32(99));
    expect(round).toHaveLength(10);
    expect(round.filter((q) => q.pair.isTone23).length).toBeGreaterThanOrEqual(6);
  });

  it('never collides u and ü across the entire HSK 1-6 + topics dataset', () => {
    const pairs = findTonePairs([], allDatasetWords);
    expect(pairs.length).toBeGreaterThan(500);
    for (const p of pairs) {
      expect(baseSyllableKey(p.a)).toBe(baseSyllableKey(p.b));
      expect(baseSyllableKey(p.a)).toBe(p.baseKey);
      for (let i = 0; i < p.a.syllables.length; i++) {
        const aHasUmlaut = p.a.syllables[i].py.toLowerCase().includes('ü') || /[ǖǘǚǜ]/.test(p.a.syllables[i].py);
        const bHasUmlaut = p.b.syllables[i].py.toLowerCase().includes('ü') || /[ǖǘǚǜ]/.test(p.b.syllables[i].py);
        expect(aHasUmlaut, `${p.a.hanzi}/${p.b.hanzi}`).toBe(bHasUmlaut);
      }
    }
  });

  it('does not leak locked HSK 4-6 words when excluded from openWords, and picks 2-syllable T2-T3 pairs once unlocked', () => {
    const lockedPackIds = new Set(packs.flatMap((p) => p.words.map((w) => w.id)));
    const someLockedWords = packs[0].words.slice(0, 50);

    // Re-locked: pass HSK 4 words in deckWords while openWords holds only HSK 1-3 + topics.
    const lockedRound = buildTonePairRound(someLockedWords, defaultOpen2025, 10, mulberry32(11));
    expect(lockedRound).toHaveLength(10);
    for (const q of lockedRound) {
      expect(lockedPackIds.has(q.pair.a.id)).toBe(false);
      expect(lockedPackIds.has(q.pair.b.id)).toBe(false);
    }

    // Unlocked: HSK 4-6 adds multi-syllable T2-T3 pairs which get prioritized at the top of tier 3.
    const unlockedRound = buildTonePairRound([], allDatasetWords, 10, mulberry32(11));
    expect(unlockedRound).toHaveLength(10);
    const unlockedT23 = unlockedRound.filter((q) => q.pair.isTone23);
    expect(unlockedT23.length).toBeGreaterThanOrEqual(6);
    expect(unlockedT23.every((q) => q.pair.a.syllables.length >= 2)).toBe(true);
  });
});
