<script lang="ts">
  import { untrack } from 'svelte';
  import { isHan } from '../../lib/pinyin.ts';
  import { settings, updateSettings } from '../../lib/settings.svelte.ts';
  import { HUE_OF } from '../../lib/theme/themes.ts';
  import type { Word } from '../../lib/types.ts';
  import Icon from '../../lib/ui/Icon.svelte';
  import Pinyin from '../../lib/ui/Pinyin.svelte';
  import Switch from '../../lib/ui/Switch.svelte';
  import HanziStroke from '../components/HanziStroke.svelte';
  import { deckFrom, shuffle } from '../deck.ts';
  import { getPage } from '../workspace.svelte.ts';

  let { params }: { params: string[] } = $props();
  const deck = untrack(() => deckFrom(params));
  const isSingleWord = untrack(() => params[0] === 'word' && !!params[1]);
  const singleWordHref = untrack(() => (isSingleWord ? `#/word/${encodeURIComponent(params[1])}` : ''));
  const makeQueue = () => shuffle(deck.words.filter((w) => [...w.hanzi].some(isHan))).slice(0, 12);
  let queue = $state<Word[]>(deck.gone ? [] : makeQueue());
  const page = getPage();

  let wi = $state(0);
  let ci = $state(0);
  let attempt = $state(0);
  let showOutline = $state(true);
  let result = $state<number | null>(null);
  let strokeError = $state(false);
  let totalMistakes = $state(0);
  /** Auto demo runs only on a character's first try, not after "Viết lại". */
  let firstTry = $state(true);
  let board = $state<HanziStroke>();

  const word = $derived(queue[wi]);
  const chars = $derived(word ? [...word.hanzi].filter(isHan) : []);
  const progressRatio = $derived(
    queue.length ? (wi + (chars.length ? ci / chars.length : 0)) / queue.length : 0,
  );

  function complete(mistakes: number) {
    result = mistakes;
    totalMistakes += mistakes;
  }
  function next() {
    result = null;
    strokeError = false;
    if (ci + 1 < chars.length) ci++;
    else { wi++; ci = 0; }
    firstTry = true;
    attempt++;
  }
  function retry() {
    result = null;
    strokeError = false;
    firstTry = false;
    attempt++;
  }
  function restart() {
    queue = makeQueue();
    wi = 0;
    ci = 0;
    result = null;
    strokeError = false;
    totalMistakes = 0;
    firstTry = true;
    attempt++;
  }

  function onKey(e: KeyboardEvent) {
    if (!word || !page.keys || e.ctrlKey || e.metaKey || e.altKey) return;
    if (e.target instanceof Element && e.target.closest('input, textarea, select')) return;
    if (e.key === 'Enter') {
      if (result === null && !strokeError) return;
      const control = e.target instanceof Element ? e.target.closest('a, button') : null;
      if (control && !(control as HTMLButtonElement).disabled) return;
      e.preventDefault();
      next();
      return;
    }
    if (strokeError || result !== null) return;
    if (e.key === 'h' || e.key === 'H') {
      e.preventDefault();
      board?.hint();
    } else if (e.key === 'd' || e.key === 'D') {
      e.preventDefault();
      board?.demo();
    }
  }
</script>

<svelte:window onkeydown={onKey} />

