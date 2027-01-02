<script lang="ts">
  import { onMount, tick } from 'svelte';
  import { HSK_HUE, levelOf, loadLevels, topicById, topicHue, wordById } from '../../lib/data.ts';
  import { requestExposurePatch } from '../../lib/exposure.ts';
  import { isHan, measurePhrase, splitWritten, spokenTones, toSyllables, type SandhiRule } from '../../lib/pinyin.ts';
  import { progress, saveProgress } from '../../lib/progress.svelte.ts';
  import { TARGET_EXPOSURES } from '../../lib/scheduler.ts';
  import { hskLevel, isOpenAnyEdition, settings } from '../../lib/settings.svelte.ts';
  import { speak, speechAvailable } from '../../lib/speech/index.ts';
  import { previewIntervals } from '../../lib/srs.ts';
  import { HUE_OF, hueVar } from '../../lib/theme/themes.ts';
  import Icon from '../../lib/ui/Icon.svelte';
  import Pinyin from '../../lib/ui/Pinyin.svelte';
  import HanziStroke from '../components/HanziStroke.svelte';

  let { id }: { id: string } = $props();
  // A link may name a word of a locked level whose pack is not loaded: load the packs to say which level it is in.
  let packsLoaded = $state(settings.hskOpen === 6);
  let loadError = $state(false);
  let showSkeleton = $state(false);
  let alive = true;
  let skelTimer: ReturnType<typeof setTimeout> | undefined;

  const known = $derived((void packsLoaded, wordById.get(id)));
  // Open in either edition: a word found in search, the notebook or review keeps its page after an edition switch.
  const word = $derived(known && isOpenAnyEdition(known) ? known : undefined);
  const hanChars = $derived(word ? [...word.hanzi].filter(isHan) : []);
  const strokeSize = $derived(hanChars.length >= 3 ? 120 : hanChars.length === 2 ? 132 : 168);
  const level = $derived(word && hskLevel(word));
  const otherEdition = $derived(settings.hskEdition === 2025 ? 2021 : 2025);
  /** For a locked word: its level in the chosen edition, else in the other one. */
  const lockedLevel = $derived(known && (hskLevel(known) ?? levelOf(known, otherEdition)));
  const otherLevel = $derived(word && levelOf(word, otherEdition));
  const e = $derived(word ? progress.exposure[word.id] : undefined);
  const card = $derived(word ? progress.srs[word.id] : undefined);
  const seenN = $derived(e?.n ?? 0);
  const exposureRatio = $derived(Math.min(1, seenN / TARGET_EXPOSURES));

  const spoken = $derived(word ? spokenTones(word.hanzi, word.syllables) : null);
  const mwWord = $derived((void packsLoaded, word?.mw ? wordById.get(word.mw) : undefined));
  const mwPhrase = $derived(word && mwWord ? measurePhrase(word, mwWord) : null);
  const hasViFull = $derived(!!(word?.viFull && word.viFull !== word.vi));
  const hasDetails = $derived(!!(mwPhrase || word?.ex || hasViFull));

  const SANDHI_LABELS: Record<SandhiRule, string> = {
    '3-3': 'Biến điệu 3-3',
    bu: 'Biến điệu 不',
    yi: 'Biến điệu 一',
  };
  const SANDHI_TITLES: Record<SandhiRule, string> = {
    '3-3': 'Hai thanh 3 đi liền nhau, âm tiết trước đọc thành thanh 2',
    bu: '不 vốn mang thanh 4 (bù), đọc thành thanh 2 (bú) trước thanh 4',
    yi: '一 vốn mang thanh 1 (yī), đổi sang thanh 2 trước thanh 4/nhẹ và thanh 4 trước các thanh khác',
  };
  const sandhiLabel = (rules: SandhiRule[]) => rules.map((r) => SANDHI_LABELS[r]).join(', ');
  const sandhiTitle = (rules: SandhiRule[]) => rules.map((r) => SANDHI_TITLES[r]).join('. ');

  let speakError = $state('');
  let strokeKey = $state(0);
  let strokeEls = $state<HanziStroke[]>([]);
  let strokeRun = 0;

  /** One character at a time, left to right: animating all of them at once is hard to follow. */
  async function playStrokes() {
    const run = ++strokeRun;
    await tick();
    for (const el of strokeEls) {
      if (run !== strokeRun) return;
      await el?.play();
    }
  }
  function replayStrokes() {
    strokeKey++;
    playStrokes();
  }

  function fetchPacks() {
    clearTimeout(skelTimer);
    loadError = false;
    packsLoaded = false;
    showSkeleton = false;
    skelTimer = setTimeout(() => {
      if (alive && !packsLoaded && !loadError) showSkeleton = true;
    }, 300);
    loadLevels(6)
      .then(() => {
        if (!alive) return;
        packsLoaded = true;
      })
      .catch(() => {
        if (!alive) return;
        loadError = true;
      })
      .finally(() => {
        clearTimeout(skelTimer);
        if (alive) showSkeleton = false;
      });
  }

  onMount(() => {
    playStrokes();
    if (!wordById.get(id) && !packsLoaded) fetchPacks();
    return () => { alive = false; clearTimeout(skelTimer); };
  });

  async function say(slot: 'female' | 'male', text: string) {
    speakError = '';
    try { await speak(text, slot); } catch (err) { speakError = String((err as Error).message ?? err); }
  }
  async function addToReview() {
    if (!word || progress.srs[word.id]) return;
    progress.srs[word.id] = { due: new Date().toISOString(), stability: 0, difficulty: 0, elapsed_days: 0, scheduled_days: 0, learning_steps: 0, reps: 0, lapses: 0, state: 0 };
    await saveProgress('srs');
  }
