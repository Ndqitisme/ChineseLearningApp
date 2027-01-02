import { describe, expect, it } from 'vitest';
import type { SrsCardJson } from './progress.svelte.ts';
import {
  MASTERED_STABILITY_DAYS,
  masteryBreakdown,
  nextSuggestion,
  recentActivityDays,
  type LearningSuggestion,
  type SuggestInput,
} from './recommend.ts';
import type { Exposure } from './scheduler.ts';
import { HUES } from './theme/themes.ts';
import { ICON_NAMES } from './ui/icon-names.ts';

const VALID_ICONS = new Set<string>(ICON_NAMES);
const VALID_HUES = new Set<string>(HUES);

function baseInput(overrides: Partial<SuggestInput> = {}): SuggestInput {
  return {
    dueCount: 0,
    starredCount: 0,
    seenToday: 0,
    reviewToday: 0,
    seenTotal: 20,
    familiarCount: 10,
    srsCount: 5,
    canSpeak: true,
    clozeReadyCount: 30,
    dayIndex: 0,
    ...overrides,
  };
}

function assertValidResult(res: { primary: LearningSuggestion; alts: LearningSuggestion[] }, canSpeak: boolean) {
  expect(res.alts).toHaveLength(2);
  const all = [res.primary, ...res.alts];
  const ids = all.map((s) => s.id);
  expect(new Set(ids).size).toBe(3);

  for (const s of all) {
    expect(VALID_ICONS.has(s.icon), `invalid icon: ${s.icon}`).toBe(true);
    expect(VALID_HUES.has(s.hue), `invalid hue: ${s.hue}`).toBe(true);
    expect(s.title.length).toBeGreaterThan(0);
    expect(s.reason.length).toBeGreaterThan(0);
    expect(s.duration).toBe('~2 phút');
    expect(s.cta.length).toBeGreaterThan(0);
    expect(s.href.startsWith('#/')).toBe(true);
    // CLAUDE.md: no emoji and no multi-idea concatenation via ". " or " · ".
    expect(`${s.title} ${s.reason} ${s.cta}`).not.toMatch(/\p{Extended_Pictographic}/u);
    expect(s.reason).not.toContain('. ');
    expect(s.reason).not.toContain(' · ');
    if (!canSpeak) {
      expect(s.id).not.toBe('tone-pairs');
      expect(s.href).not.toBe('#/tones/pairs');
      expect(s.href).not.toBe('#/quiz/listen');
    }
  }
}

