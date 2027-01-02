import { describe, expect, it } from 'vitest';
import {
  gradeFromAnswer,
  gradeFromPinyinMatch,
  previewIntervals,
  Rating,
  review,
  reviewDirection,
  type Grade,
} from './srs.ts';

describe('reviewDirection', () => {
  it('asks hanzi-to-vi for undefined and even reps, and vi-to-hanzi for odd reps', () => {
    expect(reviewDirection(undefined)).toBe('hanzi-to-vi');
    expect(reviewDirection({ reps: 0 })).toBe('hanzi-to-vi');
    expect(reviewDirection({ reps: 1 })).toBe('vi-to-hanzi');
    expect(reviewDirection({ reps: 2 })).toBe('hanzi-to-vi');
    expect(reviewDirection({ reps: 3 })).toBe('vi-to-hanzi');
    expect(reviewDirection({ reps: 10 })).toBe('hanzi-to-vi');
    expect(reviewDirection({ reps: 11 })).toBe('vi-to-hanzi');
  });

  it('alternates direction across consecutive FSRS reviews', () => {
    const t0 = new Date('2026-03-01T08:00:00.000Z');
    expect(reviewDirection(undefined)).toBe('hanzi-to-vi');
    const c1 = review(undefined, Rating.Good, t0);
    expect(c1.reps).toBe(1);
    expect(reviewDirection(c1)).toBe('vi-to-hanzi');
    const c2 = review(c1, Rating.Good, new Date(c1.due));
    expect(c2.reps).toBe(2);
    expect(reviewDirection(c2)).toBe('hanzi-to-vi');
    const c3 = review(c2, Rating.Easy, new Date(c2.due));
    expect(c3.reps).toBe(3);
    expect(reviewDirection(c3)).toBe('vi-to-hanzi');
  });
});

describe('gradeFromPinyinMatch', () => {
  it('maps exact to Good, tone-only to Hard, and wrong to Again', () => {
    expect(gradeFromPinyinMatch('exact')).toBe(Rating.Good);
    expect(gradeFromPinyinMatch('tone-only')).toBe(Rating.Hard);
    expect(gradeFromPinyinMatch('wrong')).toBe(Rating.Again);
  });
});

describe('gradeFromAnswer', () => {
  it('maps wrong to Again, slow correct to Hard, and quick correct to Good', () => {
    expect(gradeFromAnswer(false, 500)).toBe(Rating.Again);
    expect(gradeFromAnswer(false, 12000)).toBe(Rating.Again);
    expect(gradeFromAnswer(true, 3000)).toBe(Rating.Good);
    expect(gradeFromAnswer(true, 8000)).toBe(Rating.Good);
    expect(gradeFromAnswer(true, 8001)).toBe(Rating.Hard);
  });
});

describe('review and previewIntervals', () => {
  it('produces valid serialized cards and humanized intervals for all grades', () => {
    const now = new Date('2026-03-01T08:00:00.000Z');
    const card = review(undefined, Rating.Good, now);
    expect(Date.parse(card.due)).toBeGreaterThan(now.getTime());
    expect(card.last_review).toBe(now.toISOString());

    const intervals = previewIntervals(card, now);
    for (const g of [Rating.Again, Rating.Hard, Rating.Good, Rating.Easy] as Grade[]) {
      expect(intervals[g]).toMatch(/^\d+(\.\d)? (phút|giờ|ngày|tháng|năm)$/);
    }
  });
});
