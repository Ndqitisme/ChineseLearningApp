import { describe, expect, it } from 'vitest';
import { createMovePlan } from './moves.ts';

const run = (n: number, random: () => number, swing = true) => {
  const plan = createMovePlan(random);
  return Array.from({ length: n }, () => plan.next({ swing }));
};

describe('move plan', () => {
  it('shows a hug by the second word and a swing by the fourth', () => {
    for (const r of [0, 0.5, 0.999]) {
      const m = run(4, () => r);
      expect(m.slice(0, 2)).toContain('hug');
      expect(m).toContain('swing');
    }
  });

  it('leaves most words alone: between a fifth and half get a move', () => {
    let seed = 7;
    const random = () => (seed = (seed * 16807) % 2147483647) / 2147483647;
    const m = run(2000, random), moved = m.filter(Boolean).length / m.length;
    expect(moved).toBeGreaterThan(0.2);
    expect(moved).toBeLessThan(0.5);
    for (let i = 5; i < m.length; i++) if (m[i] === 'swing') expect(m.slice(i - 4, i)).not.toContain('swing');
  });

  it('never swings without room, and swings on the first word with room once one is due', () => {
    expect(run(50, () => 0.5, false)).not.toContain('swing');
    const plan = createMovePlan(() => 0.5);
    for (let i = 0; i < 20; i++) plan.next({ swing: false });
    expect(plan.next({ swing: true })).toBe('swing');
  });
});
