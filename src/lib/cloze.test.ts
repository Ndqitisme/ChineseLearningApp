import { describe, expect, it } from 'vitest';
import { buildClozeRound, makeClozeParts, pickClozeDistractors } from './cloze.ts';
import { words as datasetWords } from './data.ts';
import type { Word } from './types.ts';

function makeWord(
  id: string,
  hanzi: string,
  vi: string,
  topics: string[] = ['daily'],
  ex?: { zh: string; py: string; vi: string },
): Word {
  return {
    id,
    hanzi,
    pinyin: 'a',
    syllables: [{ py: 'a', tone: 1 }],
    vi,
    topics,
    ex,
  };
}

function seeded(seed: number): () => number {
  let s = seed >>> 0;
  return () => {
    s = (s * 1664525 + 1013904223) >>> 0;
    return s / 0x100000000;
  };
}

describe('makeClozeParts', () => {
  it('splits a single-occurrence sentence into blank and visible text', () => {
    expect(makeClozeParts('你好！我叫小王。', '你好')).toEqual([
      { text: '你好', blank: true },
      { text: '！我叫小王。', blank: false },
    ]);
    expect(makeClozeParts('谢谢你', '你')).toEqual([
      { text: '谢谢', blank: false },
      { text: '你', blank: true },
    ]);
    expect(makeClozeParts('谢谢', '谢谢')).toEqual([{ text: '谢谢', blank: true }]);
  });

  it('masks all non-overlapping occurrences across all 6 multi-occurrence dataset sentences', () => {
    const cases: Array<[string, string, number]> = [
      ['请进，请坐。', '请', 2],
      ['今年是二零二六年。', '年', 2],
      ['我牙疼，要去看牙医。', '牙', 2],
      ['我下班后去健身房健身。', '健身', 2],
      ['你尝尝我做的菜。', '尝', 2],
      ['我们再谈谈价格吧。', '谈', 2],
    ];

    expect(makeClozeParts('请进，请坐。', '请')).toEqual([
      { text: '请', blank: true },
      { text: '进，', blank: false },
      { text: '请', blank: true },
      { text: '坐。', blank: false },
    ]);

    expect(makeClozeParts('我下班后去健身房健身。', '健身')).toEqual([
      { text: '我下班后去', blank: false },
      { text: '健身', blank: true },
      { text: '房', blank: false },
      { text: '健身', blank: true },
      { text: '。', blank: false },
    ]);

    expect(makeClozeParts('你尝尝我做的菜。', '尝')).toEqual([
      { text: '你', blank: false },
      { text: '尝', blank: true },
      { text: '尝', blank: true },
      { text: '我做的菜。', blank: false },
    ]);

    for (const [sentence, hanzi, expectedBlanks] of cases) {
      const parts = makeClozeParts(sentence, hanzi);
      expect(parts, sentence).not.toBeNull();
      expect(parts!.map((p) => p.text).join('')).toBe(sentence);
      expect(parts!.every((p) => p.text.length > 0)).toBe(true);
      expect(parts!.filter((p) => p.blank)).toHaveLength(expectedBlanks);
      for (const visible of parts!.filter((p) => !p.blank)) {
        expect(visible.text.includes(hanzi), `${sentence} leaked ${hanzi}`).toBe(false);
      }
    }
  });

  it('handles overlapping patterns non-overlappingly from left to right', () => {
    expect(makeClozeParts('哈哈哈', '哈哈')).toEqual([
      { text: '哈哈', blank: true },
      { text: '哈', blank: false },
    ]);
  });

  it('returns null when hanzi is missing or inputs are empty', () => {
    expect(makeClozeParts('今天天气很好。', '明天')).toBeNull();
    expect(makeClozeParts('', '好')).toBeNull();
    expect(makeClozeParts('你好', '')).toBeNull();
  });

  it('masks 100% of example sentences in the real dataset without leaking answers', () => {
    const withEx = datasetWords.filter((w) => w.ex);
    expect(withEx.length).toBeGreaterThan(0);
    for (const w of withEx) {
      const parts = makeClozeParts(w.ex!.zh, w.hanzi);
      expect(parts, w.id).not.toBeNull();
      expect(parts!.map((p) => p.text).join('')).toBe(w.ex!.zh);
      for (const visible of parts!.filter((p) => !p.blank)) {
        expect(visible.text.includes(w.hanzi), `${w.id}: ${w.ex!.zh}`).toBe(false);
      }
    }
  });
});