describe('nextSuggestion', () => {
  it('tier 1: prioritizes due review cards and caps count at 10', () => {
    const small = nextSuggestion(baseInput({ dueCount: 4, starredCount: 6 }));
    assertValidResult(small, true);
    expect(small.primary.id).toBe('review');
    expect(small.primary.href).toBe('#/review');
    expect(small.primary.title).toContain('4');
    // Starred notebook gets priority in alts when >= 4.
    expect(small.alts[0].id).toBe('notebook');

    const capped = nextSuggestion(baseInput({ dueCount: 25, canSpeak: false }));
    assertValidResult(capped, false);
    expect(capped.primary.id).toBe('review');
    expect(capped.primary.title).toContain('10');
  });

  it('tier 2: welcomes a brand-new learner with the starter quiz', () => {
    const res = nextSuggestion(baseInput({ seenTotal: 0, srsCount: 0, familiarCount: 0 }));
    assertValidResult(res, true);
    expect(res.primary.id).toBe('starter');
    expect(res.primary.href).toBe('#/quiz/meaning');
    expect(res.primary.title).toBe('Khởi động 10 từ đầu tiên');
  });

  it('tier 3: recommends typing pinyin when learner has seen >= 8 words and has not reviewed today', () => {
    const res = nextSuggestion(baseInput({ seenTotal: 8, reviewToday: 0, starredCount: 5 }));
    assertValidResult(res, true);
    expect(res.primary.id).toBe('type');
    expect(res.primary.href).toBe('#/quiz/type');
    expect(res.alts[0].id).toBe('notebook');
  });

  it('tier 4: recommends starred notebook once due review and daily recall are done', () => {
    const res = nextSuggestion(baseInput({ reviewToday: 5, starredCount: 14 }));
    assertValidResult(res, true);
    expect(res.primary.id).toBe('notebook');
    expect(res.primary.href).toBe('#/quiz/type/starred');
    expect(res.primary.title).toContain('10');

    const small = nextSuggestion(baseInput({ reviewToday: 2, starredCount: 4, canSpeak: false }));
    assertValidResult(small, false);
    expect(small.primary.id).toBe('notebook');
    expect(small.primary.title).toContain('4');
  });

  it('tier 5: rotates deterministically across cloze, tone-pairs, and sprint when canSpeak is true', () => {
    const picks = [0, 1, 2, 3].map((dayIndex) => {
      const res = nextSuggestion(baseInput({ reviewToday: 5, dayIndex, canSpeak: true, clozeReadyCount: 20 }));
      assertValidResult(res, true);
      return res.primary.id;
    });
    expect(picks).toEqual(['cloze', 'tone-pairs', 'sprint', 'cloze']);
  });

  it('never suggests tone-pairs or listening when canSpeak is false across all tiers and seeds', () => {
    const scenarios: Partial<SuggestInput>[] = [
      { dueCount: 3, canSpeak: false },
      { seenTotal: 0, srsCount: 0, canSpeak: false },
      { seenTotal: 12, reviewToday: 0, canSpeak: false },
      { reviewToday: 3, starredCount: 6, canSpeak: false },
      { reviewToday: 3, clozeReadyCount: 20, canSpeak: false },
      { reviewToday: 3, clozeReadyCount: 0, canSpeak: false },
    ];
    for (const s of scenarios) {
      for (const dayIndex of [0, 1, 2, 3, 4, 5]) {
        const res = nextSuggestion(baseInput({ ...s, dayIndex }));
        assertValidResult(res, false);
      }
    }

    const idleIds = [0, 1, 2].map((dayIndex) =>
      nextSuggestion(baseInput({ reviewToday: 5, dayIndex, canSpeak: false, clozeReadyCount: 20 })).primary.id,
    );
    expect(idleIds).toEqual(['cloze', 'sprint', 'cloze']);
  });

  it('omits cloze when fewer than 5 words have example sentences and still returns 2 distinct alts', () => {
    for (const dayIndex of [0, 1, 2]) {
      const silent = nextSuggestion(baseInput({ reviewToday: 5, dayIndex, canSpeak: false, clozeReadyCount: 4 }));
      assertValidResult(silent, false);
      expect([silent.primary.id, ...silent.alts.map((a) => a.id)]).not.toContain('cloze');
      expect(silent.primary.id).toBe('sprint');

      const voiced = nextSuggestion(baseInput({ reviewToday: 5, dayIndex, canSpeak: true, clozeReadyCount: 4 }));
      assertValidResult(voiced, true);
      expect([voiced.primary.id, ...voiced.alts.map((a) => a.id)]).not.toContain('cloze');
    }
  });
});

describe('recentActivityDays', () => {
  it('returns 7 consecutive local days across month rollover with Vietnamese weekday labels', () => {
    // 2026-03-01 is a Sunday; February 2026 has 28 days.
    const now = new Date(2026, 2, 1, 15, 30, 0);
    const snapshot = now.getTime();
    const seen = { '2026-02-23': 4, '2026-02-28': 10, '2026-03-01': 3 };
    const rev = { '2026-02-23': 2, '2026-03-01': 7 };

    const days = recentActivityDays(seen, rev, 7, now);
    expect(now.getTime()).toBe(snapshot);
    expect(days).toHaveLength(7);
    expect(days.map((d) => d.day)).toEqual([
      '2026-02-23',
      '2026-02-24',
      '2026-02-25',
      '2026-02-26',
      '2026-02-27',
      '2026-02-28',
      '2026-03-01',
    ]);
    expect(days.map((d) => d.label)).toEqual(['T2', 'T3', 'T4', 'T5', 'T6', 'T7', 'Hôm nay']);
    expect(days[0]).toEqual({ day: '2026-02-23', label: 'T2', seen: 4, reviewed: 2, total: 6 });
    expect(days[1]).toEqual({ day: '2026-02-24', label: 'T3', seen: 0, reviewed: 0, total: 0 });
    expect(days[5]).toEqual({ day: '2026-02-28', label: 'T7', seen: 10, reviewed: 0, total: 10 });
    expect(days[6]).toEqual({ day: '2026-03-01', label: 'Hôm nay', seen: 3, reviewed: 7, total: 10 });
  });

  it('labels Sunday as CN when it is not today and handles leap-year and year boundaries', () => {
    // 2026-03-02 is Monday, so 2026-03-01 (Sunday) is labeled CN.
    const monday = recentActivityDays({}, {}, 3, new Date(2026, 2, 2, 9, 0));
    expect(monday.map((d) => d.label)).toEqual(['T7', 'CN', 'Hôm nay']);

    // 2024 is a leap year.
    const leap = recentActivityDays({}, {}, 3, new Date(2024, 2, 1, 9, 0));
    expect(leap.map((d) => d.day)).toEqual(['2024-02-28', '2024-02-29', '2024-03-01']);

    // Year rollover.
    const newYear = recentActivityDays({}, {}, 3, new Date(2026, 0, 2, 9, 0));
    expect(newYear.map((d) => d.day)).toEqual(['2025-12-31', '2026-01-01', '2026-01-02']);

    expect(recentActivityDays({}, {}, 0, new Date(2026, 0, 2))).toEqual([]);
  });

  it('returns empty array safely for non-positive or non-finite counts', () => {
    const now = new Date(2026, 2, 1, 9, 0);
    for (const badCount of [0, -3, 0.5, Number.NaN, Number.POSITIVE_INFINITY, Number.NEGATIVE_INFINITY]) {
      expect(recentActivityDays({ '2026-03-01': 5 }, {}, badCount, now)).toEqual([]);
    }
  });
});

