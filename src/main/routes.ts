// What a path such as "/quiz/meaning/topic/drinks" is: its parameters, its name on a tab, and the page above it.
import { HSK_HUE, topicById, topicHue, wordById } from '../lib/data.ts';
import { HUE_OF, type Hue } from '../lib/theme/themes.ts';
import type { IconName } from '../lib/ui/icon-names.ts';

export interface Route { name: string; params: string[] }

const decode = (s: string) => { try { return decodeURIComponent(s); } catch { return s; } };
const segments = (path: string) => path.split('/').filter(Boolean).map(decode);

/** One spelling per page, so paths compare: "#/word/吃", "/word/%E5%90%83" and "word/吃" are the same. */
export function normalizePath(path: string): string {
  return `/${segments(path.replace(/^#/, '')).map(encodeURIComponent).join('/')}`;
}

export function parsePath(path: string): Route {
  const [name = '', ...params] = segments(path);
  return { name: name || 'home', params };
}

/** The page a practice on these deck params belongs to. */
export function deckOrigin(params: string[]): string {
  const [kind, arg] = params;
  if (kind === 'topic' && arg) return normalizePath(`/topic/${arg}`);
  if (kind === 'hsk' && arg) return normalizePath(`/hsk/${arg}`);
  if (kind === 'starred') return '/notebook';
  if (kind === 'word' && arg) return normalizePath(`/word/${arg}`);
  return '/practice';
}

export interface Place {
  title: string;
  icon: IconName;
  hue?: Hue;
  /** Sidebar item this page belongs to. */
  nav: string;
  /** Where Back goes when the tab has no earlier page; undefined on a sidebar page. */
  parent?: string;
  /** Leaving it loses an answer in progress. */
  practice?: boolean;
}

const QUIZ: Record<string, { title: string; icon: IconName; hue: Hue }> = {
  meaning: { title: 'Đoán nghĩa', icon: 'quiz-meaning', hue: HUE_OF.meaning },
  hanzi: { title: 'Chọn mặt chữ', icon: 'quiz-hanzi', hue: HUE_OF.hanzi },
  listen: { title: 'Nghe chọn chữ', icon: 'quiz-listen', hue: HUE_OF.listen },
  type: { title: 'Gõ Pinyin', icon: 'quiz-type', hue: HUE_OF.type },
  cloze: { title: 'Điền vào câu', icon: 'quiz-cloze', hue: HUE_OF.cloze },
};
const HOME: Place = { title: 'Trang chủ', icon: 'nav-home', hue: HUE_OF.home, nav: 'home' };
const TOP: Record<string, Place> = {
  home: HOME,
  topics: { title: 'Chủ đề', icon: 'nav-topics', hue: HUE_OF.topics, nav: 'topics' },
  practice: { title: 'Luyện tập', icon: 'nav-practice', hue: HUE_OF.practice, nav: 'practice' },
  review: { title: 'Ôn tập', icon: 'nav-review', hue: HUE_OF.review, nav: 'review', practice: true },
  search: { title: 'Tra cứu', icon: 'nav-search', hue: HUE_OF.search, nav: 'search' },
  notebook: { title: 'Sổ tay', icon: 'nav-notebook', hue: HUE_OF.notebook, nav: 'notebook' },
  settings: { title: 'Cài đặt', icon: 'nav-settings', nav: 'settings' },
  about: { title: 'Giới thiệu', icon: 'nav-about', hue: HUE_OF.about, nav: 'about' },
  support: { title: 'Ủng hộ tác giả', icon: 'nav-support', hue: HUE_OF.support, nav: 'support' },
};

export function placeOf(path: string): Place {
  const { name, params } = parsePath(path);
  const practice = { nav: 'practice', practice: true };
  if (name === 'topic') {
    const t = topicById.get(params[0]);
    return { title: t?.title ?? 'Chủ đề', icon: t?.icon ?? 'nav-topics', hue: t ? topicHue(t) : HUE_OF.topics, nav: 'topics', parent: '/topics' };
  }
  if (name === 'hsk') return { title: `HSK ${params[0] ?? ''}`.trim(), icon: 'course', hue: HSK_HUE, nav: 'topics', parent: '/topics' };
  if (name === 'word') return { title: wordById.get(params[0])?.hanzi ?? params[0] ?? 'Từ', icon: 'quiz-hanzi', hue: HUE_OF.search, nav: 'search', parent: '/search' };
  if (name === 'quiz') return { ...(params[0] && Object.hasOwn(QUIZ, params[0]) ? QUIZ[params[0]] : QUIZ.meaning), ...practice, parent: deckOrigin(params.slice(1)) };
  if (name === 'write') return { title: 'Viết theo nét', icon: 'write', hue: HUE_OF.write, ...practice, parent: deckOrigin(params) };
  if (name === 'tones' && params[0] === 'pairs') {
    return { title: 'Phân biệt cặp thanh', icon: 'tone-pairs', hue: HUE_OF.pairs, ...practice, parent: deckOrigin(params.slice(1)) };
  }
  if (name === 'tones') return { title: 'Thanh điệu', icon: 'tones', hue: HUE_OF.tones, ...practice, parent: deckOrigin(params) };
  if (name === 'sprint') return { title: 'Ghép nhanh', icon: 'sprint', hue: HUE_OF.sprint, ...practice, parent: deckOrigin(params) };
  if (name === 'build') return { title: 'Ghép câu', icon: 'build', hue: HUE_OF.build, ...practice, parent: deckOrigin(params.slice(1)) };
  return Object.hasOwn(TOP, name) ? TOP[name] : HOME;
}

export const NAV = ['/', '/topics', '/practice', '/review', '/search', '/notebook', '/settings', '/about', '/support'].map((path) => ({ path, ...placeOf(path) }));
