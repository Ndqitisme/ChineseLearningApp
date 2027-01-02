<script lang="ts">
  import { untrack } from 'svelte';
  import Icon from '../../lib/ui/Icon.svelte';
  import Pinyin from '../../lib/ui/Pinyin.svelte';
  import { HSK_HUE, topics, words } from '../../lib/data.ts';
  import { searchKey } from '../../lib/pinyin.ts';
  import { progress } from '../../lib/progress.svelte.ts';
  import { hskLevel, isOpenAnyEdition, openWordAnyEdition, settings } from '../../lib/settings.svelte.ts';
  import { HUE_OF, hueVar } from '../../lib/theme/themes.ts';
  import type { Word } from '../../lib/types.ts';
  import WordRow from '../components/WordRow.svelte';
  import { getPage } from '../workspace.svelte.ts';

  const SAMPLES = ['米饭', 'mifan', 'cơm', 'học sinh'] as const;

  let { query = '' }: { query?: string } = $props();
  let q = $state(untrack(() => query));
  let searchEl = $state<HTMLInputElement>();
  const page = getPage();

  // The query lives in the address, so Back from a word page brings the results back.
  $effect(() => {
    const term = q.trim();
    untrack(() => page.tab.rename(term ? `/search/${encodeURIComponent(term)}` : '/search'));
  });

  /** Only where the keyboard already is: a search opened behind another tab leaves the focus alone. */
  const focusInFront = (el: HTMLInputElement) => untrack(() => { if (page.keys) el.focus({ preventScroll: true }); });

  const fold = (s: string) => s.toLowerCase().normalize('NFD').replace(/[\u0300-\u036f]/g, '').replace(/đ/g, 'd');
  // Rebuilds only when unlocked HSK levels change; avoids folding thousands of entries per keystroke.
  const index = $derived.by(() => {
    void settings.hskOpen;
    return words
      .filter(isOpenAnyEdition)
      .map((w) => ({ w, py: searchKey(w.pinyin), vi: fold(w.vi + ' ' + (w.viFull ?? '')), hv: fold(w.hanviet ?? '') }));
  });

  const results = $derived.by(() => {
    const term = q.trim();
    if (!term) return [];
    if (/\p{Script=Han}/u.test(term)) return index.filter((e) => e.w.hanzi.includes(term)).map((e) => e.w).slice(0, 100);
    const key = searchKey(term);
    const f = fold(term);
    const scored: { w: Word; s: number }[] = [];
    for (const e of index) {
      let s = 0;
      if (e.py === key) s = 100;
      else if (e.py.startsWith(key)) s = 60;
      if (e.hv === f) s = Math.max(s, 90);
      else if (e.hv.startsWith(f)) s = Math.max(s, 40);
      const at = e.vi.indexOf(f);
      if (at === 0) s = Math.max(s, 70);
      else if (at > 0) s = Math.max(s, 30);
      if (s) scored.push({ w: e.w, s: s - (hskLevel(e.w) ?? 4) });
    }
    return scored.sort((a, b) => b.s - a.s).slice(0, 100).map((r) => r.w);
  });

  const recent = $derived(
    Object.entries(progress.exposure)
      .filter(([, e]) => e.n > 0)
      .sort((a, b) => b[1].t - a[1].t)
      .slice(0, 5)
      .map(([id]) => openWordAnyEdition(id))
      .filter((w): w is Word => !!w),
  );
  const openLevels = $derived(Array.from({ length: settings.hskOpen }, (_, i) => i + 1));

  function onSearchKey(e: KeyboardEvent) {
    if (e.key === 'Escape' && q) {
      e.preventDefault();
      q = '';
    }
  }
  function clearQuery() {
    q = '';
    searchEl?.focus({ preventScroll: true });
  }
</script>

