<script lang="ts">
  import { tick } from 'svelte';
  import Icon from '../../lib/ui/Icon.svelte';
  import Phrases from '../../lib/ui/Phrases.svelte';
  import Segmented from '../../lib/ui/Segmented.svelte';
  import { GROUPS, HSK_HUE, topics } from '../../lib/data.ts';
  import { progress } from '../../lib/progress.svelte.ts';
  import { TARGET_EXPOSURES } from '../../lib/scheduler.ts';
  import { hskIds, setHskOpen, settings, startup, updateSettings } from '../../lib/settings.svelte.ts';
  import { HUE_OF, hueVar } from '../../lib/theme/themes.ts';
  import type { HskEdition } from '../../lib/types.ts';
  import { LESSON_SIZE } from '../deck.ts';

  const LEVELS = [1, 2, 3, 4, 5, 6] as const;
  const EDITIONS: HskEdition[] = [2025, 2021];
  const FILTERS = [
    { value: 'all', label: 'Tất cả' },
    { value: 'on', label: 'Đang nhắc' },
  ] as const;

  let pageEl = $state<HTMLElement>();
  let filterMode = $state<'all' | 'on'>('all');
  /** Level whose pack is loading; 0 when idle. */
  let unlocking = $state(0);
  let failed = $state(false);

  const visibleGroups = $derived(
    GROUPS.map((g) => ({
      ...g,
      items: topics.filter((t) => t.group === g.id && (filterMode === 'all' || settings.topics.includes(t.id))),
    })).filter((g) => g.items.length > 0),
  );
  const visibleLevels = $derived(
    filterMode === 'all'
      ? [...LEVELS]
      : LEVELS.filter((level) => level <= settings.hskOpen && settings.hsk.includes(level)),
  );
  const hasAnyVisible = $derived(visibleGroups.length > 0 || visibleLevels.length > 0);

  /** Familiar words out of `ids`, and whether any of them was studied at all (shown, marked or reviewed). */
  function progressOf(ids: string[]) {
    let done = 0;
    let started = false;
    for (const id of ids) {
      const e = progress.exposure[id];
      if (e && (e.k || e.n >= TARGET_EXPOSURES)) done++;
      started ||= !!(e && (e.n > 0 || e.k)) || !!progress.srs[id];
    }
    return { done, total: ids.length, started };
  }
  function toggleTopic(id: string) {
    const on = settings.topics.includes(id);
    updateSettings({ topics: on ? settings.topics.filter((t) => t !== id) : [...settings.topics, id] });
  }
  function toggleHsk(level: number) {
    const on = settings.hsk.includes(level);
    updateSettings({ hsk: on ? settings.hsk.filter((l) => l !== level) : [...settings.hsk, level].sort() });
  }
  /** Unlocking is cumulative, so say which lower levels come along. */
  function alsoOpens(level: number) {
    const from = settings.hskOpen + 1;
    if (level === from) return 'Cấp tiếp theo';
    return `Mở kèm HSK ${level - 1 === from ? from : `${from}–${level - 1}`}`;
  }
  async function unlock(level: number) {
    unlocking = level;
    failed = false;
    try { await setHskOpen(level); } catch (e) { console.error(e); failed = true; } finally { unlocking = 0; }
  }
  async function jumpTo(sectionId: string) {
    if (filterMode === 'on' && !pageEl?.querySelector(`#${sectionId}`)) {
      filterMode = 'all';
      await tick();
    }
    const reduced = matchMedia('(prefers-reduced-motion: reduce)').matches;
    pageEl?.querySelector(`#${sectionId}`)?.scrollIntoView({ behavior: reduced ? 'auto' : 'smooth', block: 'start' });
  }
</script>

