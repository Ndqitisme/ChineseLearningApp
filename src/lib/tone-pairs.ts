// Minimal tone-pair selection for ear training, prioritising the 2nd–3rd tone contrast.
import { parseMarked, type Tone } from './pinyin.ts';
import type { Word } from './types.ts';

export interface TonePair {
  /** Exact base syllable tuple key preserving u vs ü (e.g. "qing", "ji|shi"). */
  baseKey: string;
  a: Word;
  b: Word;
  /** Index of the differing syllable when strict minimal pair, or first differing index. */
  diffIndex: number;
  tones: [Tone, Tone];
  isTone23: boolean;
  /** 1 = both words in deck, 2 = one word in deck, 3 = fallback from openWords. */
  tier: 1 | 2 | 3;
}

export interface TonePairQuestion {
  pair: TonePair;
  /** Which word is spoken aloud. */
  target: Word;
  /** Ordered [left, right] choices shown to the learner. */
  options: [Word, Word];
}

const isSingleNeutral = (w: Word) => w.syllables.length === 1 && w.syllables[0].tone === 5;
const hasNeutralDiff = (p: TonePair) => p.tones[0] === 5 || p.tones[1] === 5;

/** Base syllable key joined by '|'; preserves u vs ü so pairs like lu/lü never collide. */
export function baseSyllableKey(word: Pick<Word, 'syllables'>): string {
  return word.syllables.map((s) => parseMarked(s.py.toLowerCase()).base).join('|');
}

function isBetterRep(candidate: Word, current: Word, deckIds: Set<string>): boolean {
  const cDeck = deckIds.has(candidate.id);
  const kDeck = deckIds.has(current.id);
  if (cDeck !== kDeck) return cDeck;
  const cTopic = candidate.topics.length > 0;
  const kTopic = current.topics.length > 0;
  if (cTopic !== kTopic) return cTopic;
  return (candidate.freq ?? Number.POSITIVE_INFINITY) < (current.freq ?? Number.POSITIVE_INFINITY);
}

/** Finds strict minimal tone pairs (differing in exactly one syllable) within `openWords`. */
export function findTonePairs(deckWords: Word[], openWords: Word[]): TonePair[] {
  const deckIds = new Set(deckWords.map((w) => w.id));
  const groups = new Map<string, Map<string, Word>>();

  // Only index `openWords` so locked levels can never leak even if `deckWords` is stale.
  for (const w of openWords) {
    if (w.syllables.length === 0 || isSingleNeutral(w)) continue;
    if (w.syllables.some((s) => parseMarked(s.py).base.trim() === '')) continue;
    const baseKey = baseSyllableKey(w);
    const toneKey = w.syllables.map((s) => s.tone).join('-');
    let byTone = groups.get(baseKey);
    if (!byTone) {
      byTone = new Map();
      groups.set(baseKey, byTone);
    }
    const cur = byTone.get(toneKey);
    if (!cur || isBetterRep(w, cur, deckIds)) byTone.set(toneKey, w);
  }

  const pairs: TonePair[] = [];
  for (const [baseKey, byTone] of groups) {
    if (byTone.size < 2) continue;
    const reps = [...byTone.entries()]
      .sort(([k1], [k2]) => (k1 < k2 ? -1 : k1 > k2 ? 1 : 0))
      .map(([, w]) => w);

    const groupPairs: TonePair[] = [];
    for (let i = 0; i < reps.length; i++) {
      for (let j = i + 1; j < reps.length; j++) {
        const a = reps[i];
        const b = reps[j];
        if (a.hanzi === b.hanzi) continue;
        if (a.syllables.length !== b.syllables.length) continue;
        let diffIndex = -1;
        let diffs = 0;
        for (let k = 0; k < a.syllables.length; k++) {
          if (a.syllables[k].tone !== b.syllables[k].tone) {
            diffIndex = k;
            diffs++;
            if (diffs > 1) break;
          }
        }
        if (diffs !== 1) continue;
        const t1 = a.syllables[diffIndex].tone;
        const t2 = b.syllables[diffIndex].tone;
        const inDeck = (deckIds.has(a.id) ? 1 : 0) + (deckIds.has(b.id) ? 1 : 0);
        groupPairs.push({
          baseKey,
          a,
          b,
          diffIndex,
          tones: [t1, t2],
          isTone23: (t1 === 2 && t2 === 3) || (t1 === 3 && t2 === 2),
          tier: inDeck === 2 ? 1 : inDeck === 1 ? 2 : 3,
        });
      }
    }

    // Prefer full-tone contrasts over a neutral-tone difference within the same base syllable group.
    const nonNeutral = groupPairs.filter((p) => !hasNeutralDiff(p));
    pairs.push(...(nonNeutral.length > 0 ? nonNeutral : groupPairs));
  }

  return pairs;
}

function shuffle<T>(items: readonly T[], rand: () => number): T[] {
  const a = [...items];
  for (let i = a.length - 1; i > 0; i--) {
    const j = Math.max(0, Math.min(i, Math.floor(rand() * (i + 1))));
    [a[i], a[j]] = [a[j], a[i]];
  }
  return a;
}

/** Orders a pool by tier (1 → 2 → 3), non-neutral contrast, and multi-syllable first, shuffled within each bucket. */
function orderPool(pairs: TonePair[], rand: () => number): TonePair[] {
  const rank = (p: TonePair) =>
    p.tier * 4 + (hasNeutralDiff(p) ? 2 : 0) + (p.a.syllables.length >= 2 ? 0 : 1);
  return shuffle(pairs, rand).sort((x, y) => rank(x) - rank(y));
}

/**
 * Builds a tone-pair listening round of up to `count` questions:
 * targets >= 60% Tone 2–3 pairs when available, prefers deck tiers 1 → 2 → 3 and multi-syllable words,
 * and avoids repeating a `baseKey` while unused ones remain.
 */
export function buildTonePairRound(
  deckWords: Word[],
  openWords: Word[],
  count = 10,
  rand: () => number = Math.random,
): TonePairQuestion[] {
  if (!Number.isFinite(count) || count <= 0) return [];
  const limit = Math.floor(count);
  if (limit === 0) return [];

  const allPairs = findTonePairs(deckWords, openWords);
  if (allPairs.length === 0) return [];

  const pool23 = orderPool(allPairs.filter((p) => p.isTone23), rand);
  const poolOther = orderPool(allPairs.filter((p) => !p.isTone23), rand);
  const want23 = Math.min(pool23.length, Math.max(Math.ceil(limit * 0.6), limit - poolOther.length));

  const chosen: TonePair[] = [];
  const picked = new Set<TonePair>();
  const usedKeys = new Set<string>();

  const take = (pool: TonePair[], cap: number, uniqueKey: boolean) => {
    for (const p of pool) {
      if (chosen.length >= cap) break;
      if (picked.has(p)) continue;
      if (uniqueKey && usedKeys.has(p.baseKey)) continue;
      picked.add(p);
      usedKeys.add(p.baseKey);
      chosen.push(p);
    }
  };

  take(pool23, want23, true);
  take(pool23, want23, false);
  take(poolOther, limit, true);
  take(pool23, limit, true);
  take(poolOther, limit, false);
  take(pool23, limit, false);

  return shuffle(chosen, rand).map((pair) => {
    const target = rand() < 0.5 ? pair.a : pair.b;
    const options: [Word, Word] = rand() < 0.5 ? [pair.a, pair.b] : [pair.b, pair.a];
    return { pair, target, options };
  });
}