<div class="page reading">
  <h1><Icon name="nav-search" hue={HUE_OF.search} /> Tra cứu</h1>
  <p class="lead">Gõ chữ Hán, pinyin (có hoặc không dấu, ví dụ “mifan”), nghĩa tiếng Việt hoặc âm Hán&nbsp;Việt.</p>

  <div class="search-wrap">
    <span class="search-icon" aria-hidden="true"><Icon name="nav-search" /></span>
    <input
      bind:this={searchEl}
      class="search"
      type="search"
      aria-label="Tra cứu"
      placeholder="Ví dụ: 米饭, mifan, cơm"
      bind:value={q}
      onkeydown={onSearchKey}
      {@attach focusInFront}
    />
  </div>

  {#if q.trim()}
    <p class="muted found num">{results.length} kết quả{results.length === 100 ? ' (hiện 100 kết quả đầu)' : ''}</p>
    {#if results.length}
      <div class="card list">{#each results as w (w.id)}<WordRow word={w} showTopic />{/each}</div>
    {:else}
      <p class="empty">Không tìm thấy.<br />Bộ từ hiện có {index.length} từ (HSK 1–{settings.hskOpen} và {topics.length} chủ đề).</p>
      <div class="row empty-actions">
        <button type="button" class="btn" onclick={clearQuery}>Xoá từ khoá</button>
      </div>
    {/if}
  {:else}
    <div class="phi-split discover">
      <section class="card discover-recent">
        <h2 class="subhead">Từ vừa gặp gần đây</h2>
        {#if recent.length}
          <div class="recent-list" data-has-pinyin>
            {#each recent as w (w.id)}
              <a class="line recent-item" href="#/word/{encodeURIComponent(w.id)}">
                <span class="han hz">{w.hanzi}</span>
                <span class="mid">
                  <span class="py"><Pinyin text={w.pinyin} syllables={w.syllables} /></span>
                  <span class="vi">{w.vi}</span>
                </span>
              </a>
            {/each}
          </div>
        {:else}
          <p class="muted small hint">Chưa có từ vừa gặp.<br />Từ bạn xem trên bảng gợi ý hoặc bài luyện sẽ hiện ở đây.</p>
          <div class="row hint-action">
            <a class="btn" href="#/topics"><Icon name="nav-topics" hue={HUE_OF.topics} /> Khám phá chủ đề</a>
          </div>
        {/if}
      </section>

      <section class="card discover-quick">
        <h2 class="subhead">Ví dụ tra nhanh</h2>
        <div class="chips">
          {#each SAMPLES as s (s)}
            <button type="button" class="chip sample" onclick={() => (q = s)}>{s}</button>
          {/each}
        </div>
        <h2 class="subhead next-head">Lối vào nhanh</h2>
        <div class="chips">
          {#each openLevels as l (l)}
            <a class="chip hued" href="#/hsk/{l}" style:--h={hueVar(HSK_HUE)}>HSK {l}</a>
          {/each}
          <a class="chip hued" href="#/topics" style:--h={hueVar(HUE_OF.topics)}>Tất cả chủ đề</a>
        </div>
      </section>
    </div>
  {/if}
</div>

<style>
  .search-wrap { position: relative; width: 100%; }
  .search-icon { position: absolute; left: var(--s4); top: 50%; transform: translateY(-50%); display: grid; color: var(--text-2); pointer-events: none; }
  .search { display: block; width: 100%; height: 48px; padding: 0 var(--s4) 0 var(--s12); border-radius: var(--radius); font-size: var(--fs-md); line-height: var(--lh-md); }
  .page .found { margin: var(--s4) 0 var(--s2); }
  .empty-actions { justify-content: center; margin-top: var(--s3); }

  .discover { margin-top: var(--s5); }
  .subhead { font-size: var(--fs-md); line-height: var(--lh-md); font-weight: var(--fw-strong); color: var(--text); margin: 0 0 var(--s3); }
  .next-head { margin-top: var(--s5); }
  .recent-list { display: flex; flex-direction: column; margin: calc(-1 * var(--s1)) calc(-1 * var(--s2)); }
  .recent-item {
    display: grid; grid-template-columns: 96px minmax(0, 1fr); align-items: center; gap: var(--s3);
    min-height: 48px; padding: var(--s1) var(--s2); border-radius: var(--r-control);
    color: var(--text); text-decoration: none;
    transition: background var(--fade) var(--ease-out), transform var(--press) var(--ease-out);
  }
  .recent-item:hover { background: color-mix(in srgb, var(--primary) 8%, transparent); }
  .recent-item:active { background: color-mix(in srgb, var(--primary) 14%, transparent); transform: scale(.995); }
  .recent-item .hz { font-size: 24px; line-height: 32px; white-space: nowrap; }
  .recent-item .mid { display: flex; flex-direction: column; min-width: 0; }
  .recent-item .py { font-size: var(--fs-sm); line-height: var(--lh-sm); }
  .recent-item .vi { font-size: var(--fs-sm); line-height: var(--lh-sm); font-weight: var(--fw-strong); white-space: nowrap; overflow: hidden; text-overflow: ellipsis; }
  .hint { margin-bottom: var(--s3); }
  .hint-action { justify-content: flex-start; }
  .chips { display: flex; flex-wrap: wrap; gap: var(--s2); }
  .sample { cursor: pointer; color: var(--text); transition: background var(--fade) var(--ease-out), transform var(--press) var(--ease-out); }
  .sample:hover { background: color-mix(in srgb, var(--primary) 14%, var(--surface-2)); }
  .sample:active { transform: scale(.96); }
</style>