function cardWithStability(stability: number): SrsCardJson {
  return {
    due: '2026-04-01T00:00:00.000Z',
    stability,
    difficulty: 5,
    elapsed_days: 1,
    scheduled_days: Math.round(stability),
    learning_steps: 0,
    reps: 2,
    lapses: 0,
    state: 2,
  };
}

describe('masteryBreakdown', () => {
  it('classifies unseen, learning, familiar, and mastered buckets summing to total', () => {
    const pool = ['u1', 'u2', 'l1', 'l4', 'f5', 'fSrs', 'fEdge', 'mKnown', 'mKnownZero', 'mSrs', 'mExact'];
    const exposure: Record<string, Exposure> = {
      u2: { n: 0, t: 10, s: 1 }, // starred without exposure -> still unseen
      l1: { n: 1, t: 10 },
      l4: { n: 4, t: 20 },
      f5: { n: 5, t: 30 },
      fSrs: { n: 2, t: 40 },
      mKnown: { n: 1, t: 50, k: 1 },
      mKnownZero: { n: 0, t: 60, k: 1 },
      mSrs: { n: 2, t: 70 },
      // Locked word outside pool should not affect totals.
      outside: { n: 9, t: 80, k: 1 },
    };
    const srs: Record<string, SrsCardJson> = {
      fSrs: cardWithStability(5),
      fEdge: cardWithStability(MASTERED_STABILITY_DAYS - 0.01),
      mSrs: cardWithStability(35),
      mExact: cardWithStability(MASTERED_STABILITY_DAYS),
      outsideSrs: cardWithStability(90),
    };

    const stats = masteryBreakdown(pool, exposure, srs);
    expect(stats).toEqual({
      total: 11,
      unseen: 2,
      learning: 2,
      familiar: 3,
      mastered: 4,
    });
    expect(stats.unseen + stats.learning + stats.familiar + stats.mastered).toBe(stats.total);
  });

  it('deduplicates repeated ids in poolIds and handles an empty pool', () => {
    expect(masteryBreakdown([], {}, {})).toEqual({
      total: 0,
      unseen: 0,
      learning: 0,
      familiar: 0,
      mastered: 0,
    });

    const stats = masteryBreakdown(['a', 'a', 'b'], { a: { n: 2, t: 1 } }, {});
    expect(stats).toEqual({
      total: 2,
      unseen: 1,
      learning: 1,
      familiar: 0,
      mastered: 0,
    });
  });

  it('ignores inherited Object.prototype keys in exposure and srs', () => {
    const protoIds = ['toString', 'constructor', 'valueOf', 'hasOwnProperty'];
    expect(masteryBreakdown(protoIds, {}, {})).toEqual({
      total: 4,
      unseen: 4,
      learning: 0,
      familiar: 0,
      mastered: 0,
    });

    // Own properties with those names still count normally.
    const ownExposure: Record<string, Exposure> = { toString: { n: 2, t: 10 } };
    const ownSrs: Record<string, SrsCardJson> = { valueOf: cardWithStability(30) };
    expect(masteryBreakdown(protoIds, ownExposure, ownSrs)).toEqual({
      total: 4,
      unseen: 2,
      learning: 1,
      familiar: 0,
      mastered: 1,
    });
  });
});
