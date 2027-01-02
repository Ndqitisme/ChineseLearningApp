import { describe, expect, it } from 'vitest';
import { words as datasetWords } from './data.ts';
import {
  applySprintMatch,
  buildSprintBatch,
  createSprintStats,
  mergeSprintBest,
  sprintAccuracy,
} from './sprint.ts';
import type { Word } from './types.ts';

function makeWord(id: string, hanzi: string, vi: string): Word {
  return {
    id,
    hanzi,
    pinyin: 'a',
    syllables: [{ py: 'a', tone: 1 }],
    vi,
    topics: ['daily'],
  };
}

function seeded(seed: number): () => number {
  let s = seed >>> 0;
  return () => {
    s = (s * 1664525 + 1013904223) >>> 0;
    return s / 0x100000000;
  };
}

describe('buildSprintBatch', () => {
  const pool = [
    makeWord('w1', '一', 'một'),
    makeWord('w2', '二', 'hai'),
    makeWord('w3', '三', 'ba'),
    makeWord('w4', '四', 'bốn'),
    makeWord('w5', '五', 'năm'),
    makeWord('w6', '六', 'sáu'),
    makeWord('w7', '七', 'bảy'),
    makeWord('w8', '八', 'tám'),
  ];

  it('builds a 5-pair batch with pairwise distinct hanzi and vi and shuffled rightOrder', () => {
    const withDups = [
      ...pool.slice(0, 5),
      makeWord('dup-hz', '一', 'số một'),
      makeWord('dup-vi-1', '另', 'một'),
      makeWord('dup-vi-2', '又', 'Hai '),
    ];

    for (let seed = 1; seed <= 20; seed++) {
      const batch = buildSprintBatch(withDups, 5, undefined, seeded(seed));
      expect(batch).not.toBeNull();
      expect(batch!.words).toHaveLength(5);
      expect(batch!.leftOrder).toHaveLength(5);
      expect(batch!.rightOrder).toHaveLength(5);
      expect(new Set(batch!.words.map((w) => w.id)).size).toBe(5);
      expect(new Set(batch!.words.map((w) => w.hanzi)).size).toBe(5);
      expect(new Set(batch!.words.map((w) => w.vi.trim().toLowerCase())).size).toBe(5);
      expect([...batch!.rightOrder].sort()).toEqual([...batch!.leftOrder].sort());
      expect(batch!.rightOrder).not.toEqual(batch!.leftOrder);
    }
  });

  it('guarantees rightOrder differs from leftOrder even under constant/degenerate RNGs', () => {
    for (const constantRand of [() => 0, () => 0.5, () => 0.999999]) {
      const batch = buildSprintBatch(pool, 5, undefined, constantRand);
      expect(batch).not.toBeNull();
      expect(batch!.rightOrder).not.toEqual(batch!.leftOrder);
      expect([...batch!.rightOrder].sort()).toEqual([...batch!.leftOrder].sort());
    }
  });

  it('shrinks to 4 pairs when only 4 unique words exist and returns null below 4', () => {
    const four = pool.slice(0, 4);
    const b4 = buildSprintBatch(four, 5, undefined, seeded(1));
    expect(b4).not.toBeNull();
    expect(b4!.words).toHaveLength(4);
    expect(b4!.rightOrder).not.toEqual(b4!.leftOrder);

    const onlyThreeDistinctVi = [
      makeWord('a', '甲', 'một'),
      makeWord('b', '乙', 'hai'),
      makeWord('c', '丙', 'ba'),
      makeWord('d', '丁', 'ba'),
      makeWord('e', '戊', 'một'),
    ];
    expect(buildSprintBatch(onlyThreeDistinctVi, 5, undefined, seeded(1))).toBeNull();
    expect(buildSprintBatch(pool.slice(0, 3), 5, undefined, seeded(1))).toBeNull();
    expect(buildSprintBatch([], 5, undefined, seeded(1))).toBeNull();
  });

  it('avoids words in avoidIds when enough fresh words exist, and falls back smoothly when short', () => {
    const avoid = new Set(['w1', 'w2', 'w3']);
    const batch = buildSprintBatch(pool, 5, avoid, seeded(42));
    expect(batch).not.toBeNull();
    expect(batch!.words).toHaveLength(5);
    expect(batch!.words.some((w) => avoid.has(w.id))).toBe(false);

    // Only 2 fresh words available -> should include both fresh words and top up with 3 from avoidIds.
    const avoidSix = new Set(['w1', 'w2', 'w3', 'w4', 'w5', 'w6']);
    const topped = buildSprintBatch(pool, 5, avoidSix, seeded(42));
    expect(topped).not.toBeNull();
    expect(topped!.words).toHaveLength(5);
    const ids = new Set(topped!.words.map((w) => w.id));
    expect(ids.has('w7')).toBe(true);
    expect(ids.has('w8')).toBe(true);
  });

  it('never mixes synonymous real dataset words with identical vi into the same batch', () => {
    // Pool packed with real duplicate-vi pairs (比如/例如, 别的/其他, 播出/播放, 办/弄)
    const sample = datasetWords.filter((w) =>
      ['比如', '例如', '别的', '其他', '播出', '播放', '办', '弄', '比', '相比'].includes(w.id),
    );
    expect(sample.length).toBeGreaterThanOrEqual(8);
    for (let seed = 1; seed <= 15; seed++) {
      const batch = buildSprintBatch(sample, 5, undefined, seeded(seed));
      expect(batch).not.toBeNull();
      expect(new Set(batch!.words.map((w) => w.vi.trim().toLowerCase())).size).toBe(batch!.words.length);
      expect(new Set(batch!.words.map((w) => w.hanzi)).size).toBe(batch!.words.length);
    }
  });

  it('returns null when size is non-finite or below 4', () => {
    for (const badSize of [Number.NaN, Number.POSITIVE_INFINITY, Number.NEGATIVE_INFINITY, 0, -5, 3, 3.9]) {
      expect(buildSprintBatch(pool, badSize, undefined, seeded(1))).toBeNull();
    }
  });

  it('skips words with empty or whitespace-only hanzi or vi', () => {
    const dirtyOnly = [
      ...pool.slice(0, 3),
      makeWord('empty-hz', '', 'nghĩa 1'),
      makeWord('space-hz', '   ', 'nghĩa 2'),
      makeWord('empty-vi', '九', ''),
      makeWord('space-vi', '十', '  \t '),
    ];
    expect(buildSprintBatch(dirtyOnly, 5, undefined, seeded(1))).toBeNull();

    const mixed = [...pool.slice(0, 5), ...dirtyOnly.slice(3)];
    for (let seed = 1; seed <= 10; seed++) {
      const batch = buildSprintBatch(mixed, 5, undefined, seeded(seed));
      expect(batch).not.toBeNull();
      expect(batch!.words).toHaveLength(5);
      for (const w of batch!.words) {
        expect(w.hanzi.trim().length).toBeGreaterThan(0);
        expect(w.vi.trim().length).toBeGreaterThan(0);
      }
    }
  });
});

