<script lang="ts">
  import Icon from '../../lib/ui/Icon.svelte';
  import Switch from '../../lib/ui/Switch.svelte';
  import { HUE_OF } from '../../lib/theme/themes.ts';
  import { isHan } from '../../lib/pinyin.ts';
  import { settings, updateSettings } from '../../lib/settings.svelte.ts';
  import type { Word } from '../../lib/types.ts';
  import Pinyin from '../../lib/ui/Pinyin.svelte';
  import HanziStroke from '../components/HanziStroke.svelte';
  import { deckFrom, shuffle } from '../deck.ts';

  import { untrack } from 'svelte';
  let { params }: { params: string[] } = $props();
  const deck = untrack(() => deckFrom(params));
  const queue: Word[] = shuffle(deck.words).slice(0, 12);

  let wi = $state(0);
  let ci = $state(0);
  let attempt = $state(0);
  let showOutline = $state(true);
  let result = $state<number | null>(null);
  let totalMistakes = $state(0);
  /** Auto demo runs only on a character's first try, not after "Viết lại". */
  let firstTry = $state(true);
  let board = $state<HanziStroke>();

  const word = $derived(queue[wi]);
  const chars = $derived(word ? [...word.hanzi].filter(isHan) : []);

  function complete(mistakes: number) {
    result = mistakes;
    totalMistakes += mistakes;
  }
  function next() {
    result = null;
    if (ci + 1 < chars.length) ci++;
    else { wi++; ci = 0; }
    firstTry = true;
    attempt++;
  }
  function retry() { result = null; firstTry = false; attempt++; }
</script>

<div class="page">
  <h1><Icon name="write" hue={HUE_OF.write} /> Viết theo nét</h1>
  <p class="lead">{deck.title}<br />Xem mẫu thứ tự nét rồi vẽ lại bằng chuột. Sai 3 lần ở một nét thì nét đó tự hiện gợi&nbsp;ý.</p>

  {#if deck.gone}
    <p class="empty">{deck.gone.text} <a href={deck.gone.href}>{deck.gone.link}</a></p>
  {:else if word}
    <div class="layout">
      <div class="card target" data-has-pinyin>
        <span class="muted num">Từ {wi + 1}/{queue.length}</span>
        <div class="word han">
          {#each chars as ch, i (i)}<span class:current={i === ci} class:written={i < ci}>{ch}</span>{/each}
        </div>
        <div class="py"><Pinyin text={word.pinyin} syllables={word.syllables} /></div>
        <div class="vi">{word.vi}</div>
        <div class="options">
          <label class="option">Hiện chữ mờ để tô theo<Switch checked={showOutline} onchange={(on) => { showOutline = on; attempt++; }} /></label>
          <label class="option">Tự xem mẫu khi sang chữ mới<Switch checked={settings.writeDemo} onchange={(on) => updateSettings({ writeDemo: on })} /></label>
        </div>
      </div>
      <div class="board">
        {#key `${wi}-${ci}-${attempt}`}
          <HanziStroke bind:this={board} char={chars[ci]} size={300} mode="quiz" {showOutline} demoFirst={settings.writeDemo && firstTry} oncomplete={complete} />
        {/key}
        <!-- One row under the square in both states, so finishing a character moves nothing. -->
        {#if result === null}
          <div class="row tools">
            <button class="btn" onclick={() => board?.demo()}><Icon name="play" /> Xem mẫu</button>
            <button class="btn" onclick={() => board?.hint()}><Icon name="hint" /> Gợi ý nét</button>
          </div>
        {:else}
          <div class="row result">
            <b class={result === 0 ? 'good' : result < 3 ? '' : 'bad'}>{result === 0 ? 'Không sai nét nào' : `Sai ${result} nét`}</b>
            <button class="btn" onclick={retry}>Viết lại</button>
            <button class="btn primary" onclick={next}>Tiếp</button>
          </div>
        {/if}
      </div>
    </div>
  {:else if queue.length}
    <div class="card done">
      <div class="big"><Icon name="brush" /></div>
      <h2>Xong {queue.length} từ, tổng cộng sai {totalMistakes} nét</h2>
      <div class="row"><a class="btn primary" href="#/practice">Về trang luyện tập</a></div>
    </div>
  {:else}
    <p class="empty">Chưa có từ để luyện viết.</p>
  {/if}
</div>

<style>
  /* The word's card fills what the 300 px square leaves and has its height, so tops and bottoms line up. */
  .layout { display: flex; gap: var(--s3); align-items: stretch; }
  .target { flex: 1; min-width: 0; display: flex; flex-direction: column; }
  .word { margin-top: var(--s1); font-size: 56px; line-height: 72px; letter-spacing: 4px; }
  /* Characters still to write: the muted colour (3:1 as large text), not a faded ghost. */
  .word span { color: var(--text-2); }
  .word span.current { color: var(--primary-ink); }
  .word span.written { color: var(--good); }
  .py { font-size: 20px; line-height: 28px; }
  .vi { font-size: 20px; line-height: 28px; font-weight: 800; }
  .options { margin-top: auto; padding-top: var(--s4); display: flex; flex-direction: column; gap: var(--s3); }
  .option { display: flex; align-items: center; justify-content: space-between; gap: var(--s3); min-height: 24px; cursor: pointer; }
  .board { flex: none; width: 300px; display: flex; flex-direction: column; gap: var(--s3); }
  .tools .btn { flex: 1; }
  .result b { flex: 1; white-space: nowrap; }
  .result .btn { padding-inline: var(--s3); }
  @container page (width < 600px) { .layout { flex-direction: column; } .board { align-self: center; } }
</style>