</script>

<div class="page">
  {#if word}
    <div class="card hero-surface hero" class:stacked={hanChars.length >= 3}>
      <div class="strokes">
        {#key strokeKey}
          {#each hanChars as ch, i (i)}
            <HanziStroke bind:this={strokeEls[i]} char={ch} size={strokeSize} mode="sequence" />
          {/each}
        {/key}
      </div>
      <div class="info" data-has-pinyin>
        <div class="py"><Pinyin text={word.pinyin} syllables={word.syllables} /></div>
        {#if spoken && spoken.sandhiDiffersFromWritten}
          <div class="spoken-row">
            <span class="muted small">Đọc thực tế:</span>
            <Pinyin text={spoken.pinyin} syllables={spoken.syllables} />
            {#if spoken.rules.length}<span class="chip" title={sandhiTitle(spoken.rules)}>{sandhiLabel(spoken.rules)}</span>{/if}
          </div>
        {/if}
        <div class="vi">{word.vi}</div>
        {#if word.hanviet}<div class="hv">Hán Việt: <b>{word.hanviet}</b></div>{/if}
        <div class="chips">
          {#if level}<a class="chip hued" href="#/hsk/{level}" style:--h={hueVar(HSK_HUE)}>HSK {level}</a>{/if}
          {#if (level || otherLevel) && otherLevel !== level}
            <span class="chip" title="Cấp của từ này trong bộ từ bản {otherEdition}">Bản {otherEdition}: {otherLevel ? `HSK ${otherLevel}` : 'không có'}</span>
          {/if}
          {#each word.topics as t (t)}
            {@const topic = topicById.get(t)}
            {#if topic}<a class="chip hued" href="#/topic/{t}" style:--h={hueVar(topicHue(topic))}><Icon name={topic.icon} /> {topic.title}</a>{/if}
          {/each}
          {#if spoken && spoken.changed && !spoken.sandhiDiffersFromWritten}
            <span class="chip" title={sandhiTitle(spoken.rules)}>{sandhiLabel(spoken.rules)}</span>
          {/if}
          {#if word.trap}
            <span class="chip hued" style:--h={hueVar(HUE_OF.trap)}><Icon name="trap" /> Dễ nhầm</span>
          {/if}
        </div>
        {#if word.trap}
          {@const real = word.trap.real ?? word.vi}
          <div class="trap-note">
            <span class="trap-icon" aria-hidden="true"><Icon name="trap" size="16px" /></span>
            <div class="trap-body">
              <span class="trap-title">Bẫy Hán Việt</span>
              <span>{word.trap.hv ? `Âm “${word.trap.hv}” dễ` : 'Dễ'} nhầm với “{word.trap.vi}” — nghĩa thật là “{real}”.</span>
              {#if word.trap.note}<span class="muted small">{word.trap.note}</span>{/if}
            </div>
          </div>
        {/if}
        <div class="row wrap btns">
          <button class="btn" onclick={replayStrokes}><Icon name="write" hue={HUE_OF.write} /> Xem lại nét</button>
          {#if speechAvailable()}
            <button class="btn" onclick={() => say('female', word.hanzi)}><Icon name="speaker" hue={HUE_OF.listen} /> Giọng nữ</button>
            <button class="btn" onclick={() => say('male', word.hanzi)}><Icon name="speaker" hue={HUE_OF.listen} /> Giọng nam</button>
          {:else}
            <a class="btn" href="#/settings/voice"><Icon name="speaker-off" /> Cài giọng đọc…</a>
          {/if}
        </div>
        {#if speakError}<p class="bad small">{speakError}</p>{/if}
      </div>
    </div>

    {#snippet studyCard(wide: boolean)}
      <h2 class="section-title">Học từ này</h2>
      <div class="card study-card" class:wide>
        <div class="study-btns" class:row={wide} class:wrap={wide}>
          <button class="btn" class:primary={e?.s} aria-pressed={!!e?.s} onclick={() => requestExposurePatch(word.id, { starred: !e?.s })}>
            <Icon name="nav-notebook" hue={e?.s ? undefined : HUE_OF.notebook} /> {e?.s ? 'Đã lưu sổ tay' : 'Lưu vào sổ tay'}
          </button>
          <button class="btn" class:primary={e?.k} aria-pressed={!!e?.k} onclick={() => requestExposurePatch(word.id, { known: !e?.k })}>
            <Icon name="done" hue={e?.k ? undefined : 'green'} /> {e?.k ? 'Đã biết' : 'Đánh dấu đã biết'}
          </button>
          {#if !card}
            <button class="btn" onclick={addToReview}>
              <Icon name="nav-review" hue={HUE_OF.review} /> Thêm vào ôn tập
            </button>
          {/if}
          <a class="btn" href="#/write/word/{encodeURIComponent(word.id)}">
            <Icon name="write" hue={HUE_OF.write} /> Tập viết từ này
          </a>
        </div>
        <div class="study-meta">
          <div class="study-progress-head">
            <span class="muted small">Tiến độ gặp từ</span>
            <span class="num small"><b>{seenN}</b>/{TARGET_EXPOSURES} lần</span>
          </div>
          <span class="progress"><i style:--p={exposureRatio}></i></span>
          <p class="muted small facts">
            {#if card}Ôn tiếp ngày {new Date(card.due).toLocaleDateString('vi-VN')}, đã ôn {card.reps} lần.{:else}Nếu nhớ tốt, lần ôn sau: {previewIntervals(undefined)[3]}.{/if}
          </p>
        </div>
      </div>
    {/snippet}

    {#if hasDetails}
      <div class="phi-split word-body">
        <div class="word-details">
          {#if mwPhrase && mwWord}
            <section class="detail-block">
              <h2 class="section-title"><Icon name="measure" hue={HUE_OF.topics} /> Lượng từ thường dùng</h2>
              <div class="card ex">
                <div class="lines">
                  <div class="han mw-zh" data-hover-pinyin="on">一<a class="mw-link" href="#/word/{encodeURIComponent(mwWord.id)}">{mwWord.hanzi}</a>{word.hanzi}</div>
                  <div class="ex-py" data-has-pinyin><Pinyin text={mwPhrase.spoken.pinyin} syllables={mwPhrase.spoken.syllables} /></div>
                </div>
                {#if speechAvailable()}
                  <button class="btn square" title="Nghe cụm lượng từ" aria-label="Nghe cụm lượng từ" onclick={() => say('female', mwPhrase.hanzi)}>
                    <Icon name="speaker" hue={HUE_OF.listen} />
                  </button>
                {/if}
              </div>
            </section>
          {/if}

          {#if word.ex}
            <section class="detail-block">
              <h2 class="section-title">Ví dụ</h2>
              <div class="card ex">
                <div class="lines">
                  <div class="han ex-zh" data-hover-pinyin="on">{word.ex.zh}</div>
                  <div class="ex-py" data-has-pinyin><Pinyin text={word.ex.py} syllables={toSyllables(splitWritten(word.ex.py))} /></div>
                  <div class="ex-vi">{word.ex.vi}</div>
                </div>
                {#if speechAvailable()}
                  <button class="btn square" title="Nghe câu ví dụ" aria-label="Nghe câu ví dụ" onclick={() => say('female', word.ex!.zh)}>
                    <Icon name="speaker" hue={HUE_OF.listen} />
                  </button>
                {/if}
              </div>
            </section>
          {/if}

          {#if hasViFull}
            <section class="detail-block">
              <h2 class="section-title">Nghĩa đầy đủ (CVDICT)</h2>
              <div class="card vi-full">{word.viFull}</div>
            </section>
          {/if}
        </div>

        <aside class="word-study">
          {@render studyCard(false)}
        </aside>
      </div>
    {:else}
      <div class="word-study-full">
        {@render studyCard(true)}
      </div>
    {/if}
  {:else if known}
    <p class="empty">Từ “{known.hanzi}” thuộc HSK {lockedLevel}, cấp này đang khoá.<br />Mở khoá ở trang <a href="#/hsk/{lockedLevel}">HSK {lockedLevel}</a>.</p>
  {:else if loadError}
    <div class="card done">
      <div class="big"><Icon name="books" /></div>
      <h2>Không tải được dữ liệu từ điển</h2>
      <p class="muted">Không đọc được gói từ vựng HSK mở rộng để kiểm tra từ “{id}”.</p>
      <div class="row">
        <button class="btn primary" onclick={fetchPacks}>Thử lại</button>
        <a class="btn" href="#/search">Về trang tra cứu</a>
      </div>
    </div>
  {:else if packsLoaded}
    <p class="empty">Không tìm thấy từ “{id}”.</p>
  {:else if showSkeleton}
    <div class="card hero-surface hero-skel" aria-busy="true" aria-label="Đang tải thông tin từ">
      <div class="skeleton skel-box"></div>
      <div class="skel-lines">
        <div class="skeleton skel-py"></div>
        <div class="skeleton skel-vi"></div>
        <div class="skeleton skel-meta"></div>
      </div>
    </div>
  {/if}
</div>

<style>
  /* Golden ratio hero: 38.2 % stroke frame on the left / 61.8 % reading & meaning on the right. */
  .hero { display: grid; grid-template-columns: minmax(0, var(--phi-minor)) minmax(0, var(--phi-major)); gap: var(--s5); align-items: start; }
  .hero.stacked { grid-template-columns: minmax(0, 1fr); }
  .strokes { display: flex; flex-wrap: wrap; align-content: center; justify-content: center; gap: var(--s2); }
  .hero.stacked .strokes { justify-content: flex-start; }
  .info { min-width: 0; display: flex; flex-direction: column; gap: var(--s1); }
  @container page (width < 800px) { .hero { grid-template-columns: minmax(0, 1fr); } .strokes { justify-content: flex-start; } }

  .py { font-size: 28px; line-height: 36px; }
  .spoken-row { display: flex; align-items: center; flex-wrap: wrap; gap: var(--s2); font-size: var(--fs-md); line-height: var(--lh-md); font-weight: var(--fw-strong); }
  .vi { font-size: var(--fs-lg); line-height: var(--lh-lg); font-weight: var(--fw-display); }
  .hv { color: var(--text-2); }
  .hv b { color: var(--text); }
  .chips { display: flex; gap: var(--s2); flex-wrap: wrap; margin-top: var(--s2); }

  /* False-friend warning: amber tint with full WCAG contrast on all 6 light & dark themes. */
  .trap-note {
    margin-top: var(--s2); padding: var(--s3); border-radius: var(--r-control);
    background: color-mix(in srgb, var(--hue-amber) 10%, var(--surface));
    box-shadow: inset 0 0 0 1px color-mix(in srgb, var(--hue-amber) 42%, var(--border));
    color: var(--text); font-size: var(--fs-sm); line-height: var(--lh-sm);
    display: flex; align-items: flex-start; gap: var(--s2);
  }
  .trap-icon { flex: none; margin-top: 2px; color: var(--hue-amber); display: grid; }
  .trap-body { min-width: 0; display: flex; flex-direction: column; gap: var(--s1); }
  .trap-title { font-weight: var(--fw-strong); color: color-mix(in srgb, var(--hue-amber) 65%, var(--text)); }

  .info .btns { margin-top: auto; padding-top: var(--s3); }

  /* Below hero: 61.8 % details / 38.2 % sticky study panel. */
  .word-body { margin-top: var(--s6); }
  .word-details { display: flex; flex-direction: column; gap: var(--s6); min-width: 0; }
  .detail-block .section-title, .word-study .section-title { margin-top: 0; }
  .word-study { min-width: 0; }
  @container page (width >= 760px) { .word-study { position: sticky; top: var(--s5); } }
  .word-study-full { margin-top: var(--s6); }
  .word-study-full .section-title { margin-top: 0; }

  .ex { display: flex; align-items: flex-start; gap: var(--s3); }
  .lines { flex: 1; min-width: 0; }
  .ex-zh, .mw-zh { font-size: 24px; line-height: 36px; }
  .mw-link { color: var(--primary-ink); text-decoration: underline; text-underline-offset: 4px; text-decoration-thickness: 1.5px; border-radius: var(--s1); }
  .mw-link:hover { text-decoration-thickness: 2px; }
  .ex-py { font-size: var(--fs-md); line-height: var(--lh-md); color: var(--text-2); }
  .ex-vi { margin-top: var(--s1); font-weight: var(--fw-strong); }
  .vi-full { font-size: var(--fs-sm); line-height: var(--lh-sm); }

  .study-card { display: flex; flex-direction: column; gap: var(--s4); }
  .study-btns { display: flex; flex-direction: column; gap: var(--s2); }
  .study-btns:not(.row) .btn { width: 100%; justify-content: flex-start; }
  .study-btns.row { flex-direction: row; }
  .study-meta { display: flex; flex-direction: column; gap: var(--s2); padding-top: var(--s3); box-shadow: inset 0 1px 0 var(--border); }
  .study-progress-head { display: flex; align-items: center; justify-content: space-between; gap: var(--s2); }
  .study-meta .facts { margin: 0; }

  /* Delayed loading skeleton (shown only after 300 ms). */
  .hero-skel { display: grid; grid-template-columns: 168px minmax(0, 1fr); gap: var(--s5); align-items: center; }
  @container page (width < 600px) { .hero-skel { grid-template-columns: minmax(0, 1fr); } }
  .skel-box { width: 168px; height: 168px; border-radius: var(--r-control); }
  .skel-lines { display: flex; flex-direction: column; gap: var(--s3); }
  .skel-py { width: 42%; height: 32px; }
  .skel-vi { width: 68%; height: 24px; }
  .skel-meta { width: 52%; height: 20px; }
</style>