<div class="page" bind:this={pageEl}>
  <h1><Icon name="nav-topics" hue={HUE_OF.topics} /> Chủ đề</h1>
  <p class="lead">Bật <Icon name="bell" label="chuông" /> để bảng gợi ý nhắc từ của chủ đề hoặc cấp đó.<br />Đang bật {settings.topics.length} chủ đề và {settings.hsk.length} cấp HSK.</p>

  <div class="phi-split topics-bar">
    <div class="jump-bar" role="navigation" aria-label="Nhảy tới nhóm chủ đề">
      {#each GROUPS as g (g.id)}
        <button type="button" class="btn jump" onclick={() => jumpTo(`group-${g.id}`)}>
          <Icon name={g.icon} hue={g.hue} /> {g.title}
        </button>
      {/each}
      <button type="button" class="btn jump" onclick={() => jumpTo('group-hsk')}>
        <Icon name="books" hue={HSK_HUE} /> HSK 3.0
      </button>
    </div>
    <div class="filter-col">
      <Segmented label="Lọc chủ đề" value={filterMode} options={FILTERS} onchange={(v) => (filterMode = v)} />
    </div>
  </div>

  {#snippet status(p: ReturnType<typeof progressOf>)}
    <span class="status">
      <span class="progress"><i style:--p={p.total ? p.done / p.total : 0}></i></span>
      <span class="caption num" class:full={p.total && p.done === p.total}>{p.total && p.done === p.total ? 'Đã quen hết' : p.started ? `${p.done}/${p.total} từ đã quen` : 'Chưa học'}</span>
    </span>
  {/snippet}

  {#if !hasAnyVisible}
    <div class="card done empty">
      <span class="big"><Icon name="bell" /></span>
      <b class="title">Chưa có mục nào đang nhắc</b>
      <p class="muted">Bấm <Icon name="bell" label="chuông" /> trên thẻ chủ đề hoặc cấp HSK để bảng gợi ý nhắc từ hằng ngày.</p>
      <div class="row">
        <button type="button" class="btn primary" onclick={() => (filterMode = 'all')}>Xem tất cả</button>
      </div>
    </div>
  {:else}
    {#each visibleGroups as g (g.id)}
      <h2 class="section-title" id="group-{g.id}"><Icon name={g.icon} hue={g.hue} /> {g.title}</h2>
      <div class="grid">
        {#each g.items as t (t.id)}
          {@const on = settings.topics.includes(t.id)}
          <div class="card tap topic" class:on style:--h={hueVar(g.hue)}>
            <a href="#/topic/{t.id}" class="body">
              <span class="disc"><Icon name={t.icon} /></span>
              <span class="text"><b class="title"><Phrases text={t.title} /></b><span class="han zh">{t.titleZh}</span></span>
              {@render status(progressOf(t.words))}
            </a>
            <button type="button" class="bell" class:on aria-pressed={on} onclick={() => toggleTopic(t.id)}
              title={on ? 'Tiểu Mai đang nhắc chủ đề này' : 'Cho Tiểu Mai nhắc chủ đề này'} aria-label="Nhắc chủ đề {t.title}"><Icon name="bell" /></button>
          </div>
        {/each}
      </div>
    {/each}

    {#if visibleLevels.length > 0}
      <h2 class="section-title" id="group-hsk"><Icon name="books" hue={HSK_HUE} /> Khoá học theo cấp HSK 3.0</h2>
      <div class="row wrap edition">
        <Segmented label="Bộ từ" value={settings.hskEdition} options={EDITIONS.map((e) => ({ value: e, label: `Bản ${e}` }))} onchange={(e) => updateSettings({ hskEdition: e })} />
        <a class="small" href="#/settings/hsk">Khác nhau thế nào?</a>
      </div>
      <div class="grid">
        {#each visibleLevels as level (level)}
          {#if level <= settings.hskOpen}
            {@const ids = hskIds(level) ?? []}
            {@const on = settings.hsk.includes(level)}
            <div class="card tap topic" class:on style:--h={hueVar(HSK_HUE)}>
              <a href="#/hsk/{level}" class="body">
                <span class="disc"><Icon name="course" /></span>
                <span class="text"><b class="title">HSK {level}</b><span class="muted"><span class="count">{ids.length} từ</span>, {Math.ceil(ids.length / LESSON_SIZE)} bài</span></span>
                {@render status(progressOf(ids))}
              </a>
              <button type="button" class="bell" class:on aria-pressed={on} onclick={() => toggleHsk(level)}
                title={on ? 'Tiểu Mai đang nhắc cấp này' : 'Cho Tiểu Mai nhắc cấp này'} aria-label="Nhắc HSK {level}"><Icon name="bell" /></button>
            </div>
          {:else}
            <div class="card topic locked" style:--h="var(--text-2)">
              <div class="body">
                <span class="disc"><Icon name="lock" /></span>
                <span class="text"><b class="title">HSK {level}</b><span class="muted small">{alsoOpens(level)}</span></span>
                <span class="status"><span class="progress"><i style:--p={0}></i></span><span class="caption">Đang khoá</span></span>
              </div>
              <button type="button" class="btn" disabled={!!unlocking} onclick={() => unlock(level)}>
                <span class="labels" data-wide="Đang tải…"><span>{unlocking === level ? 'Đang tải…' : 'Mở khoá'}</span></span>
              </button>
            </div>
          {/if}
        {/each}
      </div>
      {#if filterMode === 'all' && settings.hskOpen < 6}
        <p class="muted small note unlock-note">Có thể khoá lại các cấp đã mở trong <a href="#/settings/hsk">Cài đặt</a>.<br />Tiến độ ôn tập vẫn được giữ.</p>
      {/if}
      {#if failed}<p class="small bad note">Không mở khoá được.<br />Thử lại sau.</p>
      {:else if startup.failedLevel > settings.hskOpen}<p class="small bad note">Không đọc được dữ liệu HSK {startup.failedLevel} khi khởi động nên cấp này đã bị khoá.<br />Mở khoá lại để thử.</p>{/if}
    {/if}
  {/if}
</div>

<style>
  .topics-bar { margin-bottom: var(--s6); }
  .topics-bar + .section-title { margin-top: 0; }
  .jump-bar { display: flex; flex-wrap: wrap; align-items: center; gap: var(--s2); }
  .jump { padding-inline: var(--s3); }
  .filter-col { display: flex; justify-content: flex-end; align-items: center; }
  @container page (width < 760px) {
    .filter-col { justify-content: flex-start; }
  }
  .edition { gap: var(--s2) var(--s3); margin-bottom: var(--s3); }
  /* In filtered mode an odd group still ends on a full row. */
  .grid > .topic:last-child:nth-child(odd) { grid-column: 1 / -1; }
  /* The link fills the card, so its padding is the card's; the bell lies over it, level with the first line. */
  .topic { --pad: var(--s5); position: relative; padding: 0; }
  @container page (width < 760px) { .topic { --pad: var(--s4); } .topic .title { font-size: var(--fs-sm); } }
  .body { display: grid; grid-template-columns: 40px minmax(0, 1fr); gap: var(--s4) var(--s3); height: 100%; align-content: space-between; padding: var(--pad); border-radius: var(--radius); color: var(--text); text-decoration: none; }
  .text { display: flex; flex-direction: column; justify-content: center; min-height: 40px; padding-right: 44px; }
  .locked .text { padding-right: 112px; }
  .title { line-height: 20px; }
  .text .muted, .zh { font-size: var(--fs-sm); line-height: var(--lh-sm); }
  .zh { color: var(--text-2); font-size: var(--fs-md); }
  .status { grid-column: 1 / -1; display: flex; align-items: center; gap: var(--s3); color: var(--text-2); }
  .status .progress { flex: 1; }
  /* One width for every caption, so all the bars end on one line. */
  .caption { flex: none; width: 116px; font-size: var(--fs-xs); line-height: var(--lh-xs); text-align: right; }
  .status .full { color: var(--good); font-weight: var(--fw-strong); }
  .bell, .locked .btn { position: absolute; top: calc(var(--pad) + 2px); right: var(--pad); }
  .bell {
    display: grid; place-items: center; width: var(--control); height: var(--control); padding: 0; border: 0;
    border-radius: var(--r-control); background: transparent; color: var(--text-2); box-shadow: inset 0 0 0 1px var(--border);
    transition: background var(--quick) var(--ease-out), color var(--quick) var(--ease-out), transform var(--quick) var(--ease-spring);
  }
  .bell:hover { background: color-mix(in srgb, var(--h) 12%, var(--surface)); color: color-mix(in srgb, var(--h) 75%, var(--text)); }
  .bell:active { transform: scale(.92); transition-duration: var(--press); }
  .bell.on { background: var(--h); color: var(--surface); box-shadow: none; }
  .bell.on:hover { background: color-mix(in srgb, var(--h) 88%, var(--text)); }
  /* On: the card takes its group's colour, as a tint and as a ring, so the state does not rest on a small hue change. */
  .topic.on { background: color-mix(in srgb, var(--h) 8%, var(--surface)); box-shadow: inset 0 0 0 2px var(--h), var(--elev-1); }
  .topic.on:hover:not(:disabled) { box-shadow: inset 0 0 0 2px var(--h), var(--elev-2); }
  .topic.on :is(.muted, .zh, .status) { color: color-mix(in srgb, var(--text-2) 70%, var(--text)); }
  .topic.on .disc { background: color-mix(in srgb, var(--h) 20%, var(--surface)); }
  .empty .title { color: var(--text); }
  .page .note { margin-top: var(--s3); }
</style>
