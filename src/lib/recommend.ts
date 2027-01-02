// Next-step learning recommendations (~2 min sessions) and progress breakdowns.
import type { DayCounts, SrsCardJson } from './progress.svelte.ts';
import { TARGET_EXPOSURES, type Exposure } from './scheduler.ts';
import { HUE_OF, type Hue } from './theme/themes.ts';
import type { IconName } from './ui/icon-names.ts';

export const MASTERED_STABILITY_DAYS = 21;

export interface SuggestInput {
  dueCount: number;
  starredCount: number;
  seenToday: number;
  reviewToday: number;
  seenTotal: number;
  familiarCount: number;
  srsCount: number;
  canSpeak: boolean;
  /** Number of open words that have example sentences (word.ex). */
  clozeReadyCount: number;
  /** Deterministic rotation seed (e.g. day-of-year) so idle suggestions stay steady within a day. */
  dayIndex?: number;
}

export type SuggestionId = 'review' | 'starter' | 'type' | 'cloze' | 'notebook' | 'tone-pairs' | 'sprint';

export interface LearningSuggestion {
  id: SuggestionId;
  title: string;
  reason: string;
  duration: string;
  cta: string;
  href: string;
  icon: IconName;
  hue: Hue;
}

export interface DayActivity {
  day: string;
  label: string;
  seen: number;
  reviewed: number;
  total: number;
}

export interface MasteryStats {
  total: number;
  learning: number;
  familiar: number;
  mastered: number;
  unseen: number;
}

const WEEKDAY_LABELS = ['CN', 'T2', 'T3', 'T4', 'T5', 'T6', 'T7'] as const;

function localDayKey(d: Date): string {
  return `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, '0')}-${String(d.getDate()).padStart(2, '0')}`;
}

function defaultDayIndex(now = new Date()): number {
  return Math.floor(Date.UTC(now.getFullYear(), now.getMonth(), now.getDate()) / 86_400_000);
}

function rotate<T>(items: T[], seed: number): T[] {
  if (items.length <= 1) return [...items];
  const safeSeed = Number.isFinite(seed) ? Math.trunc(seed) : 0;
  const offset = ((safeSeed % items.length) + items.length) % items.length;
  return [...items.slice(offset), ...items.slice(0, offset)];
}

const makeReview = (dueCount: number): LearningSuggestion => ({
  id: 'review',
  title: `Ôn ${Math.min(dueCount, 10)} thẻ đến hạn`,
  reason: 'Ôn lại các từ đến hạn đúng lúc sắp quên',
  duration: '~2 phút',
  cta: 'Ôn ngay',
  href: '#/review',
  icon: 'nav-review',
  hue: HUE_OF.review,
});

const makeStarter = (brandNew: boolean): LearningSuggestion =>
  brandNew
    ? {
        id: 'starter',
        title: 'Khởi động 10 từ đầu tiên',
        reason: 'Làm quen 10 từ cơ bản nhất trong kho đang bật',
        duration: '~2 phút',
        cta: 'Bắt đầu',
        href: '#/quiz/meaning',
        icon: 'quiz-meaning',
        hue: HUE_OF.meaning,
      }
    : {
        id: 'starter',
        title: 'Đoán nghĩa 10 từ',
        reason: 'Nhìn chữ Hán, chọn đúng nghĩa tiếng Việt',
        duration: '~2 phút',
        cta: 'Làm bài',
        href: '#/quiz/meaning',
        icon: 'quiz-meaning',
        hue: HUE_OF.meaning,
      };

const makeType = (recentWords: boolean): LearningSuggestion => ({
  id: 'type',
  title: recentWords ? 'Gõ Pinyin 10 từ vừa gặp' : 'Gõ Pinyin 10 từ',
  reason: 'Tự gõ lại giúp nhớ cả âm lẫn thanh chắc hơn đọc lướt',
  duration: '~2 phút',
  cta: 'Luyện gõ',
  href: '#/quiz/type',
  icon: 'quiz-type',
  hue: HUE_OF.type,
});

const makeNotebook = (starredCount: number): LearningSuggestion => ({
  id: 'notebook',
  title: `Luyện ${Math.min(starredCount, 10)} từ trong Sổ tay`,
  reason: 'Tập trung ôn nhóm từ bạn đã đánh dấu riêng',
  duration: '~2 phút',
  cta: 'Luyện sổ tay',
  href: '#/quiz/type/starred',
  icon: 'nav-notebook',
  hue: HUE_OF.notebook,
});

const makeCloze = (): LearningSuggestion => ({
  id: 'cloze',
  title: 'Điền từ vào câu thực tế',
  reason: 'Nhớ cách dùng từ đặt trong ngữ cảnh câu ví dụ',
  duration: '~2 phút',
  cta: 'Làm bài',
  href: '#/quiz/cloze',
  icon: 'quiz-cloze',
  hue: HUE_OF.cloze,
});

const makeTonePairs = (): LearningSuggestion => ({
  id: 'tone-pairs',
  title: 'Phân biệt cặp thanh 2–3',
  reason: 'Nghe phân biệt các cặp từ dễ lẫn thanh điệu',
  duration: '~2 phút',
  cta: 'Luyện nghe',
  href: '#/tones/pairs',
  icon: 'tone-pairs',
  hue: HUE_OF.pairs,
});