describe('pickClozeDistractors', () => {
  const target = makeWord('健身', '健身', 'tập thể hình', ['health'], {
    zh: '我下班后去健身房健身。',
    py: 'Wǒ xiàbān hòu qù jiànshēnfáng jiànshēn.',
    vi: 'Tan làm tôi đến phòng gym tập.',
  });

  it('excludes same id, same hanzi, same vi, and words appearing in visible sentence runs', () => {
    const pool = [
      target,
      makeWord('健身|alt', '健身', 'tập gym', ['health']),
      makeWord('锻炼', '锻炼', 'tập thể hình', ['health']),
      makeWord('运动', '运动', 'Tập Thể Hình ', ['health']),
      makeWord('下班', '下班', 'tan làm', ['health']), // appears in visible text
      makeWord('房', '房', 'phòng', ['health']), // appears in visible text
      makeWord('跑步', '跑步', 'chạy bộ', ['health']),
      makeWord('游泳', '游泳', 'bơi lội', ['health']),
      makeWord('散步', '散步', 'đi dạo', ['health']),
    ];

    const picked = pickClozeDistractors(target, pool, 3, seeded(1));
    expect(picked).toHaveLength(3);
    expect(picked.map((w) => w.id).sort()).toEqual(['散步', '游泳', '跑步']);
  });

  it('prioritizes (1) same topic & length, (2) same topic, (3) same length, (4) rest', () => {
    const pool = [
      makeWord('tier4', '电脑桌', 'bàn máy tính', ['work']),
      makeWord('tier3', '上班', 'đi làm', ['work']),
      makeWord('tier2', '跑', 'chạy', ['health']),
      makeWord('tier1', '跑步', 'chạy bộ', ['health']),
    ];

    expect(pickClozeDistractors(target, pool, 1, seeded(2)).map((w) => w.id)).toEqual(['tier1']);
    expect(pickClozeDistractors(target, pool, 2, seeded(2)).map((w) => w.id)).toEqual(['tier1', 'tier2']);
    expect(pickClozeDistractors(target, pool, 3, seeded(2)).map((w) => w.id)).toEqual(['tier1', 'tier2', 'tier3']);
    expect(pickClozeDistractors(target, pool, 4, seeded(2)).map((w) => w.id)).toEqual([
      'tier1',
      'tier2',
      'tier3',
      'tier4',
    ]);
  });

  it('deduplicates hanzi and vi among selected distractors themselves', () => {
    const pool = [
      makeWord('a1', '跑步', 'chạy bộ', ['health']),
      makeWord('a2', '慢跑', 'chạy bộ', ['health']),
      makeWord('b1', '游泳', 'bơi lội', ['health']),
      makeWord('b2', '游泳|2', 'đi bơi', ['health']),
      makeWord('c1', '休息', 'nghỉ ngơi', ['health']),
    ];

    const picked = pickClozeDistractors(target, pool, 3, seeded(7));
    expect(picked).toHaveLength(3);
    expect(new Set(picked.map((w) => w.hanzi)).size).toBe(3);
    expect(new Set(picked.map((w) => w.vi.trim().toLowerCase())).size).toBe(3);
  });

  it('returns empty array when count is non-positive or non-finite and handles words without examples', () => {
    const plain = makeWord('书', '书', 'sách', ['study']);
    const pool = [makeWord('笔', '笔', 'bút', ['study']), makeWord('纸', '纸', 'giấy', ['study'])];
    expect(pickClozeDistractors(plain, pool, 0, seeded(1))).toEqual([]);
    expect(pickClozeDistractors(plain, pool, -2, seeded(1))).toEqual([]);
    expect(pickClozeDistractors(plain, pool, 0.5, seeded(1))).toEqual([]);
    expect(pickClozeDistractors(plain, pool, Number.NaN, seeded(1))).toEqual([]);
    expect(pickClozeDistractors(plain, pool, Number.POSITIVE_INFINITY, seeded(1))).toEqual([]);
    expect(pickClozeDistractors(plain, pool, Number.NEGATIVE_INFINITY, seeded(1))).toEqual([]);
    expect(pickClozeDistractors(plain, pool, 3, seeded(1))).toHaveLength(2);
  });
});

