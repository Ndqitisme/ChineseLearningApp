import { readFileSync } from 'node:fs';
import { describe, expect, it } from 'vitest';
import core from '../generated/dataset.json';
import hsk4 from '../generated/hsk4.json';
import hsk5 from '../generated/hsk5.json';
import hsk6 from '../generated/hsk6.json';
import { dataset, loadLevels, MAX_WORD_LEN, wordByHanzi, wordById, words } from './data.ts';
import type { Dataset, LevelPack, Word } from './types.ts';

const coreSet = core as unknown as Dataset;
const packs = [hsk4, hsk5, hsk6] as unknown as LevelPack[];
const coreById = new Map(coreSet.words.map((w) => [w.id, w]));
const allById = new Map([...coreById, ...packs.flatMap((p) => p.words.map((w) => [w.id, w] as const))]);
/** A word ships in the pack of its lowest level across the two editions. */
const minLevel = (w: Word) => Math.min(w.hsk ?? 9, w.hsk2025 ?? 9);
const verdicts = new Set(
  readFileSync('data/hanviet/word-verdicts.tsv', 'utf8').split(/\r?\n/).slice(1).map((l) => l.split('\t')[0]),
);

describe('HSK 4–6 packs', () => {
  it('never repeat an id from the core or another pack', () => {
    const seen = new Set(coreById.keys());
    for (const p of packs) for (const w of p.words) {
      expect(seen.has(w.id), `${w.id} (HSK ${p.level})`).toBe(false);
      seen.add(w.id);
    }
  });

  it('give every word pinyin, a Vietnamese meaning and a Hán Việt verdict', () => {
    for (const p of packs) for (const w of p.words) {
      expect(w.pinyin && w.syllables.length, w.id).toBeTruthy();
      expect(w.vi, w.id).toBeTruthy();
      expect(verdicts.has(w.hanzi), w.id).toBe(true);
      expect(minLevel(w), w.id).toBe(p.level);
    }
  });

  it('list every level id of both editions in frequency order, each resolving to a word of that level', () => {
    for (const p of packs) {
      for (const [ids, levelOf] of [[p.ids, (w?: Word) => w?.hsk], [p.ids2025, (w?: Word) => w?.hsk2025]] as const) {
        const freqs = ids.map((id) => {
          const w = allById.get(id);
          expect(levelOf(w), `${id} (HSK ${p.level})`).toBe(p.level);
          return w?.freq ?? 1e9;
        });
        expect(freqs).toEqual([...freqs].sort((a, b) => a - b));
      }
      // Loading packs up to n gives every word either edition lists at level n or below.
      for (const id of [...p.ids, ...p.ids2025]) {
        const w = allById.get(id)!;
        expect(coreById.has(id) || minLevel(w) <= p.level, id).toBe(true);
      }
    }
  });

  it('keep HSK 1–3 of both editions in the core', () => {
    for (const levels of [coreSet.hsk, coreSet.hsk2025])
      for (const level of ['1', '2', '3'] as const) for (const id of levels[level]) expect(coreById.has(id), id).toBe(true);
  });

  it('keep topic words in the core', () => {
    for (const p of packs) for (const w of p.words) expect(w.topics, w.id).toEqual([]);
    const topicIds = new Set(coreSet.topics.flatMap((t) => t.words));
    for (const id of topicIds) expect(coreById.has(id), id).toBe(true);
  });
});

describe('loadLevels', () => {
  it('merges packs once, however often it is called', async () => {
    const coreCount = words.length;
    await Promise.all([loadLevels(5), loadLevels(6)]);
    await loadLevels(6);
    await loadLevels(4);
    const total = coreCount + packs.reduce((n, p) => n + p.words.length, 0);
    expect(words.length).toBe(total);
    expect(new Set(words.map((w) => w.id)).size).toBe(total);
    expect(wordById.size).toBe(total);
    for (const p of packs) {
      expect(dataset.hsk[p.level]).toEqual(p.ids);
      expect(dataset.hsk2025[p.level]).toEqual(p.ids2025);
      for (const id of p.ids) expect(wordById.has(id), id).toBe(true);
      for (const w of p.words) expect(wordByHanzi.has(w.hanzi), w.hanzi).toBe(true);
    }
    expect(MAX_WORD_LEN).toBe(Math.max(...words.map((w) => [...w.hanzi].length)));
    expect(words.slice(coreCount).map(minLevel)).toEqual(packs.flatMap((p) => p.words.map(() => p.level)));
  });
});

const readTsvRows = (path: string) =>
  readFileSync(path, 'utf8').split(/\r?\n/).slice(1).filter((l) => l.trim() && !l.startsWith('#')).map((l) => l.split('\t'));

describe('false friends, measure words, topics and QA', () => {
  it('attaches valid Word.trap entries to core and packs and never pairs trap with hanviet', () => {
    const tsvRows = readTsvRows('data/hanviet/false-friends.tsv');
    const trapped = [...allById.values()].filter((w) => w.trap);
    expect(trapped.length).toBe(tsvRows.length);
    expect(trapped.some((w) => coreById.has(w.id))).toBe(true);
    expect(trapped.some((w) => !coreById.has(w.id))).toBe(true);
    for (const w of trapped) {
      expect(w.hanviet, `${w.id} must not have both hanviet and trap`).toBeUndefined();
      expect(w.trap!.vi.trim(), w.id).toBeTruthy();
      expect(w.trap!.hv?.trim(), w.id).toBeTruthy();
      expect(w.trap!.real?.trim(), w.id).toBeTruthy();
      expect(w.trap!.note?.trim(), w.id).toBeTruthy();
    }
  });

  it('attaches valid Word.mw entries across the dataset and keeps every core mw inside core', () => {
    const tsvRows = readTsvRows('data/measure-words.tsv');
    const withMw = [...allById.values()].filter((w) => w.mw);
    expect(withMw.length).toBe(tsvRows.length);
    expect(withMw.some((w) => coreById.has(w.id))).toBe(true);
    expect(withMw.some((w) => !coreById.has(w.id))).toBe(true);
    for (const w of withMw) {
      expect([...w.mw!].length, w.id).toBe(1);
      expect(allById.has(w.mw!), `${w.id} → mw "${w.mw}" must exist in dataset`).toBe(true);
    }
    for (const w of coreSet.words) {
      if (w.mw) expect(coreById.has(w.mw), `core word ${w.id} → mw "${w.mw}" must be in core`).toBe(true);
    }
  });

  it('covers all 32 topics with >= 2 QA items each and gives every topic word an example', () => {
    expect(coreSet.topics.length).toBe(32);
    const qaCount = new Map<string, number>();
    for (const q of coreSet.qa) qaCount.set(q.topic, (qaCount.get(q.topic) ?? 0) + 1);
    for (const t of coreSet.topics) {
      expect(new Set(t.words).size, `${t.id} has duplicate words`).toBe(t.words.length);
      expect(qaCount.get(t.id) ?? 0, `${t.id} needs >= 2 QA items`).toBeGreaterThanOrEqual(2);
      for (const id of t.words) {
        const w = coreById.get(id);
        expect(w, `${t.id}: missing word ${id}`).toBeDefined();
        expect(w!.ex?.zh?.trim() && w!.ex?.py?.trim() && w!.ex?.vi?.trim(), `${t.id}: ${id} missing ex`).toBeTruthy();
      }
    }
  });
});