const makeSprint = (): LearningSuggestion => ({
  id: 'sprint',
  title: 'Ghép nhanh 15 cặp',
  reason: 'Rèn phản xạ nối chữ Hán với nghĩa tiếng Việt',
  duration: '~2 phút',
  cta: 'Bắt đầu',
  href: '#/sprint',
  icon: 'sprint',
  hue: HUE_OF.sprint,
});

function pickAlts(primary: LearningSuggestion, candidates: LearningSuggestion[]): LearningSuggestion[] {
  const seen = new Set<SuggestionId>([primary.id]);
  const alts: LearningSuggestion[] = [];
  for (const item of candidates) {
    if (seen.has(item.id)) continue;
    seen.add(item.id);
    alts.push(item);
    if (alts.length === 2) break;
  }
  return alts;
}

/** Picks one primary ~2-minute activity and two distinct alternatives based on current progress. */
export function nextSuggestion(input: SuggestInput): { primary: LearningSuggestion; alts: LearningSuggestion[] } {
  const seed = input.dayIndex ?? defaultDayIndex();
  const brandNew = input.seenTotal === 0 && input.srsCount === 0;
  const idlePool: LearningSuggestion[] = [];
  if (input.clozeReadyCount >= 5) idlePool.push(makeCloze());
  if (input.canSpeak) idlePool.push(makeTonePairs());
  idlePool.push(makeSprint());
  const rotatedIdle = rotate(idlePool, seed);
  const notebook = input.starredCount >= 4 ? [makeNotebook(input.starredCount)] : [];

  if (input.dueCount > 0) {
    const primary = makeReview(input.dueCount);
    const typeFirst = input.seenTotal >= 8 && input.reviewToday === 0 ? [makeType(true)] : [];
    return {
      primary,
      alts: pickAlts(primary, [...notebook, ...typeFirst, ...rotatedIdle, makeType(false), makeStarter(brandNew)]),
    };
  }

  if (brandNew) {
    const primary = makeStarter(true);
    return {
      primary,
      alts: pickAlts(primary, [...notebook, ...rotatedIdle, makeType(false)]),
    };
  }

  if (input.seenTotal >= 8 && input.reviewToday === 0) {
    const primary = makeType(true);
    return {
      primary,
      alts: pickAlts(primary, [...notebook, ...rotatedIdle, makeStarter(false)]),
    };
  }

  if (input.starredCount >= 4) {
    const primary = makeNotebook(input.starredCount);
    return {
      primary,
      alts: pickAlts(primary, [...rotatedIdle, makeType(false), makeStarter(false)]),
    };
  }

  const primary = rotatedIdle[0];
  return {
    primary,
    alts: pickAlts(primary, [...rotatedIdle.slice(1), makeType(false), makeStarter(false)]),
  };
}

/** Consecutive local calendar days ending on `now`, with Vietnamese weekday labels and "Hôm nay" last. */
export function recentActivityDays(
  seenDays: DayCounts,
  reviewDays: DayCounts,
  count = 7,
  now = new Date(),
): DayActivity[] {
  if (!Number.isFinite(count) || count <= 0) return [];
  const n = Math.floor(count);
  if (n === 0) return [];
  const year = now.getFullYear();
  const month = now.getMonth();
  const date = now.getDate();
  const out: DayActivity[] = [];
  for (let offset = n - 1; offset >= 0; offset--) {
    const d = new Date(year, month, date - offset);
    const day = localDayKey(d);
    const seen = Math.max(0, (Object.hasOwn(seenDays, day) ? seenDays[day] : 0) ?? 0);
    const reviewed = Math.max(0, (Object.hasOwn(reviewDays, day) ? reviewDays[day] : 0) ?? 0);
    out.push({
      day,
      label: offset === 0 ? 'Hôm nay' : WEEKDAY_LABELS[d.getDay()],
      seen,
      reviewed,
      total: seen + reviewed,
    });
  }
  return out;
}

/** Partitions unique word ids in `poolIds` into unseen, learning, familiar, and mastered buckets. */
export function masteryBreakdown(
  poolIds: string[],
  exposure: Record<string, Exposure>,
  srs: Record<string, SrsCardJson>,
): MasteryStats {
  const uniqueIds = new Set(poolIds);
  let unseen = 0;
  let learning = 0;
  let familiar = 0;
  let mastered = 0;

  for (const id of uniqueIds) {
    const e = Object.hasOwn(exposure, id) ? exposure[id] : undefined;
    const c = Object.hasOwn(srs, id) ? srs[id] : undefined;
    if (e?.k === 1 || (c !== undefined && c.stability >= MASTERED_STABILITY_DAYS)) {
      mastered++;
    } else if ((e !== undefined && e.n >= TARGET_EXPOSURES) || c !== undefined) {
      familiar++;
    } else if (e !== undefined && e.n > 0) {
      learning++;
    } else {
      unseen++;
    }
  }

  return { total: uniqueIds.size, learning, familiar, mastered, unseen };
}