describe('buildClozeRound', () => {
  const sampleWords = (prefix: string, n: number, topic = 'daily'): Word[] =>
    Array.from({ length: n }, (_, i) => {
      const hz = `${String.fromCharCode(0x4e00 + i + (prefix === 'open' ? 100 : 0))}${String.fromCharCode(0x4e50 + i)}`;
      return makeWord(`${prefix}-${i}`, hz, `nghĩa ${prefix} ${i}`, [topic], {
        zh: `我喜欢${hz}。`,
        py: 'Wǒ xǐhuan.',
        vi: `Tôi thích ${prefix} ${i}.`,
      });
    });

  it('uses deckWords without fallback when at least 5 deck words have valid examples', () => {
    const deck = sampleWords('deck', 6);
    const open = [...deck, ...sampleWords('open', 10)];

    const { items, usedFallback } = buildClozeRound(deck, open, 10, seeded(11));
    expect(usedFallback).toBe(false);
    expect(items).toHaveLength(6);
    const deckIds = new Set(deck.map((w) => w.id));
    for (const q of items) {
      expect(deckIds.has(q.word.id)).toBe(true);
      expect(q.options).toHaveLength(4);
      expect(q.options.some((o) => o.id === q.word.id)).toBe(true);
      expect(new Set(q.options.map((o) => o.id)).size).toBe(4);
      expect(q.sentenceVi).toBe(q.word.ex!.vi);
      expect(q.segments.some((s) => s.blank)).toBe(true);
    }
  });

  it('falls back to openWords and sets usedFallback: true when deck has < 5 valid example words', () => {
    const deckWithNoEx = Array.from({ length: 10 }, (_, i) => makeWord(`hsk-${i}`, `字${i}`, `nghĩa hsk ${i}`));
    const deck = [...deckWithNoEx, ...sampleWords('deck', 4)]; // only 4 valid < 5
    const open = [...deck, ...sampleWords('open', 12)];

    const { items, usedFallback } = buildClozeRound(deck, open, 10, seeded(22));
    expect(usedFallback).toBe(true);
    expect(items).toHaveLength(10);
    for (const q of items) {
      expect(q.options).toHaveLength(4);
      expect(q.options.some((o) => o.id === q.word.id)).toBe(true);
    }
  });

  it('never returns a question with fewer than 4 options', () => {
    const tiny = sampleWords('tiny', 3);
    const { items, usedFallback } = buildClozeRound(tiny, tiny, 10, seeded(3));
    expect(usedFallback).toBe(true);
    expect(items).toEqual([]);

    // 5 valid deck words where 2 have the same vi, leaving only 3 total distinct vi in the entire pool.
    const sameVi = [
      makeWord('w1', '甲甲', 'trùng', ['t'], { zh: '这是甲甲。', py: '', vi: '1' }),
      makeWord('w2', '乙乙', 'trùng', ['t'], { zh: '这是乙乙。', py: '', vi: '2' }),
      makeWord('w3', '丙丙', 'trùng', ['t'], { zh: '这是丙丙。', py: '', vi: '3' }),
      makeWord('w4', '丁丁', 'riêng 1', ['t'], { zh: '这是丁丁。', py: '', vi: '4' }),
      makeWord('w5', '戊戊', 'riêng 2', ['t'], { zh: '这是戊戊。', py: '', vi: '5' }),
    ];
    const res = buildClozeRound(sameVi, sameVi, 10, seeded(4));
    expect(res.usedFallback).toBe(false);
    expect(res.items).toEqual([]);
  });

  it('builds a full 10-question round on the real dataset', () => {
    const noExDeck = datasetWords.filter((w) => !w.ex).slice(0, 20);
    const { items, usedFallback } = buildClozeRound(noExDeck, datasetWords, 10, seeded(99));
    expect(usedFallback).toBe(true);
    expect(items).toHaveLength(10);
    for (const q of items) {
      expect(q.options).toHaveLength(4);
      expect(new Set(q.options.map((o) => o.hanzi)).size).toBe(4);
      expect(new Set(q.options.map((o) => o.vi.trim().toLowerCase())).size).toBe(4);
      const visible = q.segments.filter((s) => !s.blank).map((s) => s.text);
      for (const opt of q.options) {
        if (opt.id !== q.word.id) {
          expect(visible.some((run) => run.includes(opt.hanzi))).toBe(false);
        }
      }
    }
  });

  it('returns empty items safely when count is non-positive or non-finite', () => {
    const deck = sampleWords('deck', 6);
    for (const badCount of [0, -2, 0.5, Number.NaN, Number.POSITIVE_INFINITY, Number.NEGATIVE_INFINITY]) {
      const res = buildClozeRound(deck, deck, badCount, seeded(5));
      expect(res).toEqual({ items: [], usedFallback: false });
    }
  });
});
