// Pinyin helpers shared by the app and the data build. Numeric form uses "ü" and tone 5 for neutral.
import type { Word } from './types.ts';

export type Tone = 1 | 2 | 3 | 4 | 5;
export interface Syllable { py: string; tone: Tone }

const MARKS: Record<string, string> = { a: 'āáǎà', e: 'ēéěè', i: 'īíǐì', o: 'ōóǒò', u: 'ūúǔù', ü: 'ǖǘǚǜ' };
const UNMARK = new Map<string, { base: string; tone: Tone }>();
for (const [base, marks] of Object.entries(MARKS)) {
  [...marks].forEach((m, i) => {
    UNMARK.set(m, { base, tone: (i + 1) as Tone });
    UNMARK.set(m.toUpperCase(), { base: base.toUpperCase(), tone: (i + 1) as Tone });
  });
}
const VOWELS = 'aeiouü';

/** "ni3" → "nǐ", "lu:4"/"lv4"/"lü4" → "lǜ", "ma5"/"ma" → "ma". Case is preserved. */
export function numericToMarked(numeric: string): string {
  const m = numeric.match(/^(.*?)([1-5])?$/)!;
  const body = m[1].replace(/u:|v/g, 'ü').replace(/U:|V/g, 'Ü');
  const tone = m[2] ? Number(m[2]) : 5;
  if (tone === 5) return body;
  const lower = body.toLowerCase();
  let idx = lower.indexOf('a');
  if (idx < 0) idx = lower.indexOf('e');
  if (idx < 0) idx = lower.indexOf('ou');
  if (idx < 0) {
    for (let i = lower.length - 1; i >= 0; i--) if (VOWELS.includes(lower[i])) { idx = i; break; }
  }
  if (idx < 0) return body; // syllabic m/n/ng/r: no vowel to mark
  const ch = lower[idx];
  let marked = MARKS[ch][tone - 1];
  if (body[idx] !== ch) marked = marked.toUpperCase();
  return body.slice(0, idx) + marked + body.slice(idx + 1);
}

function inspectMarked(marked: string): { base: string; tone: Tone; markCount: number } {
  let tone: Tone = 5;
  let markCount = 0;
  let base = '';
  for (const c of marked) {
    const u = UNMARK.get(c);
    if (u) { tone = u.tone; markCount++; base += u.base; } else base += c;
  }
  return { base, tone, markCount };
}

/** "nǚ" → { py: "nü", tone: 3 }; unmarked → tone 5. */
export function parseMarked(marked: string): { base: string; tone: Tone } {
  const { base, tone } = inspectMarked(marked);
  return { base, tone };
}

export function toneOf(marked: string): Tone {
  return parseMarked(marked).tone;
}

