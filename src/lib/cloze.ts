import type { Word } from './types.ts';

export interface ClozeSegment {
  text: string;
  blank: boolean;
}

export interface ClozeQuestion {
  word: Word;
  /** Example sentence split into visible runs and blank placeholders (all occurrences masked). */
  segments: ClozeSegment[];
  /** Full Vietnamese translation of the example sentence (the semantic cue). */
  sentenceVi: string;
  /** Four shuffled candidate words (always includes `word`). */
  options: Word[];
}

const MIN_DECK_CLOZE = 5;
const OPTION_COUNT = 4;

const viKey = (w: Word) => w.vi.trim().toLowerCase();

function shuffle<T>(items: readonly T[], rand: () => number): T[] {
  const a = [...items];
  for (let i = a.length - 1; i > 0; i--) {
    const j = Math.max(0, Math.min(i, Math.floor(rand() * (i + 1))));
    [a[i], a[j]] = [a[j], a[i]];
  }
  return a;
}

function dedupeById(list: readonly Word[]): Word[] {
  const seen = new Set<string>();
  const out: Word[] = [];
  for (const w of list) {
    if (seen.has(w.id)) continue;
    seen.add(w.id);
    out.push(w);
  }
  return out;
}

/**
 * Splits `sentenceZh` into visible text and blank segments by masking every non-overlapping
 * occurrence of `hanzi`. Returns `null` when `hanzi` is empty or does not appear in `sentenceZh`.
 */
export function makeClozeParts(sentenceZh: string, hanzi: string): ClozeSegment[] | null {
  if (!sentenceZh || !hanzi) return null;
  const segments: ClozeSegment[] = [];
  let cursor = 0;
  while (cursor < sentenceZh.length) {
    const pos = sentenceZh.indexOf(hanzi, cursor);
    if (pos === -1) break;
    if (pos > cursor) segments.push({ text: sentenceZh.slice(cursor, pos), blank: false });
    segments.push({ text: hanzi, blank: true });
    cursor = pos + hanzi.length;
  }
  if (!segments.length) return null;
  if (cursor < sentenceZh.length) segments.push({ text: sentenceZh.slice(cursor), blank: false });
  return segments;
}

/**
 * Picks up to `count` distractors for a cloze question:
 * - Never reuses the answer's id, hanzi or Vietnamese meaning (nor repeats them across distractors).
 * - Excludes any word whose hanzi already appears in the visible text of `word.ex.zh`.
 * - Prefers same topic and same Hanzi character length first, then same topic, then same length, then any.
 */
export function pickClozeDistractors(
  word: Word,
  pool: Word[],
  count = 3,
  rand: () => number = Math.random,
): Word[] {
  if (!Number.isFinite(count) || count <= 0) return [];
  const limit = Math.floor(count);
  if (limit === 0) return [];

  let visibleRuns: string[] = [];
  if (word.ex?.zh) {
    const parts = makeClozeParts(word.ex.zh, word.hanzi);
    visibleRuns = parts ? parts.filter((s) => !s.blank).map((s) => s.text) : [word.ex.zh];
  }

  const targetLen = [...word.hanzi].length;
  const targetTopics = new Set(word.topics);
  const usedId = new Set<string>([word.id]);
  const usedHanzi = new Set<string>([word.hanzi]);
  const usedVi = new Set<string>([viKey(word)]);

  const tiers: [Word[], Word[], Word[], Word[]] = [[], [], [], []];
  for (const w of pool) {
    if (!w.hanzi) continue;
    if (usedId.has(w.id) || usedHanzi.has(w.hanzi) || usedVi.has(viKey(w))) continue;
    if (visibleRuns.some((run) => run.includes(w.hanzi))) continue;

    const sameTopic = targetTopics.size > 0 && w.topics.some((t) => targetTopics.has(t));
    const sameLen = [...w.hanzi].length === targetLen;
    if (sameTopic && sameLen) tiers[0].push(w);
    else if (sameTopic) tiers[1].push(w);
    else if (sameLen) tiers[2].push(w);
    else tiers[3].push(w);
  }

  const out: Word[] = [];
  for (const tier of tiers) {
    for (const w of shuffle(tier, rand)) {
      if (out.length >= limit) return out;
      const vk = viKey(w);
      if (usedId.has(w.id) || usedHanzi.has(w.hanzi) || usedVi.has(vk)) continue;
      usedId.add(w.id);
      usedHanzi.add(w.hanzi);
      usedVi.add(vk);
      out.push(w);
    }
  }
  return out;
}

interface ClozeCandidate {
  word: Word;
  segments: ClozeSegment[];
  sentenceVi: string;
}

function toCandidate(word: Word): ClozeCandidate | null {
  if (!word.ex) return null;
  const segments = makeClozeParts(word.ex.zh, word.hanzi);
  if (!segments) return null;
  return { word, segments, sentenceVi: word.ex.vi };
}

/**
 * Builds up to `count` context-cloze questions from `deckWords`, falling back to `openWords`
 * whenever `deckWords` has fewer than 5 words with usable example sentences.
 * Every returned question is guaranteed to have 4 distinct options including the target word.
 */
export function buildClozeRound(
  deckWords: Word[],
  openWords: Word[],
  count = 10,
  rand: () => number = Math.random,
): { items: ClozeQuestion[]; usedFallback: boolean } {
  const uniqueDeck = dedupeById(deckWords);
  const uniqueOpen = dedupeById(openWords);

  const deckCandidates = uniqueDeck.map(toCandidate).filter((c): c is ClozeCandidate => c !== null);
  const usedFallback = deckCandidates.length < MIN_DECK_CLOZE;
  if (!Number.isFinite(count) || count <= 0) return { items: [], usedFallback };
  const limit = Math.floor(count);
  if (limit === 0) return { items: [], usedFallback };

  const candidates = usedFallback
    ? uniqueOpen.map(toCandidate).filter((c): c is ClozeCandidate => c !== null)
    : deckCandidates;
  const distractorPool = usedFallback ? uniqueOpen : dedupeById([...uniqueDeck, ...uniqueOpen]);

  const items: ClozeQuestion[] = [];
  for (const c of shuffle(candidates, rand)) {
    if (items.length >= limit) break;
    const distractors = pickClozeDistractors(c.word, distractorPool, OPTION_COUNT - 1, rand);
    if (distractors.length < OPTION_COUNT - 1) continue;
    items.push({
      word: c.word,
      segments: c.segments,
      sentenceVi: c.sentenceVi,
      options: shuffle([c.word, ...distractors], rand),
    });
  }

  return { items, usedFallback };
}
