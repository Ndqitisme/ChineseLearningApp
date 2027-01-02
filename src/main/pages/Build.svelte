<script lang="ts">
  import Icon from '../../lib/ui/Icon.svelte';
  import { HUE_OF } from '../../lib/theme/themes.ts';
  import { untrack } from 'svelte';
  import { dataset, words } from '../../lib/data.ts';
  import { splitWritten, toSyllables } from '../../lib/pinyin.ts';
  import { plain, score, tiles, type Score } from '../../lib/sentence.ts';
  import Pinyin from '../../lib/ui/Pinyin.svelte';
  import { revealRow } from '../../lib/ui/reveal.ts';
  import { getPage } from '../workspace.svelte.ts';
  import { isOpen } from '../../lib/settings.svelte.ts';
  import { speak, speechAvailable } from '../../lib/speech/index.ts';
  import { deckFrom, shuffle } from '../deck.ts';

  /** params: [mode, ...deck params]; mode "order" rebuilds example sentences, "qa" answers questions. */
  let { params }: { params: string[] } = $props();
  type Mode = 'order' | 'qa';
  const mode = untrack(() => (params[0] === 'qa' ? 'qa' : 'order') as Mode);
  const deckParams = untrack(() => params.slice(1));
  const deck = untrack(() => deckFrom(deckParams));
  const ROUND = 8;
  const page = getPage();

  interface Item {
    question?: string;  // qa: the Chinese question
    prompt: string;     // Vietnamese meaning to aim for
    accepted: string[][];
    sentence: string;   // the reference sentence as displayed
    py: string;
    vi: string;
    pool: { id: number; text: string }[];
  }

  const usable = (t: string[]) => t.length >= 3 && t.length <= 9;

  function orderItems(): { items: Item[]; source: string } {
    const fromDeck = deck.words.filter((w) => w.ex && usable(tiles(w.ex.zh)));
    const pick = fromDeck.length >= 5 ? fromDeck : words.filter((w) => isOpen(w) && w.ex && usable(tiles(w.ex.zh)));
    const source = fromDeck.length >= 5 ? deck.title : 'Câu ví dụ trong các chủ đề';
    return {
      source,
      items: shuffle(pick).slice(0, ROUND).map((w) => {
        const t = tiles(w.ex!.zh);
        return { prompt: w.ex!.vi, accepted: [t], sentence: w.ex!.zh, py: w.ex!.py, vi: w.ex!.vi, pool: shuffle(t.map((text, id) => ({ id, text }))) };
      }),
    };
  }

  function qaItems(): { items: Item[]; source: string } {
    const topic = deckParams[0] === 'topic' ? deckParams[1] : '';
    const inTopic = dataset.qa.filter((x) => x.topic === topic);
    const pick = inTopic.length >= 2 ? inTopic : dataset.qa;
    return {
      source: inTopic.length >= 2 ? deck.title : 'Câu hỏi thường ngày',
      items: shuffle(pick).slice(0, ROUND).map((x) => {
        const t = tiles(x.a);
        return {
          question: x.q, prompt: x.qVi, accepted: [x.a, ...(x.alt ?? [])].map(tiles),
          sentence: plain(x.a), py: x.aPy, vi: x.aVi, pool: shuffle(t.map((text, id) => ({ id, text }))),
        };
      }),
    };
  }

  let round = $state(deck.gone ? { items: [], source: deck.title } : mode === 'qa' ? qaItems() : orderItems());
  let index = $state(0);
  let picked = $state<number[]>([]);
  let result = $state<Score | null>(null);
  let points = $state<number[]>([]);
  let speakError = $state('');

  const item = $derived(round.items[index]);
  const answer = $derived(item ? picked.map((id) => item.pool.find((p) => p.id === id)!.text) : []);
  const complete = $derived(!!item && picked.length === item.pool.length);

  function add(id: number) { if (!result && !picked.includes(id)) picked = [...picked, id]; }
  function remove(id: number) { if (!result) picked = picked.filter((p) => p !== id); }
  function check() {
    if (!item || !picked.length || result) return;
    result = score(answer, item.accepted);
    points = [...points, result.points];
  }
  function next() {
    index++;
    picked = [];
    result = null;
    speakError = '';
  }
  function again() {
    round = mode === 'qa' ? qaItems() : orderItems();
    index = 0;
    picked = [];
    result = null;
    points = [];
    speakError = '';
  }
  async function saySentence(text: string) {
    const idx = index;
    speakError = '';
    try {
      await speak(text);
    } catch (err) {
      if (index === idx) speakError = String((err as Error)?.message ?? err);
    }
  }
  function onKey(e: KeyboardEvent) {
    if (!item || !page.keys || e.ctrlKey || e.metaKey || e.altKey) return;
    // Enter on a focused link or enabled button (Tiếp, Xoá hết, a tab) activates that control instead. Tiles are
    // the board itself: a clicked tile keeps focus, and Enter then still checks the answer.
    const control = e.target instanceof Element ? e.target.closest('a, button:not(.tile)') : null;
    if (e.key === 'Enter' && control && !(control as HTMLButtonElement).disabled) return;
    if (e.key === 'Enter') { e.preventDefault(); if (result) next(); else if (complete) check(); }
    else if (e.key === 'Backspace' && !result && picked.length) { e.preventDefault(); picked = picked.slice(0, -1); }
  }
  const average = $derived(points.length ? Math.round(points.reduce((a, b) => a + b, 0) / points.length) : 0);
  const verdict = (p: number) => (p === 100 ? 'Chính xác' : p >= 70 ? 'Gần đúng' : 'Cần xem lại');
  const tail = deckParams.length ? `/${deckParams.join('/')}` : '';