<div class="page">
  <h1><Icon name="write" hue={HUE_OF.write} /> Viết theo nét</h1>
  <p class="lead">{deck.title}<br />Xem mẫu thứ tự nét rồi vẽ lại bằng chuột. Sai 3 lần ở một nét thì nét đó tự hiện gợi&nbsp;ý.</p>

  {#if deck.gone}
    <p class="empty">{deck.gone.text} <a href={deck.gone.href}>{deck.gone.link}</a></p>
  {:else if word}
    <div class="round">
      <span class="progress"><i style:--p={progressRatio}></i></span>
      <span class="count num">
        {#if queue.length === 1 && chars.length > 1}Chữ {ci + 1}/{chars.length}{:else}Từ {wi + 1}/{queue.length}{/if}
      </span>
    </div>

    <div class="phi-split flip stretch layout">
      <div class="card target" data-has-pinyin>
        <span class="muted num">
          {#if queue.length === 1 && chars.length > 1}Chữ {ci + 1}/{chars.length}{:else}Từ {wi + 1}/{queue.length}{/if}
        </span>
        <div class="word han">
          {#each chars as ch, i (i)}<span class:current={i === ci} class:written={i < ci}>{ch}</span>{/each}
        </div>
        <div class="py"><Pinyin text={word.pinyin} syllables={word.syllables} /></div>
        <div class="vi">{word.vi}</div>
        <div class="options">
          <label class="option">Hiện chữ mờ để tô theo<Switch checked={showOutline} onchange={(on) => { showOutline = on; strokeError = false; attempt++; }} /></label>
          <label class="option">Tự xem mẫu khi sang chữ mới<Switch checked={settings.writeDemo} onchange={(on) => updateSettings({ writeDemo: on })} /></label>
        </div>
      </div>

      <div class="card hero-surface board-stage">
        <div class="board">
          {#if strokeError}
            <div class="stroke-err">
              <Icon name="write" hue={HUE_OF.write} size="28px" />
              <p class="bad">Không tải được dữ liệu nét chữ “{chars[ci]}”.</p>
              <div class="row wrap err-btns">
                <button class="btn" onclick={retry}>Thử lại</button>
                <button class="btn primary" onclick={next}>Bỏ qua chữ này</button>
              </div>
            </div>
          {:else}
            {#key `${wi}-${ci}-${attempt}`}
              <HanziStroke
                bind:this={board}
                char={chars[ci]}
                size={300}
                mode="quiz"
                {showOutline}
                demoFirst={settings.writeDemo && firstTry}
                oncomplete={complete}
                onerror={() => (strokeError = true)}
              />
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
          {/if}
        </div>
        <p class="muted small keys-hint">
          {#if strokeError}Phím Enter để bỏ qua chữ này{:else if result !== null}Phím Enter để sang chữ tiếp{:else}Phím H gợi ý nét, D xem mẫu{/if}
        </p>
      </div>
    </div>
  {:else if queue.length}
    <div class="card done">
      <div class="big"><Icon name="brush" /></div>
      <h2>Xong {queue.length} từ, tổng cộng sai {totalMistakes} nét</h2>
      <div class="row">
        {#if isSingleWord}
          <a class="btn primary" href={singleWordHref}>Về trang từ {deck.title}</a>
          <button class="btn" onclick={restart}>Viết lại</button>
          <a class="btn" href="#/practice">Về trang luyện tập</a>
        {:else}
          <a class="btn primary" href="#/practice">Về trang luyện tập</a>
          <button class="btn" onclick={restart}>Luyện lượt mới</button>
        {/if}
      </div>
    </div>
  {:else}
    <p class="empty">Chưa có từ để luyện viết.</p>
  {/if}
</div>

<style>
  .target { display: flex; flex-direction: column; min-width: 0; }
  .word { margin-top: var(--s1); font-size: 56px; line-height: 72px; letter-spacing: 4px; }
  /* Characters still to write: the muted colour (3:1 as large text), not a faded ghost. */
  .word span { color: var(--text-2); transition: color var(--fade) var(--ease-out); }
  .word span.current { color: var(--primary-ink); }
  .word span.written { color: var(--good); }
  .py { font-size: var(--fs-lg); line-height: var(--lh-lg); }
  .vi { font-size: var(--fs-lg); line-height: var(--lh-lg); font-weight: var(--fw-display); }
  .options { margin-top: auto; padding-top: var(--s4); display: flex; flex-direction: column; gap: var(--s3); }
  .option { display: flex; align-items: center; justify-content: space-between; gap: var(--s3); min-height: 24px; cursor: pointer; }

  /* Golden-ratio 61.8 % stage centred around the 300 px stroke board. */
  .board-stage { display: flex; flex-direction: column; align-items: center; justify-content: center; gap: var(--s3); }
  .board { flex: none; width: 300px; display: flex; flex-direction: column; gap: var(--s3); }
  .tools .btn { flex: 1; }
  .result b { flex: 1; white-space: nowrap; }
  .result .btn { padding-inline: var(--s3); }
  .stroke-err {
    width: 300px; min-height: 300px; padding: var(--s5); border-radius: var(--r-control);
    background: var(--surface); box-shadow: inset 0 0 0 1px var(--border);
    display: flex; flex-direction: column; align-items: center; justify-content: center; gap: var(--s3); text-align: center;
  }
  .err-btns { justify-content: center; }
  .keys-hint { text-align: center; }

  /* Keep the 300 px stroke board inside the narrowest 360 px split pane without horizontal overflow. */
  @container page (width < 420px) { .board-stage { padding: var(--s4) var(--s2); } .keys-hint { display: none; } }
</style>