describe('applySprintMatch', () => {
  it('tracks combo, bestCombo, mistakes, missedIds, and keeps missed words out of cleanIds', () => {
    const initial = createSprintStats();
    let s = initial;

    for (const id of ['a', 'b', 'c']) {
      const res = applySprintMatch(s, id, id);
      expect(res.ok).toBe(true);
      s = res.stats;
    }
    expect(s).toEqual({
      matched: 3,
      mistakes: 0,
      combo: 3,
      bestCombo: 3,
      missedIds: [],
      cleanIds: ['a', 'b', 'c'],
    });

    // Wrong match resets combo and records leftId in missedIds
    const wrong = applySprintMatch(s, 'd', 'e');
    expect(wrong.ok).toBe(false);
    s = wrong.stats;
    expect(s).toEqual({
      matched: 3,
      mistakes: 1,
      combo: 0,
      bestCombo: 3,
      missedIds: ['d'],
      cleanIds: ['a', 'b', 'c'],
    });

    // Matching the previously missed word 'd' later must NOT put it into cleanIds
    const recovered = applySprintMatch(s, 'd', 'd');
    expect(recovered.ok).toBe(true);
    s = recovered.stats;
    expect(s).toEqual({
      matched: 4,
      mistakes: 1,
      combo: 1,
      bestCombo: 3,
      missedIds: ['d'],
      cleanIds: ['a', 'b', 'c'],
    });

    // Initial stats object remained untouched (pure update)
    expect(initial).toEqual(createSprintStats());
  });

  it('keeps missedIds unique in first-mistake order and disjoint from cleanIds across repeated rounds', () => {
    let s = createSprintStats();
    s = applySprintMatch(s, 'a', 'a').stats;
    s = applySprintMatch(s, 'a', 'a').stats; // repeated clean match should not duplicate
    expect(s.cleanIds).toEqual(['a']);

    // If 'a' is missed in a later batch of the same run, move it out of cleanIds
    s = applySprintMatch(s, 'b', 'c').stats;
    s = applySprintMatch(s, 'a', 'c').stats;
    s = applySprintMatch(s, 'b', 'd').stats; // repeated miss on 'b' keeps order ['b', 'a']
    expect(s.missedIds).toEqual(['b', 'a']);
    expect(s.cleanIds).toEqual([]);
  });
});

