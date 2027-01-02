<script lang="ts">
  import Icon from '../../lib/ui/Icon.svelte';
  import { progress } from '../../lib/progress.svelte.ts';
  import { openWordAnyEdition } from '../../lib/settings.svelte.ts';
  import { HUE_OF } from '../../lib/theme/themes.ts';
  import type { Word } from '../../lib/types.ts';
  import WordRow from '../components/WordRow.svelte';

  let filter = $state('');

  const starred = $derived(
    Object.entries(progress.exposure)
      .filter(([, e]) => e.s)
      .map(([id]) => openWordAnyEdition(id))
      .filter((w): w is Word => !!w),
  );
  const trimmed = $derived(filter.trim());
  const filtered = $derived.by(() => {
    if (!trimmed) return starred;
    const lower = trimmed.toLowerCase();
    return starred.filter(
      (w) => w.hanzi.includes(trimmed) || w.vi.toLowerCase().includes(lower) || (w.hanviet ?? '').toLowerCase().includes(lower),
    );
  });

  function onFilterKey(e: KeyboardEvent) {
    if (e.key === 'Escape' && filter) {
      e.preventDefault();
      filter = '';
    }
  }
</script>

<div class="page reading">
  <h1><Icon name="nav-notebook" hue={HUE_OF.notebook} /> Sổ tay</h1>
  <p class="lead">Các từ đã lưu để luyện riêng.</p>

  {#if starred.length}
    <div class="actions phi-split">
      <div class="practice-btns">
        <a class="btn primary" href="#/quiz/meaning/starred"><Icon name="quiz-meaning" /> Đoán nghĩa</a>
        <a class="btn" href="#/quiz/type/starred"><Icon name="quiz-type" hue={HUE_OF.type} /> Gõ Pinyin</a>
        <a class="btn" href="#/sprint/starred"><Icon name="sprint" hue={HUE_OF.sprint} /> Ghép nhanh</a>
        <a class="btn" href="#/write/starred"><Icon name="write" hue={HUE_OF.write} /> Viết</a>
      </div>
      <div class="filter-box">
        <input type="search" aria-label="Lọc sổ tay" placeholder="Lọc trong {starred.length} từ…" bind:value={filter} onkeydown={onFilterKey} />
      </div>
    </div>

    {#if filtered.length}
      <div class="card list">{#each filtered as w (w.id)}<WordRow word={w} />{/each}</div>
    {:else}
      <div class="empty filter-empty">
        <p>Không có từ khớp “{trimmed}”.</p>
        <div class="row center">
          <button type="button" class="btn" onclick={() => (filter = '')}>Xoá bộ lọc</button>
        </div>
      </div>
    {/if}
  {:else}
    <div class="card done empty">
      <span class="big"><Icon name="nav-notebook" /></span>
      <b class="title">Chưa có từ nào trong sổ tay</b>
      <p class="muted">Bấm <Icon name="nav-notebook" label="Lưu vào sổ tay" /> trên bảng gợi ý hoặc trong trang từ để lưu các từ muốn luyện riêng.</p>
      <div class="row">
        <a class="btn primary" href="#/topics"><Icon name="nav-topics" /> Khám phá chủ đề</a>
        <a class="btn" href="#/search"><Icon name="nav-search" hue={HUE_OF.search} /> Tra cứu từ</a>
      </div>
    </div>
  {/if}
</div>

<style>
  .actions { margin-bottom: var(--s4); }
  .practice-btns { display: grid; grid-template-columns: repeat(2, minmax(0, 1fr)); gap: var(--s2); }
  .practice-btns .btn { padding-inline: var(--s3); }
  .filter-box { width: 100%; }
  .filter-box input { width: 100%; }
  @container page (width < 520px) {
    .practice-btns .btn { padding-inline: var(--s2); }
  }
  .filter-empty { display: flex; flex-direction: column; align-items: center; gap: var(--s3); }
  .center { justify-content: center; }
  .empty .title { color: var(--text); }
</style>