</script>

<svelte:window onkeydown={onKey} />

<div class="page focus">
  <h1><Icon name="build" hue={HUE_OF.build} /> Ghép câu</h1>
  <p class="lead">{round.source}<br />Bấm các từ theo đúng thứ tự để ghép câu, bấm lại một từ đã chọn để bỏ ra.</p>

  <div class="seg modes" role="group" aria-label="Kiểu bài">
    <i class="thumb" style:--at={mode === 'order' ? 0 : 1} aria-hidden="true"></i>
    <a class="chip" style:grid-column={1} class:on={mode === 'order'} aria-current={mode === 'order' ? 'page' : undefined} href="#/build/order{tail}">Sắp xếp thành câu</a>
    <a class="chip" style:grid-column={2} class:on={mode === 'qa'} aria-current={mode === 'qa' ? 'page' : undefined} href="#/build/qa{tail}">Trả lời câu hỏi</a>
  </div>

  {#if deck.gone}
    <p class="empty">{deck.gone.text} <a href={deck.gone.href}>{deck.gone.link}</a></p>
  {:else if item}
    <div class="round"><span class="progress"><i style:--p={index / round.items.length}></i></span><span class="count num">Câu {index + 1}/{round.items.length}</span></div>
    <div class="card task">
      {#if item.question}
        <div>
          <div class="question han">{item.question}</div>
          <div class="muted">{item.prompt}</div>
        </div>
        <div class="ask">Ghép câu trả lời:</div>
      {:else}
        <div class="ask">Ghép thành câu có nghĩa: <b>“{item.prompt}”</b></div>
      {/if}

      <div class="answer">
        {#each picked as id, i (id)}
          {@const tile = item.pool.find((p) => p.id === id)!}
          <button class="tile-btn tile han" class:ok={result?.inPlace[i]} class:off={result && !result.inPlace[i]} onclick={() => remove(id)} disabled={!!result}>{tile.text}{#if result}<span class="mark"><Icon name={result.inPlace[i] ? 'check-disc' : 'cross-disc'} size="16px" /></span>{/if}</button>
        {:else}
          <span class="muted placeholder">Chọn các từ bên dưới…</span>
        {/each}
      </div>

      {#if !result}
        <div class="pool">
          {#each item.pool as tile (tile.id)}
            <button class="tile-btn tile han" class:used={picked.includes(tile.id)} disabled={picked.includes(tile.id)} onclick={() => add(tile.id)}>{tile.text}</button>
          {/each}
        </div>
        <div class="row actions">
          <span class="muted small">Enter để chấm, Backspace để bỏ từ cuối</span>
          <button class="btn" onclick={() => (picked = [])} disabled={!picked.length}>Xoá hết</button>
          <button class="btn primary" onclick={check} disabled={!complete}>Kiểm tra</button>
        </div>
      {:else}
        <div class="result enter">
          <div class="points" class:perfect={result.points === 100}><b class="num">{result.points}</b>/100 <span>{verdict(result.points)}</span></div>
          <div class="reference" data-has-pinyin>
            <div class="lines">
              <span class="muted small">Câu chuẩn</span>
              <div class="han ref-zh">{result.target === 0 ? item.sentence : item.accepted[result.target].join('')}</div>
              <div class="ref-py"><Pinyin text={item.py} syllables={toSyllables(splitWritten(item.py))} /></div>
              <div class="ref-vi">{item.vi}</div>
            </div>
            {#if speechAvailable()}<button class="btn square" title="Nghe câu chuẩn" aria-label="Nghe câu chuẩn" onclick={() => saySentence(item.sentence)}><Icon name="speaker" hue={HUE_OF.listen} /></button>{/if}
          </div>
          {#if speakError}<p class="bad small" role="alert">{speakError}</p>{/if}
          {#if result.points < 100}<p class="muted small">Từ mang dấu <span class="legend"><Icon name="cross-disc" size="16px" /></span> đứng lệch thứ tự so với câu chuẩn.<br />Một số câu còn có cách sắp xếp khác cũng đúng; câu chuẩn là cách nói thông dụng nhất.</p>{/if}
        </div>
      {/if}
    </div>
    {#if result}<div class="row next"><span class="muted small">Enter để sang câu tiếp</span><button class="btn primary" onclick={next} {@attach revealRow}>Tiếp <Icon name="ui-next" /></button></div>{/if}
  {:else if round.items.length}
    <div class="card done summary">
      <div class="big"><Icon name={average >= 90 ? 'result-great' : average >= 60 ? 'result-good' : 'result-try'} /></div>
      <h2>Điểm trung bình {average}/100</h2>
      <p class="muted">{points.filter((p) => p === 100).length}/{points.length} câu đạt 100 điểm.</p>
      <div class="row">
        <button class="btn primary" onclick={again}>Làm lượt mới</button>
        <a class="btn" href="#/practice">Về trang luyện tập</a>
      </div>
    </div>
  {:else}
    <p class="empty">Chưa có câu để luyện ở đây.</p>
  {/if}
</div>

<style>
  .modes { margin-bottom: var(--s4); }
  .task { display: flex; flex-direction: column; gap: var(--s4); box-shadow: var(--elev-2); }
  .question { font-size: 24px; line-height: 36px; }
  .ask { font-weight: var(--fw-strong); }
  /* One row of tiles and its padding, so the first tile does not grow the box. Radius stays 20 px so 8 px
     padding keeps exact 12 px concentric corners with the tiles inside. */
  .answer {
    display: flex; flex-wrap: wrap; align-items: center; gap: var(--s2);
    min-height: 60px; padding: var(--s2); border-radius: var(--radius);
    background: var(--bg-2);
    box-shadow: inset 0 0 0 1px var(--border), inset 0 2px 4px rgb(0 0 0 / .06);
  }
  :global(:root[data-theme='dark']) .answer {
    box-shadow: inset 0 0 0 1px var(--border), inset 0 2px 6px rgb(0 0 0 / .28);
  }
  .placeholder { padding-left: var(--s2); }
  .pool { display: flex; flex-wrap: wrap; gap: var(--s2); }
  .tile {
    position: relative; height: 44px; padding: 0 var(--s3); border-radius: var(--r-control);
    font-size: 24px; line-height: 32px;
    box-shadow: var(--elev-1);
    transition: background var(--fade) var(--ease-out), box-shadow var(--fade) var(--ease-out), transform var(--quick) var(--ease-spring), opacity var(--fade) var(--ease-out);
  }
  .tile:hover:not(:disabled) {
    transform: translateY(-1px);
    box-shadow: inset 0 0 0 1px color-mix(in srgb, var(--primary) 45%, var(--border)), var(--elev-2);
  }
  .tile:active:not(:disabled) {
    transform: translateY(0) scale(.96);
    transition-duration: var(--press);
  }
  .answer .tile { animation: tile-pop var(--quick) var(--ease-spring) backwards; }
  @keyframes tile-pop { from { opacity: 0; transform: scale(.9) translateY(4px); } }
  /* Used: the place stays as a subtle dashed slot so the learner sees what moved into the tray. */
  .tile.used {
    color: color-mix(in srgb, var(--text-2) 75%, var(--surface));
    background: transparent;
    box-shadow: none;
    outline: 1px dashed var(--field);
    outline-offset: -1px;
    opacity: .5;
    transform: none;
  }
  .tile.ok, .tile.off {
    color: color-mix(in srgb, var(--c) 70%, var(--text));
    background: color-mix(in srgb, var(--c) 8%, var(--surface));
    box-shadow: inset 0 0 0 2px var(--c);
  }
  .tile.off { animation: nudge var(--quick) var(--ease-out); }
  .ok { --c: var(--good); }
  .off { --c: var(--tone2); }
  /* A mark on the corner too: the ring's colour alone is close to the tone colours of the pinyin below. */
  .mark {
    position: absolute; top: -4px; right: -4px; display: grid; width: 16px; height: 16px; border-radius: 50%;
    background: var(--surface); box-shadow: 0 0 0 2px var(--surface); color: var(--c);
    animation: pop-in var(--quick) var(--ease-spring) backwards;
  }
  .legend { display: inline-grid; vertical-align: -4px; color: var(--tone2); }
  .actions .small { flex: 1; }
  .result { display: flex; flex-direction: column; gap: var(--s3); }
  .points { color: var(--text-2); }
  .points b { font-size: var(--fs-xl); line-height: var(--lh-xl); font-weight: var(--fw-display); color: var(--tone2); }
  .points span { margin-left: var(--s2); color: var(--text); font-weight: var(--fw-strong); }
  .points.perfect b { color: var(--good); }
  .reference { display: flex; align-items: flex-start; gap: var(--s3); }
  .lines { flex: 1; min-width: 0; }
  .ref-zh { font-size: 24px; line-height: 36px; }
  .ref-py { font-size: var(--fs-md); line-height: var(--lh-md); color: var(--text-2); }
  .ref-vi { margin-top: var(--s1); font-weight: var(--fw-strong); }
  @container page (width < 600px) { .actions .small { display: none; } .actions .btn { flex: 1; } }
</style>