describe('sprintAccuracy', () => {
  it('returns 100 before any attempts and rounds accuracy percentage otherwise', () => {
    expect(sprintAccuracy(createSprintStats())).toBe(100);
    expect(sprintAccuracy({ ...createSprintStats(), matched: 9, mistakes: 1 })).toBe(90);
    expect(sprintAccuracy({ ...createSprintStats(), matched: 15, mistakes: 0 })).toBe(100);
    expect(sprintAccuracy({ ...createSprintStats(), matched: 0, mistakes: 4 })).toBe(0);
    expect(sprintAccuracy({ ...createSprintStats(), matched: 2, mistakes: 1 })).toBe(67);
  });
});

describe('mergeSprintBest', () => {
  it('updates setsBestMs only on completed runs with strictly lower elapsedMs', () => {
    const stats = { ...createSprintStats(), matched: 15, bestCombo: 8 };

    // Incomplete run must not set or beat setsBestMs
    const aborted = mergeSprintBest({}, 'sets', { ...stats, matched: 5, bestCombo: 5 }, 5000, false);
    expect(aborted.isRecord).toBe(false);
    expect(aborted.next.setsBestMs).toBeUndefined();
    expect(aborted.next.bestCombo).toBe(5);

    // First completed sets run sets record
    const first = mergeSprintBest({}, 'sets', stats, 28000, true);
    expect(first.isRecord).toBe(true);
    expect(first.next).toEqual({ setsBestMs: 28000, bestCombo: 8 });

    // Slower completed run does not overwrite setsBestMs, but still updates bestCombo if higher
    const slower = mergeSprintBest(first.next, 'sets', { ...stats, bestCombo: 12 }, 31000, true);
    expect(slower.isRecord).toBe(false);
    expect(slower.next).toEqual({ setsBestMs: 28000, bestCombo: 12 });

    // Faster completed run beats record
    const faster = mergeSprintBest(slower.next, 'sets', { ...stats, bestCombo: 7 }, 21500, true);
    expect(faster.isRecord).toBe(true);
    expect(faster.next).toEqual({ setsBestMs: 21500, bestCombo: 12 });

    // Incomplete fast run does not overwrite existing setsBestMs
    const abortedFast = mergeSprintBest(faster.next, 'sets', stats, 3000, false);
    expect(abortedFast.isRecord).toBe(false);
    expect(abortedFast.next.setsBestMs).toBe(21500);
  });

  it('updates timedBestMatched on strictly higher matched counts and ignores zero matches', () => {
    const zero = mergeSprintBest({}, 'timed', createSprintStats(), 60000, true);
    expect(zero.isRecord).toBe(false);
    expect(zero.next).toEqual({});

    const first = mergeSprintBest({}, 'timed', { ...createSprintStats(), matched: 18, bestCombo: 6 }, 60000, true);
    expect(first.isRecord).toBe(true);
    expect(first.next).toEqual({ timedBestMatched: 18, bestCombo: 6 });

    const tied = mergeSprintBest(first.next, 'timed', { ...createSprintStats(), matched: 18, bestCombo: 6 }, 60000, true);
    expect(tied.isRecord).toBe(false);
    expect(tied.next).toEqual({ timedBestMatched: 18, bestCombo: 6 });

    const higher = mergeSprintBest(first.next, 'timed', { ...createSprintStats(), matched: 24, bestCombo: 10 }, 60000, true);
    expect(higher.isRecord).toBe(true);
    expect(higher.next).toEqual({ timedBestMatched: 24, bestCombo: 10 });
  });
});
