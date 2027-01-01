<script lang="ts">
  import Icon from '../../lib/ui/Icon.svelte';
  import { HSK_HUE, topicById, topicHue } from '../../lib/data.ts';
  import { progress } from '../../lib/progress.svelte.ts';
  import { TARGET_EXPOSURES } from '../../lib/scheduler.ts';
  import { hskIds, openWord, setHskOpen, settings } from '../../lib/settings.svelte.ts';
  import { HUE_OF } from '../../lib/theme/themes.ts';
  import type { HskLevel, Word } from '../../lib/types.ts';
  import WordRow from '../components/WordRow.svelte';
  import { LESSON_SIZE } from '../deck.ts';

  let { kind, id }: { kind: string; id: string } = $props();

  const info = $derived.by(() => {
    if (kind === 'topic') {
      const t = topicById.get(id);
      return t ? { icon: t.icon, hue: topicHue(t), title: t.title, zh: t.titleZh, ids: t.words, deck: `topic/${t.id}` } : null;
    }
    const ids = /^[1-6]$/.test(id) && +id <= settings.hskOpen ? hskIds(+id as HskLevel) : undefined;
    return ids ? { icon: 'course' as const, hue: HSK_HUE, title: `HSK ${id}`, zh: '', ids, deck: `hsk/${id}` } : null;
  });
  let filter = $state('');
  let unlocking = $state(false);
  let failed = $state(false);
  async function unlock() {
    unlocking = true;
    failed = false;
    try { await setHskOpen(+id); } catch (e) { console.error(e); failed = true; } finally { unlocking = false; }
  }
  const matches = (w: Word) => !filter || w.hanzi.includes(filter) || w.vi.toLowerCase().includes(filter.toLowerCase());
  const toWords = (ids: string[]) => ids.map((i) => openWord(i)).filter((w): w is Word => !!w);
  const list = $derived(toWords(info?.ids ?? []).filter(matches));
  /** HSK only: LESSON_SIZE-id slices in frequency order, the same ones deck.ts serves. */
  const lessons = $derived.by(() => {
    if (kind !== 'hsk' || !info) return [];
    const out = [];
    for (let i = 0; i < info.ids.length; i += LESSON_SIZE) {
      const all = toWords(info.ids.slice(i, i + LESSON_SIZE));
      const learned = all.filter((w) => { const e = progress.exposure[w.id]; return e && (e.k || e.n >= TARGET_EXPOSURES); }).length;
      out.push({ n: i / LESSON_SIZE + 1, all, shown: all.filter(matches), learned });
    }
    return out;
  });
</script>

<div class="page">
  {#if info}
    <h1><Icon name={info.icon} hue={info.hue} /> {info.title}{#if info.zh} <span class="han zh">{info.zh}</span>{/if}</h1>
    <div class="actions">
      <a class="btn primary" href="#/quiz/meaning/{info.deck}"><Icon name="quiz-meaning" /> Đoán nghĩa</a>
      <a class="btn" href="#/write/{info.deck}"><Icon name="write" hue={HUE_OF.write} /> Viết theo nét</a>
      <a class="btn" href="#/tones/{info.deck}"><Icon name="tones" hue={HUE_OF.tones} /> Thanh điệu</a>
      <a class="btn" href="#/build/order/{info.deck}"><Icon name="build" hue={HUE_OF.build} /> Ghép câu</a>
      <input type="search" aria-label="Lọc từ" placeholder="Lọc trong {list.length} từ…" bind:value={filter} />
    </div>
    {#if kind === 'hsk'}
      <div class="lessons">
        {#each lessons.filter((l) => l.shown.length) as l (l.n)}
          <details class="card list lesson" open={!!filter}>
            <summary class="line"><b>Bài {l.n}</b><span class="muted small num">{l.learned}/{l.all.length} từ đã quen</span><span class="progress" aria-hidden="true"><i style:--p={l.learned / l.all.length}></i></span><span class="fold"><Icon name="ui-down" /></span></summary>
            <div class="row lesson-actions">
              <a class="btn" href="#/quiz/meaning/{info.deck}/{l.n}"><Icon name="quiz-meaning" hue={HUE_OF.meaning} /> Đoán nghĩa</a>
              <a class="btn" href="#/write/{info.deck}/{l.n}"><Icon name="write" hue={HUE_OF.write} /> Viết theo nét</a>
            </div>
            {#each l.shown as w (w.id)}<WordRow word={w} />{/each}
          </details>
        {/each}
      </div>
    {:else}
      <div class="card list">
        {#each list as w (w.id)}<WordRow word={w} />{/each}
      </div>
    {/if}
  {:else if kind === 'hsk' && /^[4-6]$/.test(id)}
    <p class="empty">HSK {id} đang khoá.<br />Mở khoá ở trang <a href="#/topics">Chủ đề</a>.</p>
    <div class="row unlock">
      <button class="btn primary" disabled={unlocking} onclick={unlock}>{unlocking ? 'Đang tải…' : `Mở khoá HSK 1–${id}`}</button>
    </div>
    {#if failed}<p class="small bad failed">Không mở khoá được. Hãy thử lại.</p>{/if}
  {:else}
    <p class="empty">Không tìm thấy chủ đề này.</p>
  {/if}
</div>

<style>
  .zh { color: var(--text-2); font-size: 20px; }
  /* Four buttons and the filter on one line, or two even columns with the filter under them. */
  .actions { display: flex; gap: var(--s2); margin: var(--s4) 0; }
  .actions input { flex: 1; min-width: 0; margin-left: var(--s2); }
  @container page (width < 800px) {
    .actions { display: grid; grid-template-columns: repeat(4, minmax(0, 1fr)); }
    .actions .btn { padding-inline: var(--s2); }
    .actions input { grid-column: 1 / -1; margin-left: 0; }
  }
  @container page (width < 600px) { .actions { grid-template-columns: repeat(2, minmax(0, 1fr)); } }
  .lessons { display: flex; flex-direction: column; gap: var(--s2); }
  /* Fixed columns, so the counts, bars and arrows of all lessons line up. */
  .lesson summary { display: grid; grid-template-columns: 64px 112px minmax(0, 1fr) 20px; align-items: center; gap: var(--s3); height: 40px; padding: 0 var(--s3); border-radius: var(--r-control); list-style: none; cursor: pointer; transition: background var(--fade) linear; }
  .lesson summary::-webkit-details-marker { display: none; }
  .lesson summary:hover { background: color-mix(in srgb, var(--primary) 8%, transparent); }
  .fold { display: grid; color: var(--text-2); transition: transform var(--move) var(--ease-move); }
  .lesson[open] .fold { transform: scaleY(-1); }
  .lesson-actions { padding: var(--s1) var(--s3) var(--s2); }
  .unlock { justify-content: center; margin-top: var(--s4); }
  .page .failed { margin-top: var(--s2); text-align: center; }
</style>
