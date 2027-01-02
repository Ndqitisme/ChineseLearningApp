import type { Word } from './types.ts';

export type SprintMode = 'sets' | 'timed';

export interface SprintBatch {
  /** 5 pairs (or 4 when only 4 unique pairs exist) with mutually distinct `hanzi` and `vi`. */
  words: Word[];
  leftOrder: string[];
  rightOrder: string[];
}

export interface SprintStats {
  matched: number;
  mistakes: number;
  combo: number;
  bestCombo: number;
  /** Unique word ids involved in at least one wrong match, in order of first mistake. */
  missedIds: string[];
  /** Word ids matched cleanly without any mistake in this run. */
  cleanIds: string[];
}

export interface SprintBest {
  /** Fastest completion time in ms for the 3-set (15-pair) mode. */
  setsBestMs?: number;
  /** Most pairs matched in 60s timed mode. */
  timedBestMatched?: number;
  /** Highest combo achieved in either mode. */
  bestCombo?: number;
}

const MIN_BATCH_SIZE = 4;

const viKey = (w: Word) => w.vi.trim().toLowerCase();

function shuffle<T>(items: readonly T[], rand: () => number): T[] {
  const a = [...items];
  for (let i = a.length - 1; i > 0; i--) {
    const j = Math.max(0, Math.min(i, Math.floor(rand() * (i + 1))));
    [a[i], a[j]] = [a[j], a[i]];
  }
  return a;
}

function sameOrder(a: readonly string[], b: readonly string[]): boolean {
  return a.length === b.length && a.every((v, i) => v === b[i]);
}

/**
 * Builds one Speed Match batch of up to `size` pairs (default 5, shrinking to 4 when the pool
 * has only 4 distinct words; returns `null` when fewer than 4 distinct pairs can be formed).
 * Guarantees pairwise distinct `id`, `hanzi`, and `vi`, prefers words not in `avoidIds`,
 * and guarantees `rightOrder` is never identical to `leftOrder`.
 */
export function buildSprintBatch(
  pool: Word[],
  size = 5,
  avoidIds?: Set<string>,
  rand: () => number = Math.random,
): SprintBatch | null {
  if (!Number.isFinite(size)) return null;
  const target = Math.floor(size);
  if (target < MIN_BATCH_SIZE) return null;

  const fresh: Word[] = [];
  const avoided: Word[] = [];
  for (const w of pool) {
    if (!w.hanzi.trim() || !w.vi.trim()) continue;
    if (avoidIds?.has(w.id)) avoided.push(w);
    else fresh.push(w);
  }

  const picked: Word[] = [];
  const usedId = new Set<string>();
  const usedHanzi = new Set<string>();
  const usedVi = new Set<string>();

  for (const group of [shuffle(fresh, rand), shuffle(avoided, rand)]) {
    for (const w of group) {
      if (picked.length >= target) break;
      const vk = viKey(w);
      if (usedId.has(w.id) || usedHanzi.has(w.hanzi) || usedVi.has(vk)) continue;
      usedId.add(w.id);
      usedHanzi.add(w.hanzi);
      usedVi.add(vk);
      picked.push(w);
    }
  }

  if (picked.length < MIN_BATCH_SIZE) return null;

  // Shuffle again so fresh and avoided words are evenly mixed in the left column.
  const words = shuffle(picked, rand);
  const leftOrder = words.map((w) => w.id);

  let rightOrder = shuffle(leftOrder, rand);
  for (let attempt = 0; attempt < 5 && sameOrder(rightOrder, leftOrder); attempt++) {
    rightOrder = shuffle(leftOrder, rand);
  }
  if (rightOrder.length > 1 && sameOrder(rightOrder, leftOrder)) {
    // Deterministic fallback for degenerate RNGs: shift every slot off its matching row.
    rightOrder = [...rightOrder.slice(1), rightOrder[0]];
  }

  return { words, leftOrder, rightOrder };
}

export function createSprintStats(): SprintStats {
  return {
    matched: 0,
    mistakes: 0,
    combo: 0,
    bestCombo: 0,
    missedIds: [],
    cleanIds: [],
  };
}

/**
 * Applies a single Hanzi (`leftId`) to Vietnamese (`rightId`) match attempt without mutating `stats`.
 * A word involved in any mistake is recorded in `missedIds` and excluded from `cleanIds`.
 */
export function applySprintMatch(
  stats: SprintStats,
  leftId: string,
  rightId: string,
): { ok: boolean; stats: SprintStats } {
  if (leftId === rightId) {
    const combo = stats.combo + 1;
    const isMissed = stats.missedIds.includes(leftId);
    const cleanIds = !isMissed && !stats.cleanIds.includes(leftId)
      ? [...stats.cleanIds, leftId]
      : [...stats.cleanIds];
    return {
      ok: true,
      stats: {
        matched: stats.matched + 1,
        mistakes: stats.mistakes,
        combo,
        bestCombo: Math.max(stats.bestCombo, combo),
        missedIds: [...stats.missedIds],
        cleanIds,
      },
    };
  }

  const missedIds = stats.missedIds.includes(leftId)
    ? [...stats.missedIds]
    : [...stats.missedIds, leftId];
  const cleanIds = stats.cleanIds.filter((id) => id !== leftId);
  return {
    ok: false,
    stats: {
      matched: stats.matched,
      mistakes: stats.mistakes + 1,
      combo: 0,
      bestCombo: stats.bestCombo,
      missedIds,
      cleanIds,
    },
  };
}

/** Percentage of correct matches (0–100); returns 100 before any attempt is made. */
export function sprintAccuracy(stats: SprintStats): number {
  const total = stats.matched + stats.mistakes;
  if (total === 0) return 100;
  return Math.round((stats.matched / total) * 100);
}

/**
 * Merges a finished (or aborted) sprint run into saved personal bests.
 * `setsBestMs` only updates when `completed` is true; `timedBestMatched` updates on strictly
 * higher match counts; `bestCombo` updates across either mode.
 */
export function mergeSprintBest(
  prev: SprintBest,
  mode: SprintMode,
  stats: SprintStats,
  elapsedMs: number,
  completed: boolean,
): { next: SprintBest; isRecord: boolean } {
  const next: SprintBest = { ...prev };
  let isRecord = false;

  if (mode === 'sets') {
    if (completed && Number.isFinite(elapsedMs) && elapsedMs > 0) {
      if (prev.setsBestMs === undefined || elapsedMs < prev.setsBestMs) {
        next.setsBestMs = elapsedMs;
        isRecord = true;
      }
    }
  } else if (stats.matched > 0) {
    if (prev.timedBestMatched === undefined || stats.matched > prev.timedBestMatched) {
      next.timedBestMatched = stats.matched;
      isRecord = true;
    }
  }

  if (stats.bestCombo > 0 && (prev.bestCombo === undefined || stats.bestCombo > prev.bestCombo)) {
    next.bestCombo = stats.bestCombo;
  }

  return { next, isRecord };
}