/** Lowercase, no tone marks, ü and v as u (learners type all three), no spaces/apostrophes: the key used for pinyin search ("mǐfàn" → "mifan"). */
export function searchKey(s: string): string {
  return parseMarked(s.toLowerCase()).base.replace(/[üv]/g, 'u').replace(/[\s'’·-]/g, '');
}

/** Joins syllables into one written word, adding the apostrophe before a/o/e syllables. */
export function joinWord(syllables: string[]): string {
  return syllables
    .map((s, i) => (i > 0 && /^[aoeāáǎàōóǒòēéěè]/i.test(s) ? `'${s}` : s))
    .join('');
}

/**
 * Splits written pinyin ("mǐfàn", "Xī'ān", "shǎo bīng") into exactly `count` syllables, or null.
 * Spaces, apostrophes and hyphens are hard boundaries; each chunk tries all segmentations.
 */
export function splitSyllables(written: string, count: number, valid: Set<string>): string[] | null {
  if (!Number.isInteger(count) || count < 0) return null;
  const chunks = written.split(/[\s'’-]+/).filter(Boolean);
  if (chunks.length > count) return null;
  const out: string[] = [];
  const walk = (ci: number, pos: number): boolean => {
    if (ci === chunks.length) return out.length === count;
    const chunk = chunks[ci];
    if (pos === chunk.length) return walk(ci + 1, 0);
    if (out.length >= count) return false;
    for (let len = Math.min(6, chunk.length - pos); len >= 1; len--) {
      const piece = chunk.slice(pos, pos + len);
      // A/o/e-initial syllables inside a word need an apostrophe before them ("Hénèi" is Hé|nèi).
      if (pos > 0 && /^[aoeāáǎàōóǒòēéěè]/i.test(piece)) continue;
      if (!valid.has(parseMarked(piece.toLowerCase()).base)) continue;
      out.push(piece);
      if (walk(ci, pos + len)) return true;
      out.pop();
    }
    return false;
  };
  return walk(0, 0) ? [...out] : null;
}

const INITIALS = ['zh', 'ch', 'sh', 'b', 'p', 'm', 'f', 'd', 't', 'n', 'l', 'g', 'k', 'h', 'j', 'q', 'x', 'r', 'z', 'c', 's', 'y', 'w'];
const FINALS = ['iang', 'iong', 'uang', 'ang', 'eng', 'ing', 'ong', 'iao', 'ian', 'uai', 'uan', 'üan', 'ai', 'ei', 'ao', 'ou', 'an', 'en', 'in', 'un', 'ün',
  'ia', 'ie', 'iu', 'ua', 'uo', 'ui', 'üe', 've', 'ue', 'er', 'a', 'o', 'e', 'i', 'u', 'ü', 'v'];

function groupByFirst(list: readonly string[]): Map<string, string[]> {
  const map = new Map<string, string[]>();
  for (const s of list) {
    const ch = s[0];
    let bucket = map.get(ch);
    if (!bucket) { bucket = []; map.set(ch, bucket); }
    bucket.push(s);
  }
  return map;
}

const INITIALS_BY_CHAR = groupByFirst(INITIALS);
const FINALS_BY_CHAR = groupByFirst(FINALS);

/** One written word without spaces ("Guǎngdōng", "diǎnr") into syllables, or null if it does not parse. */
function splitWord(word: string): string[] | null {
  const base = parseMarked(word.toLowerCase()).base;
  const n = base.length;
  if (n === 0) return [];
  // nextEnd[pos] = -1 (unparsable), -2 (trailing erhua "r"), or end index of the first valid syllable from pos.
  const nextEnd = new Int32Array(n + 1).fill(-1);
  nextEnd[n] = n;

  for (let pos = n - 1; pos >= 0; pos--) {
    // Erhua: a final "r" belongs to the syllable before it.
    if (pos > 0 && pos === n - 1 && base[pos] === 'r') {
      nextEnd[pos] = -2;
      continue;
    }
    // Inside a word every syllable starts with an initial: a/o/e syllables there are written after an apostrophe.
    const matchedInitials = INITIALS_BY_CHAR.get(base[pos]);
    const initials = pos === 0 ? (matchedInitials ? [...matchedInitials, ''] : ['']) : matchedInitials;
    if (!initials) continue;
    outer: for (const ini of initials) {
      if (ini.length > 1 && !base.startsWith(ini, pos)) continue;
      const finPos = pos + ini.length;
      if (finPos >= n) continue;
      const fins = FINALS_BY_CHAR.get(base[finPos]);
      if (!fins) continue;
      for (const fin of fins) {
        if (fin.length > 1 && !base.startsWith(fin, finPos)) continue;
        const end = finPos + fin.length;
        if (nextEnd[end] !== -1) {
          nextEnd[pos] = end;
          break outer;
        }
      }
    }
  }

  if (nextEnd[0] === -1) return null;
  const out: string[] = [];
  let pos = 0;
  while (pos < n) {
    const end = nextEnd[pos];
    if (end === -2) {
      out[out.length - 1] += word.slice(pos);
      break;
    }
    out.push(word.slice(pos, end));
    pos = end;
  }
  return out;
}

/** Written pinyin ("Guǎngdōng hěn yǒumíng.") into its syllables in order; a word that does not parse stays whole. */
export function splitWritten(text: string): string[] {
  return (text.match(/[a-zA-ZüÜāáǎàēéěèīíǐìōóǒòūúǔùǖǘǚǜĀÁǍÀĒÉĚÈĪÍǏÌŌÓǑÒŪÚǓÙǕǗǙǛ]+/g) ?? []).flatMap((w) => splitWord(w) ?? [w]);
}

export function toSyllables(markedSyllables: string[]): Syllable[] {
  return markedSyllables.map((py) => ({ py, tone: toneOf(py) }));
}

const HAN = /\p{Script=Han}/u;
export function isHan(ch: string): boolean {
  return HAN.test(ch);
}

/** Characters after 一 where 一 stays tone 1 (months, counting sequences, reduplicated 一一). */
const YI_NO_SANDHI_NEXT = new Set(['月', '一', '二', '三', '四', '五', '六', '七', '八', '九', '零', '〇']);

function isYiNoSandhi(chars: string[], i: number): boolean {
  return i + 1 >= chars.length || chars[i - 1] === '第' || YI_NO_SANDHI_NEXT.has(chars[i + 1]);
}

/**
 * Tones a learner may pick for each syllable: the written one, and the spoken one where tone sandhi changes it.
 * 不 is bú before a 4th tone; 一 is yí before a 4th or neutral tone and yì before the others; a 3rd tone before
 * another 3rd is said as a 2nd. Words write the spoken tone of 一 and 不 (不对 búduì, 一样 yíyàng), so the citation tone counts too.
 */
export function acceptedTones(hanzi: string, syllables: Syllable[]): Tone[][] {
  const chars = [...hanzi];
  const aligned = chars.length === syllables.length;
  return syllables.map((s, i) => {
    const out = new Set<Tone>([s.tone]);
    const next = syllables[i + 1]?.tone;
    const ch = aligned ? chars[i] : '';
    if (ch === '不' && (s.tone === 4 || s.tone === 2)) {
      out.add(4);
      if (next === 4 && chars[i + 1] !== '一') out.add(2);
    }
    if (ch === '一' && s.tone !== 5 && !isYiNoSandhi(chars, i)) {
      out.add(1);
      if (next !== undefined) out.add(next === 4 || next === 5 ? 2 : 4);
    }
    if (s.tone === 3 && next === 3) out.add(2);
    return [...out].sort();
  });
}

// ---------------------------------------------------------------- typing & IME

const VIET_IME = /[ăâđêôơưảãạẻẽẹỉĩịỏõọủũụýỳỷỹỵằắẳẵặầấẩẫậềếểễệồốổỗộờớởỡợừứửữự]/iu;

/** Detects Vietnamese letters/tone marks that do not exist in Pinyin (e.g. Unikey VNI turning "mi3fan4" into "mỉfãn"). */
export function detectVietnameseIme(input: string): boolean {
  return VIET_IME.test(input.normalize('NFC'));
}

export type PinyinVerdict = 'exact' | 'tone-only' | 'wrong';

export interface SyllableMatch {
  expected: Syllable;
  /** Normalized syllable typed by learner (e.g. "mǐ", "mi"), empty when missing. */
  typed: string;
  /** Tone digit 1–5 typed by learner, or null when no tone was entered. */
  typedTone: Tone | null;
  baseOk: boolean;
  toneOk: boolean;
  status: 'ok' | 'tone' | 'wrong' | 'missing';
}

export interface PinyinMatchResult {
  verdict: PinyinVerdict;
  syllables: SyllableMatch[];
  /** True when learner typed a valid sandhi tone (e.g. ni2hao3 for 你好) instead of written tone. */
  usedSandhi: boolean;
  /** True when Vietnamese IME characters were detected in raw input. */
  imeWarning: boolean;
  /** Extra syllables beyond word.syllables.length, if any. */
  extraCount: number;
}

const PURE_PINYIN = /^[a-zA-ZüÜāáǎàēéěèīíǐìōóǒòūúǔùǖǘǚǜĀÁǍÀĒÉĚÈĪÍǏÌŌÓǑÒŪÚǓÙǕǗǙǛ]+$/;

/** Lowercase base keeping nü/lü distinct from nu/lu, while mapping u:/v → ü and j/q/x/y+ü → u. */
function normBase(s: string): string {
  return parseMarked(s.normalize('NFC').toLowerCase()).base.replace(/u:|v/g, 'ü').replace(/([jqxy])ü/g, '$1u');
}

interface TypedToken {
  base: string;
  tone: Tone | null;
  /** True when a syllable carries >= 2 tone marks or a tone mark conflicting with a tone digit. */
  toneInvalid?: boolean;
  /** Raw typed text preserved for display when tone specification is invalid. */
  raw?: string;
}

function pieceToToken(piece: string, digit: Tone | null, rawDigit?: string): TypedToken {
  const lower = piece.normalize('NFC').toLowerCase();
  const parsed = inspectMarked(lower);
  const markTone: Tone | null = parsed.tone === 5 ? null : parsed.tone;
  const base = parsed.base.replace(/u:|v/g, 'ü').replace(/([jqxy])ü/g, '$1u');
  const toneInvalid = parsed.markCount >= 2 || (markTone !== null && digit !== null && markTone !== digit);
  if (toneInvalid) {
    return { base, tone: null, toneInvalid: true, raw: lower + (rawDigit ?? '') };
  }
  return { base, tone: digit ?? markTone };
}

/** Splits a concatenated chunk along expected syllable bases when it matches them cleanly end-to-end. */
function guidedSplit(body: string, expectedBases: string[], startIdx: number): string[] | null {
  const norm = normBase(body);
  // After NFC and u: → ü, every character maps 1-to-1; guard before slicing raw `body`.
  if (norm.length !== body.length) return null;
  const pieces: string[] = [];
  let pos = 0;
  let ei = startIdx;
  while (pos < norm.length) {
    if (ei >= expectedBases.length) return null;
    const exp = expectedBases[ei];
    if (!exp || !norm.startsWith(exp, pos)) return null;
    pieces.push(body.slice(pos, pos + exp.length));
    pos += exp.length;
    ei++;
  }
  return pieces;
}

/** Reconciles split vs merged erhua between typed tokens and expected bases (e.g. na3r vs nǎr, nar3 vs [nǎ, r]). */
function alignErhuaTokens(tokens: TypedToken[], expectedBases: string[]): TypedToken[] {
  const out: TypedToken[] = [];
  let ti = 0;
  let ei = 0;
  while (ti < tokens.length) {
    const cur = tokens[ti];
    const next = tokens[ti + 1];
    const exp = expectedBases[ei];
    const nextExp = expectedBases[ei + 1];
    if (
      exp &&
      exp.endsWith('r') &&
      exp !== 'er' &&
      next &&
      next.base === 'r' &&
      (next.tone === null || next.tone === 5) &&
      !next.toneInvalid &&
      cur.base + 'r' === exp
    ) {
      out.push({
        base: exp,
        tone: cur.tone,
        ...(cur.toneInvalid ? { toneInvalid: true, raw: (cur.raw ?? cur.base) + 'r' } : {}),
      });
      ti += 2;
      ei += 1;
      continue;
    }
    if (nextExp === 'r' && cur.base.endsWith('r') && cur.base.length > 1 && cur.base !== 'er') {
      out.push({
        base: cur.base.slice(0, -1),
        tone: cur.tone,
        ...(cur.toneInvalid ? { toneInvalid: true, raw: cur.raw } : {}),
      });
      out.push({ base: 'r', tone: null });
      ti += 1;
      ei += 2;
      continue;
    }
    out.push(cur);
    ti += 1;
    ei += 1;
  }
  return out;
}

function tokenizeTyped(cleaned: string, expectedBases: string[]): TypedToken[] {
  const rawChunks: { body: string; digit: Tone | null; rawDigit: string | null }[] = [];
  for (const part of cleaned.split(/[\s'’·-]+/).filter(Boolean)) {
    for (const m of part.matchAll(/([^0-5]*)([0-5])|([^0-5]+)$/g)) {
      if (m[2] !== undefined) {
        const d = Number(m[2]);
        rawChunks.push({ body: m[1], digit: (d === 0 ? 5 : d) as Tone, rawDigit: m[2] });
      } else if (m[3]) {
        rawChunks.push({ body: m[3], digit: null, rawDigit: null });
      }
    }
  }

  const tokens: TypedToken[] = [];
  let expIdx = 0;
  for (const { body, digit, rawDigit } of rawChunks) {
    if (!body) {
      // Stray digit with no syllable letters (e.g. "0", "mi30fan4", "mi34fan4"): keep raw digit as wrong token.
      tokens.push({ base: rawDigit ?? '', tone: null });
      expIdx++;
      continue;
    }
    const pieces =
      guidedSplit(body, expectedBases, expIdx) ??
      (PURE_PINYIN.test(body) ? splitWord(body.replace(/v/g, 'ü').replace(/V/g, 'Ü')) ?? [body] : [body]);

    // In erhua chunks like "nar3" / "dianr3", the trailing digit belongs to the syllable before "r" unless already marked.
    let digitAt = pieces.length - 1;
    if (
      digit !== null &&
      pieces.length >= 2 &&
      pieces[pieces.length - 1].toLowerCase() === 'r' &&
      parseMarked(pieces[pieces.length - 2].toLowerCase()).tone === 5
    ) {
      digitAt = pieces.length - 2;
    }

    for (let i = 0; i < pieces.length; i++) {
      tokens.push(pieceToToken(pieces[i], i === digitAt ? digit : null, i === digitAt ? (rawDigit ?? undefined) : undefined));
    }
    expIdx += pieces.length;
  }

  return alignErhuaTokens(tokens, expectedBases);
}

export function matchPinyin(
  input: string,
  word: Pick<Word, 'hanzi' | 'pinyin' | 'syllables'>,
): PinyinMatchResult {
  const imeWarning = detectVietnameseIme(input);
  // Convert u: → ü before stripping ":" punctuation so "nu:3" / "lu:4" stay intact.
  const cleaned = input
    .normalize('NFC')
    .replace(/u:/gi, 'ü')
    .replace(/[.,!?;:。，！？；：]/g, ' ')
    .trim();

  if (!cleaned) {
    return {
      verdict: 'wrong',
      syllables: word.syllables.map((expected) => ({
        expected,
        typed: '',
        typedTone: null,
        baseOk: false,
        toneOk: false,
        status: 'missing',
      })),
      usedSandhi: false,
      imeWarning,
      extraCount: 0,
    };
  }

  const expectedBases = word.syllables.map((s) => normBase(s.py));
  const tokens = tokenizeTyped(cleaned, expectedBases);
  const allowedList = acceptedTones(word.hanzi, word.syllables);

  let usedSandhi = false;
  const syllables: SyllableMatch[] = word.syllables.map((expected, i) => {
    const tok = tokens[i];
    if (!tok) {
      return { expected, typed: '', typedTone: null, baseOk: false, toneOk: false, status: 'missing' };
    }
    const baseOk = tok.base === expectedBases[i];
    const allowed = allowedList[i] ?? [expected.tone];
    const toneOk = !tok.toneInvalid && (tok.tone === null ? allowed.includes(5) : allowed.includes(tok.tone));
    const status: SyllableMatch['status'] = !baseOk ? 'wrong' : !toneOk ? 'tone' : 'ok';
    if (status === 'ok' && tok.tone !== null && tok.tone !== expected.tone) usedSandhi = true;
    const typed = tok.raw ?? (tok.tone === null ? tok.base : numericToMarked(`${tok.base}${tok.tone}`));
    return { expected, typed, typedTone: tok.tone, baseOk, toneOk, status };
  });

  const extraCount = Math.max(0, tokens.length - word.syllables.length);
  const verdict: PinyinVerdict =
    word.syllables.length === 0 ||
    extraCount > 0 ||
    syllables.some((s) => s.status === 'wrong' || s.status === 'missing')
      ? 'wrong'
      : syllables.some((s) => s.status === 'tone')
        ? 'tone-only'
        : 'exact';

  return { verdict, syllables, usedSandhi, imeWarning, extraCount };
}

// ---------------------------------------------------------------- spoken sandhi & measure phrases

export type SandhiRule = '3-3' | 'bu' | 'yi';

export interface SpokenSyllable extends Syllable {
  writtenTone: Tone;
  rule?: SandhiRule;
}

export interface SpokenToneResult {
  syllables: SpokenSyllable[];
  /** Written pinyin reflecting actual spoken tones, e.g. "ní hǎo". */
  pinyin: string;
  /** True if any syllable carries active sandhi (including 一/不 already written as yí/yì/bú in HSK). */
  changed: boolean;
  /** True if spoken tones differ from the input `syllables` (e.g. 你好 nǐ hǎo → ní hǎo). */
  sandhiDiffersFromWritten: boolean;
  rules: SandhiRule[];
}

function formatSpokenPinyin(syllables: readonly Syllable[]): string {
  let out = '';
  for (const s of syllables) {
    if (out && s.py.toLowerCase() !== 'r') out += ' ';
    out += s.py;
  }
  return out;
}

/** Computes actual spoken tones after 不, 一, and consecutive 3rd-tone sandhi rules. */
export function spokenTones(hanzi: string, syllables: Syllable[]): SpokenToneResult {
  let chars = [...hanzi].filter(isHan);
  if (chars.length === syllables.length + 1 && chars.at(-1) === '儿') {
    chars = chars.slice(0, -1);
  }
  if (chars.length !== syllables.length) {
    const unchanged: SpokenSyllable[] = syllables.map((s) => ({ ...s, writtenTone: s.tone }));
    return {
      syllables: unchanged,
      pinyin: formatSpokenPinyin(unchanged),
      changed: false,
      sandhiDiffersFromWritten: false,
      rules: [],
    };
  }

  const tones: Tone[] = syllables.map((s) => s.tone);
  const rulesByIdx: (SandhiRule | undefined)[] = syllables.map(() => undefined);

  // Step 1: 不 and 一 sandhi.
  for (let i = 0; i < syllables.length; i++) {
    const ch = chars[i];
    const tone = tones[i];
    const next = tones[i + 1];
    if (ch === '不') {
      if (tone === 2 && next === 4 && chars[i + 1] !== '一') {
        rulesByIdx[i] = 'bu';
      } else if (tone === 4 && next === 4 && chars[i + 1] !== '一') {
        tones[i] = 2;
        rulesByIdx[i] = 'bu';
      }
    } else if (ch === '一' && tone !== 5 && !isYiNoSandhi(chars, i)) {
      if (tone === 2 || tone === 4) {
        rulesByIdx[i] = 'yi';
      } else if (tone === 1) {
        tones[i] = next === 4 || next === 5 ? 2 : 4;
        rulesByIdx[i] = 'yi';
      }
    }
  }

  // Step 2: Consecutive 3rd tones (3-3 / 3-3-3 → every 3rd tone followed by a 3rd rises to 2nd).
  const afterStep1 = tones.slice();
  for (let i = 0; i < afterStep1.length - 1; i++) {
    if (afterStep1[i] === 3 && afterStep1[i + 1] === 3) {
      tones[i] = 2;
      rulesByIdx[i] = '3-3';
    }
  }

  const out: SpokenSyllable[] = syllables.map((s, i) => {
    const newTone = tones[i];
    const py = newTone === s.tone ? s.py : numericToMarked(`${parseMarked(s.py).base}${newTone}`);
    const rule = rulesByIdx[i];
    return rule ? { py, tone: newTone, writtenTone: s.tone, rule } : { py, tone: newTone, writtenTone: s.tone };
  });

  const rules: SandhiRule[] = [];
  for (const s of out) if (s.rule && !rules.includes(s.rule)) rules.push(s.rule);

  return {
    syllables: out,
    pinyin: formatSpokenPinyin(out),
    changed: out.some((s) => s.rule !== undefined),
    sandhiDiffersFromWritten: out.some((s) => s.tone !== s.writtenTone),
    rules,
  };
}

export interface MeasurePhrase {
  hanzi: string;
  spoken: SpokenToneResult;
}

/** Builds "一 + measure word + noun" with actual spoken tones (e.g. 一本书 → yì běn shū). */
export function measurePhrase(
  word: Pick<Word, 'hanzi' | 'syllables'>,
  mwWord: Pick<Word, 'hanzi' | 'syllables'>,
): MeasurePhrase {
  const hanzi = `一${mwWord.hanzi}${word.hanzi}`;
  const syllables: Syllable[] = [{ py: 'yī', tone: 1 }, ...mwWord.syllables, ...word.syllables];
  return { hanzi, spoken: spokenTones(hanzi, syllables) };
}
