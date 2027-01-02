<script lang="ts">
  import Icon from '../lib/ui/Icon.svelte';
  import { onMount, tick } from 'svelte';
  import { listen } from '@tauri-apps/api/event';
  import {
    getCurrentWindow, LogicalSize, monitorFromPoint, PhysicalPosition, primaryMonitor, type Monitor,
  } from '@tauri-apps/api/window';
  import { loadLevels, studyPool, wordById } from '../lib/data.ts';
  import { EVENTS, ipc } from '../lib/ipc.ts';
  import { initProgress, progress, saveProgress, today } from '../lib/progress.svelte.ts';
  import { pickNext, recordExposure } from '../lib/scheduler.ts';
  import { openWordAnyEdition, settings, updateSettings } from '../lib/settings.svelte.ts';
  import { speak, speechAvailable } from '../lib/speech/index.ts';
  import { applyTheme } from '../lib/theme/apply.svelte.ts';
  import type { Word } from '../lib/types.ts';
  import Bubble from './Bubble.svelte';
  import { skinFrame, skinPad } from './skins.ts';
  import { boxHeight, boxWidth } from './frames/meadow.ts';
  import { frameWind } from './frames/sway.ts';
  import {
    BASE_BUBBLE_ROOM, SHADOW_PAD, defaultPlacement, snap, spotOf, windowAt,
    type Anchor, type Rect, type Spot,
  } from './geometry.ts';
  import { inQuietWindow, quietWindowEnd } from './quiet.ts';
  import HoverPinyin from '../lib/ui/HoverPinyin.svelte';

  const win = getCurrentWindow();
  const Frame = $derived(settings.petSkinOn ? skinFrame(settings.petSkin) : undefined);

  let ready = $state(false);
  let anchor = $state<Anchor>({ h: 'right' });
  let bubble = $state<{ word: Word; revealed: boolean } | null>(null);
  let menuOpen = $state(false);
  let menuNow = $state(Date.now());
  let sleeping = $state(false);
  /** No word to show: nothing is turned on, or only levels that were re-locked. */
  let nothingOn = $state(false);
  let busy = $state(false);
  let hoveringBubble = false;
  let dragging = false;
  let movedSinceDrag = false;
  /** When a Moved event last arrived, and whether the button has been seen up since the drag began. */
  let lastMoveAt = 0;
  let released = false;
  let dropWatch: ReturnType<typeof setInterval> | undefined;
  let recent: string[] = [];

  let bubbleEl = $state<HTMLElement>();
  let menuEl = $state<HTMLElement>();

  /** Window margin around the bubble for the chosen border skin, or PLAIN_PAD when Skin is off. */
  const pad = $derived(skinPad(settings.petSkinOn ? settings.petSkin : undefined));
  /** Bubble zoom: the grip's value while it is dragged, otherwise the saved one. */
  let liveZoom = $state<number | null>(null);
  const zoom = $derived(liveZoom ?? settings.bubbleScale);
  function onZoom(z: number, done: boolean) {
    liveZoom = done ? null : z;
    if (done && z !== settings.bubbleScale) updateSettings({ bubbleScale: z });
  }

  /** Actual measured CSS height of the panel (.bubble or .nap). */
  let measuredBubbleH = $state(210);
  /** Window height floor with hysteresis so small height drops do not jitter-resize the OS window. */
  let roomH = $state(BASE_BUBBLE_ROOM);
  let lastMargin = '';

  const visible = $derived(settings.petEnabled && !(busy && settings.hideOnFullscreen));
  const baseWinCss = $derived({
    w: boxWidth(pad, zoom),
    h: Math.max(BASE_BUBBLE_ROOM, boxHeight(pad, measuredBubbleH)),
  });
  const winCss = $derived({ w: baseWinCss.w, h: Math.max(baseWinCss.h, roomH) });
  // Full-width bottom strip: snap(), spotOf() and windowAt() keep the window clamped in workArea and bottom-pinned on the taskbar.
  const stripCss = $derived({ w: winCss.w, h: 0 });

  // Packs load once the shared settings unlock them; the main window does the unlocking.
  let loadedOpen = $state(settings.hskOpen);
  $effect(() => {
    const level = settings.hskOpen;
    loadLevels(level).then(() => { if (level > loadedOpen) loadedOpen = level; }, (e) => console.error('HSK pack', level, e));
  });
  const pool = $derived(studyPool(settings.topics, settings.hsk.filter((l) => l <= loadedOpen), settings.hskEdition));
  const starred = $derived(bubble ? !!progress.exposure[bubble.word.id]?.s : false);
  const dueCount = $derived(
    Object.entries(progress.srs).filter(([id, c]) => Date.parse(c.due) <= menuNow && openWordAnyEdition(id)).length,
  );

  const nowMin = () => Date.now() / 60000;

  // ------------------------------------------------------------------ placement
  const workRect = (m: Monitor): Rect => ({
    x: m.workArea.position.x, y: m.workArea.position.y, w: m.workArea.size.width, h: m.workArea.size.height,
  });

  async function monitorForWindow(pos: { x: number; y: number }, scale: number) {
    const cx = pos.x + (winCss.w / 2) * scale;
    const cy = pos.y + (winCss.h / 2) * scale;
    return (await monitorFromPoint(cx, cy)) ?? (await primaryMonitor());
  }

  /** Puts the window where it belongs and remembers the spot. */
  async function settle(snapDistanceCss?: number) {
    const pos = await win.outerPosition();
    const scale = await win.scaleFactor();
    const monitor = await monitorForWindow(pos, scale);
    if (!monitor) return;
    const r = snap({ windowPos: pos, scale, winCss, spriteCss: stripCss, anchor, workArea: workRect(monitor), snapDistanceCss });
    anchor = r.anchor;
    if (Math.abs(r.pos.x - pos.x) > 1 || Math.abs(r.pos.y - pos.y) > 1) {
      await win.setPosition(new PhysicalPosition(r.pos.x, r.pos.y));
    }
    const saved: SavedPlacement = { spot: spotOf(r.pos, scale, winCss, stripCss, r.anchor), anchor: r.anchor };
    try { localStorage.setItem(PLACEMENT_KEY, JSON.stringify(saved)); } catch { /* storage unavailable */ }
  }

  // Saved as the window's left edge and physical bottom, so height changes (.bubble <-> .nap) stay anchored on the taskbar.
  const PLACEMENT_KEY = 'petPlacement2';
  interface SavedPlacement { spot: Spot; anchor: Anchor }

  async function restorePlacement() {
    await win.setSize(new LogicalSize(winCss.w, winCss.h));
    const scale = await win.scaleFactor();
    let saved: SavedPlacement | null = null;
    try { saved = JSON.parse(localStorage.getItem(PLACEMENT_KEY) ?? 'null'); } catch { /* ignore */ }
    if (saved?.spot && (await monitorFromPoint(saved.spot.x + 10, saved.spot.bottom - 10))) {
      anchor = saved.anchor;
      const pos = windowAt(saved.spot, scale, winCss, stripCss, saved.anchor);
      await win.setPosition(new PhysicalPosition(pos.x, pos.y));
      await settle(0);
      return;
    }
    const monitor = await primaryMonitor();
    if (!monitor) return;
    const r = defaultPlacement(workRect(monitor), scale, winCss, stripCss);
    anchor = r.anchor;
    await win.setPosition(new PhysicalPosition(r.pos.x, r.pos.y));
  }

  // ------------------------------------------------------------------ click-through regions
  async function reportHitRects() {
    await tick();
    const rects: Rect[] = [];
    for (const el of [bubbleEl, menuEl]) {
      if (!el) continue;
      rects.push({ x: el.offsetLeft - 4, y: el.offsetTop - 4, w: el.offsetWidth + 8, h: el.offsetHeight + 14 });
    }
    // A border skin's plants/elements take the pointer too (brush, click for the next word, drag).
    for (const el of bubbleEl?.querySelectorAll('.frame .hit') ?? []) {
      const r = el.getBoundingClientRect();
      rects.push({ x: r.x, y: r.y, w: r.width, h: r.height });
    }
    await ipc.setHitRects(rects);
  }

  $effect(() => {
    void [ready, sleeping, nothingOn, bubble, menuOpen, anchor.h, zoom, settings.petSkinOn, settings.petSkin,
      winCss, bubble?.revealed, settings.showExample, settings.showHanviet, settings.theme, settings.mode, settings.customCss, menuBottom];
    reportHitRects();
  });

  $effect(() => {
    // Fit the window to the panel (.bubble or .nap). Grow at once; shrink after a clear drop or on skin/scale change.
    const el = bubbleEl;
    if (!el) return;
    const curPad = pad;
    const curZoom = zoom;
    const key = `${curPad.top},${curPad.bottom},${curZoom}`;
    let marginChanged = key !== lastMargin;
    lastMargin = key;
    const measure = () => {
      const h = Math.ceil(el.offsetHeight);
      if (h <= 0) return;
      measuredBubbleH = h;
      const needed = Math.max(BASE_BUBBLE_ROOM, boxHeight(curPad, h));
      if (needed > roomH || needed < roomH - 60 || marginChanged) roomH = needed;
      marginChanged = false;
      reportHitRects();
    };
    measure();
    const ro = new ResizeObserver(measure);
    ro.observe(el);
    return () => ro.disconnect();
  });

  $effect(() => {
    // A bubble removed under the cursor never gets pointerleave; don't let the flag stick.
    if (!bubble && hoveringBubble) hoveringBubble = false;
  });

  // ------------------------------------------------------------------ scheduler loop
  let tickTimer: ReturnType<typeof setTimeout> | undefined;
  let swapTimer: ReturnType<typeof setTimeout> | undefined;
  let revealTimer: ReturnType<typeof setTimeout> | undefined;
  /** Between two words the bubble stays put; only its content fades out and back in. */
  const SWAP_MS = 1500;
  /** Guess mode: the meaning stays at least this long before the next word. */
  const MIN_ANSWER_SEC = 5;
  let swapping = $state(false);

  function scheduleTick(ms: number) {
    clearTimeout(tickTimer);
    tickTimer = setTimeout(loop, ms);
  }

  /** Set by "Tiếp tục" during quiet hours: stays awake until that quiet window ends or the user pauses again. */
  let quietSkippedUntil = 0;
  function inQuietHours(d = new Date()) {
    return settings.quietEnabled && d.getTime() >= quietSkippedUntil && inQuietWindow(d, settings.quietFrom, settings.quietTo);
  }
  /** Paused from the menu or tray, or in quiet hours: the menu then offers "Tiếp tục". */
  const paused = () => progress.pausedUntil > Date.now() || inQuietHours();

  function goSleep() {
    if (sleeping) return;
    sleeping = true;
    closeBubble();
  }
  function wake() {
    if (!sleeping) return;
    sleeping = false;
  }

  /** Idle this long means nobody is looking: words still change, but the showings do not count. */
  const AWAY_SECS = 60;

  async function loop() {
    if (!settings.petEnabled) return; // re-armed by the effect below when re-enabled
    if (progress.pausedUntil > Date.now() || inQuietHours()) {
      goSleep();
      return scheduleTick(30_000);
    }
    // The system:busy event can fire before this window listens, so the poll sets busy too. While a fullscreen
    // app hides the panel the loop keeps polling, so it comes back even if the event that it closed was missed.
    const sys = await ipc.systemState().catch(() => null);
    if (sys) busy = sys.busy;
    if (!visible) return scheduleTick(5_000);
    if (!shown) return; // visible again this moment: the show effect restarts the loop
    if (busy) return scheduleTick(5_000);
    const idleSecs = sys?.idleSecs ?? 0;
    if (settings.idlePauseMin > 0 && idleSecs > settings.idlePauseMin * 60) {
      goSleep();
      return scheduleTick(3_000);
    }
    wake();
    if (hoveringBubble || menuOpen || dragging) return scheduleTick(3_000);
    advance(idleSecs < AWAY_SECS);
  }

  /** Next word: straight in if no bubble is open, otherwise a short fade inside the open bubble.
   * `seen`: someone is at the computer, so the showing counts. */
  function advance(seen: boolean) {
    clearTimeout(swapTimer);
    clearTimeout(revealTimer);
    scheduleTick(settings.wordSec * 1000 + (bubble ? SWAP_MS : 0));
    if (!bubble) return showNext(seen);
    swapping = true;
    swapTimer = setTimeout(() => { swapping = false; showNext(seen); }, SWAP_MS);
  }

  function showNext(seen: boolean) {
    const now = nowMin();
    menuNow = Date.now();
    const due = Object.entries(progress.srs).filter(([id, c]) => Date.parse(c.due) <= menuNow && openWordAnyEdition(id)).map(([id]) => id);
    const next = pickNext({ pool, exposure: progress.exposure, due, recent, now });
    nothingOn = !next && !pool.length && !due.length;
    if (nothingOn) return closeBubble();
    // No pick from a non-empty pool: a tiny pool whose every word waits out its gap. The word on screen stays;
    // with none on screen, the last one shown comes back, not counted, so the panel never sits empty.
    if (!next && bubble) return;
    const again = next ? undefined : lastShown();
    const pick = next ?? (again && { id: again, reason: 'learning' as const });
    if (!pick) return;
    const word = wordById.get(pick.id);
    if (!word) return;
    const seenBefore = (progress.exposure[pick.id]?.n ?? 0) >= 2;
    const revealed = !(settings.guessFirst && seenBefore);
    bubble = { word, revealed };
    frameWind.gust(10);

    // Only showings someone could see count: not while hidden, switched off or with nobody at the computer.
    if (seen && visible && !again) {
      recordExposure(progress.exposure, pick.id, now);
      progress.seenDays[today()] = (progress.seenDays[today()] ?? 0) + 1;
      saveProgress('exposure');
      saveProgress('seenDays');
    }
    recent = [...recent.slice(-9), pick.id];

    clearTimeout(revealTimer);
    if (!revealed) {
      // A long wait still leaves the meaning on screen for a while before the next word.
      const waitSec = settings.revealSec;
      revealTimer = setTimeout(reveal, waitSec * 1000);
      if (waitSec + MIN_ANSWER_SEC > settings.wordSec) scheduleTick((waitSec + MIN_ANSWER_SEC) * 1000);
    } else {
      autoplay(word);
    }
  }

  /** The pool word shown most recently: this run's last, or after a restart the latest in the saved exposures. */
  function lastShown(): string | undefined {
    const inPool = new Set(pool);
    const last = recent.at(-1);
    if (last && inPool.has(last)) return last;
    let best: string | undefined, t = -Infinity;
    for (const id of pool) {
      const e = progress.exposure[id];
      if (e && e.t > t) { best = id; t = e.t; }
    }
    return best;
  }

  /** In guess mode the word is read only once the meaning shows: hearing it first gives the reading away. */
  function autoplay(word: Word) {
    if (settings.speech.autoplayInPet && speechAvailable()) speak(word.hanzi).catch(() => {});
  }

  function reveal() {
    clearTimeout(revealTimer);
    if (!bubble || bubble.revealed) return;
    bubble = { ...bubble, revealed: true };
    autoplay(bubble.word);
  }

  function closeBubble() {
    clearTimeout(swapTimer);
    clearTimeout(revealTimer);
    swapping = false;
    bubble = null;
  }

  function nextNow() {
    // Hidden by a fullscreen app nobody sees a word, so tray "next" does nothing then.
    if (!visible) return;
    sleeping = false;
    advance(true);
  }

  function openQuickPractice() {
    menuNow = Date.now();
    const hasDue = Object.entries(progress.srs).some(([id, c]) => Date.parse(c.due) <= menuNow && openWordAnyEdition(id));
    if (hasDue) { ipc.openMain('/review'); return; }
    const topic = bubble?.word.topics[0];
    ipc.openMain(topic ? `/quiz/cloze/topic/${encodeURIComponent(topic)}` : '/quiz/type');
  }

  // ------------------------------------------------------------------ exposure edits (this window owns them)
  function patchExposure(id: string, patch: { known?: boolean; starred?: boolean }) {
    const e = progress.exposure[id] ?? { n: 0, t: nowMin() };
    const next = { ...e };
    if (patch.known !== undefined) { if (patch.known) next.k = 1; else delete next.k; }
    if (patch.starred !== undefined) { if (patch.starred) next.s = 1; else delete next.s; }
    progress.exposure[id] = next;
    saveProgress('exposure');
  }

  // ------------------------------------------------------------------ pointer: click vs drag
  let down: { x: number; y: number } | null = null;

  // Drag starts from the skin frame or from any part of the bubble that is not a button.
  function onDragDown(e: PointerEvent) {
    if (e.button !== 0) return;
    down = { x: e.screenX, y: e.screenY };
    menuOpen = false;
  }
  function onDragMove(e: PointerEvent) {
    if (!down || !(e.buttons & 1)) return;
    if (Math.hypot(e.screenX - down.x, e.screenY - down.y) < 4) return;
    down = null;
    dragging = true;
    movedSinceDrag = false;
    released = false;
    frameWind.dragStart();
    watchDrop();
    win.startDragging();
  }
  /** No drag-end event exists, and Windows stops passing Moved events to the page a moment into a drag, while
   * window.screenX/screenY keep following the window. The drop is when both have been still: briefly once the button
   * has been seen up, longer otherwise, since the drag may only be paused with the button held. */
  function watchDrop() {
    clearInterval(dropWatch);
    let sx = screenX, sy = screenY, still = performance.now();
    dropWatch = setInterval(async () => {
      const now = performance.now();
      if (screenX !== sx || screenY !== sy) { sx = screenX; sy = screenY; still = now; movedSinceDrag = true; }
      if (now - Math.max(still, lastMoveAt) < (released ? 300 : 1500)) return;
      clearInterval(dropWatch);
      dropWatch = undefined;
      if (!dragging) return;
      if (movedSinceDrag) await settle();
      dragging = false;
    }, 50);
  }
  function onFrameUp() {
    if (!down) return;
    down = null;
    resume();
  }
  function resume() {
    if (sleeping) { endPause(); wake(); }
    nextNow();
  }
  /** Ends a menu or tray pause; in quiet hours also stays awake until that quiet window ends. */
  function endPause() {
    if (progress.pausedUntil) { progress.pausedUntil = 0; saveProgress('pausedUntil'); }
    const now = new Date();
    if (settings.quietEnabled && inQuietWindow(now, settings.quietFrom, settings.quietTo)) quietSkippedUntil = quietWindowEnd(now, settings.quietTo);
  }
  function openContextMenu(e: MouseEvent) {
    e.preventDefault();
    menuNow = Date.now();
    menuOpen = !menuOpen;
  }

  // ------------------------------------------------------------------ menu actions
  let menuHeight = $state(0);
  /** Clamped strictly inside .stage at every zoom and panel height (including .nap). */
  const menuBottom = $derived(
    Math.max(6, Math.min(SHADOW_PAD, winCss.h - menuHeight - SHADOW_PAD)),
  );

  async function pauseFor(minutes: number) {
    menuOpen = false;
    if (!minutes) {
      endPause();
      wake();
      nextNow();
      return;
    }
    // Pausing again also ends a "Tiếp tục" given during quiet hours.
    quietSkippedUntil = 0;
    progress.pausedUntil = Date.now() + minutes * 60_000;
    goSleep();
    await saveProgress('pausedUntil');
  }
  async function hidePet() {
    menuOpen = false;
    await updateSettings({ petEnabled: false });
  }
  async function toggleSkin() {
    menuOpen = false;
    await updateSettings({ petSkinOn: !settings.petSkinOn });
  }

  // ------------------------------------------------------------------ lifecycle
  let shown = false;
  $effect(() => {
    // The only place that shows/hides the window: panel toggled (here, tray, settings) or a
    // fullscreen app appearing/leaving. Re-showing always restarts the scheduler loop.
    if (!ready) return;
    if (visible) {
      if (!shown) {
        shown = true;
        win.show();
        scheduleTick(1500);
      }
    } else {
      if (shown) {
        shown = false;
        closeBubble();
        win.hide();
      }
      // Hidden by a fullscreen app (also one open at start-up) the loop only polls until it closes;
      // switched off, the loop stops at once.
      scheduleTick(5_000);
    }
  });

  /** Resize for a new zoom or skin switch, keeping the bottom corner on the anchored side put. */
  async function resizeKeepingCorner() {
    const pos = await win.outerPosition();
    const size = await win.outerSize();
    const scale = await win.scaleFactor();
    await win.setSize(new LogicalSize(winCss.w, winCss.h));
    const w = Math.round(winCss.w * scale), h = Math.round(winCss.h * scale);
    const x = anchor.h === 'right' ? pos.x + size.width - w : pos.x;
    await win.setPosition(new PhysicalPosition(x, pos.y + size.height - h));
    await settle();
  }
  let lastWin = '';
  // One resize at a time, each reading the window as the previous one left it; click-through rects are
  // reported once the window has its new size.
  let resizing = Promise.resolve();
  $effect(() => {
    const key = `${winCss.w}x${winCss.h}`;
    if (!ready || key === lastWin) return;
    lastWin = key;
    resizing = resizing.then(resizeKeepingCorner).then(reportHitRects, (e) => console.error('pet resize', e));
  });

  onMount(() => {
    const unlisten: Promise<() => void>[] = [];
    (async () => {
      await initProgress();
      applyTheme();
      // A fullscreen app already open at start-up: its system:busy event may have gone out before we listened.
      const sys = await ipc.systemState().catch(() => null);
      if (sys) busy = sys.busy;
      await restorePlacement();
      lastWin = `${winCss.w}x${winCss.h}`;
      ready = true;
    })();

    let moveTimer: ReturnType<typeof setTimeout> | undefined;
    unlisten.push(win.onMoved(() => {
      lastMoveAt = performance.now();
      movedSinceDrag = true;
      // During a drag the drop watch decides when to snap; snapping mid-drag would yank the window from the cursor.
      if (dragging) return;
      clearTimeout(moveTimer);
      moveTimer = setTimeout(settle, 250);
    }));
    const onPointer = (e: PointerEvent) => { if (dragging && !(e.buttons & 1)) released = true; };
    window.addEventListener('pointermove', onPointer);
    unlisten.push(win.onScaleChanged(() => settle()));
    unlisten.push(listen<string>(EVENTS.trayCommand, ({ payload }) => {
      if (payload === 'toggle-pet') updateSettings({ petEnabled: !settings.petEnabled });
      else if (payload === 'next') { if (!settings.petEnabled) updateSettings({ petEnabled: true }); nextNow(); }
      else if (payload === 'pause') pauseFor(30);
      else if (payload === 'resume') pauseFor(0);
    }));
    unlisten.push(listen<boolean>(EVENTS.systemBusy, ({ payload }) => (busy = payload)));
    unlisten.push(listen<{ id: string; known?: boolean; starred?: boolean }>(EVENTS.exposurePatch, ({ payload }) =>
      patchExposure(payload.id, payload),
    ));
    const onBlur = () => (menuOpen = false);
    window.addEventListener('blur', onBlur);

    return () => {
      unlisten.forEach((u) => u.then((f) => f()));
      window.removeEventListener('blur', onBlur);
      window.removeEventListener('pointermove', onPointer);
      clearInterval(dropWatch);
      clearTimeout(tickTimer);
      clearTimeout(swapTimer);
      clearTimeout(revealTimer);
    };
  });
</script>

<div class="stage" style:width="{winCss.w}px" style:height="{winCss.h}px">
  {#if bubble || sleeping || nothingOn}
    <div
      class="bubble-slot"
      bind:this={bubbleEl}
      role="presentation"
      style:left="{pad.side}px"
      style:top="{pad.top}px"
      oncontextmenu={openContextMenu}
    >
      {#if bubble}
        {#if Frame}<div class="frame" aria-hidden="true" style:inset="{-pad.top}px {-pad.side}px {-pad.bottom}px"><Frame ondown={onDragDown} onmove={onDragMove} onup={onFrameUp} /></div>{/if}
        <Bubble
          word={bubble.word}
          revealed={bubble.revealed}
          {swapping}
          {anchor}
          {starred}
          canSpeak={speechAvailable()}
          tail={false}
          showHanviet={settings.showHanviet}
          showExample={settings.showExample}
          onopen={() => ipc.openMain(`/word/${encodeURIComponent(bubble!.word.id)}`)}
          onspeak={() => bubble && speak(bubble.word.hanzi).catch(() => {})}
          onsetupvoice={() => ipc.openMain('/settings/voice')}
          onpractice={openQuickPractice}
          onhandledown={onDragDown}
          onhandlemove={onDragMove}
          onknown={() => { if (bubble) patchExposure(bubble.word.id, { known: true }); nextNow(); }}
          onstar={() => { if (!bubble) return; patchExposure(bubble.word.id, { starred: !starred }); }}
          onreveal={reveal}
          onhover={(inside) => { hoveringBubble = inside; if (inside) frameWind.gust(5); }}
          {zoom}
          onzoom={onZoom}
        />
      {:else if !sleeping}
        <button class="nap" style:zoom={zoom === 1 ? null : zoom} onclick={() => ipc.openMain('/topics')}><Icon name="bell" /> Chưa bật chủ đề nào, bấm để chọn chủ đề</button>
      {:else}
        <button class="nap" style:zoom={zoom === 1 ? null : zoom} onclick={resume}><Icon name="pet-sleep" /> Đang tạm dừng, bấm để tiếp tục</button>
      {/if}
    </div>
  {/if}

  {#if menuOpen}
    <div
      class="menu"
      bind:this={menuEl}
      onanimationend={reportHitRects}
      role="menu"
      tabindex="-1"
      style:left={anchor.h === 'left' ? `${pad.side + 6}px` : null}
      style:right={anchor.h === 'right' ? `${pad.side + 6}px` : null}
      style:bottom="{menuBottom}px"
      bind:offsetHeight={menuHeight}
    >
      <button role="menuitem" onclick={() => { menuOpen = false; nextNow(); }}><Icon name="pet-next" /> Từ tiếp theo</button>
      {#if dueCount > 0}
        <button role="menuitem" onclick={() => { menuOpen = false; ipc.openMain('/review'); }}><Icon name="nav-review" /> Ôn tập ({dueCount} thẻ)</button>
      {/if}
      {#if bubble}
        <button role="menuitem" onclick={() => { const id = bubble!.word.id; menuOpen = false; ipc.openMain(`/write/word/${encodeURIComponent(id)}`); }}><Icon name="write" /> Tập viết “{bubble.word.hanzi}”</button>
      {/if}
      {#if paused()}
        <button role="menuitem" onclick={() => pauseFor(0)}><Icon name="play" /> Tiếp tục</button>
      {:else}
        <button role="menuitem" onclick={() => pauseFor(30)}><Icon name="pet-sleep" /> Tạm dừng 30 phút</button>
      {/if}
      <button role="menuitem" onclick={() => { menuOpen = false; ipc.openMain(); }}><Icon name="pet-open" /> Mở Tiểu Mai</button>
      <button role="menuitem" onclick={toggleSkin}><Icon name={settings.petSkinOn ? 'pet-hide-character' : 'pet-show-character'} /> {settings.petSkinOn ? 'Tắt Skin' : 'Bật Skin'}</button>
      <button role="menuitem" onclick={hidePet}><Icon name="pet-hide" /> Ẩn bảng gợi ý</button>
    </div>
  {/if}
</div>

<HoverPinyin dictionaryOnly />

<!-- A press on the bubble that never became a drag must not linger. -->
<svelte:window onpointerup={() => (down = null)} />

<style>
  :global(html), :global(body) {
    background: transparent !important;
    user-select: none;
  }
  .stage {
    position: relative;
    overflow: hidden;
    /* small enough to fit in SHADOW_PAD: past the window edge a shadow is cut off in a hard line */
    --pet-shadow: 0 2px 9px rgba(0, 0, 0, 0.22);
  }
  .bubble-slot {
    position: absolute;
    z-index: 1;
    isolation: isolate;
  }
  /* A skin's border: the bubble plus the skin's margin, which is the window once it has fitted the bubble. */
  .frame {
    position: absolute;
    z-index: -1;
    pointer-events: none;
  }
  .nap {
    display: flex;
    align-items: center;
    gap: var(--s2);
    width: 264px;
    min-height: 64px;
    border: 0;
    padding: var(--s3) var(--s4) var(--s3) var(--s3);
    border-radius: var(--radius);
    background: var(--bubble-bg);
    color: var(--bubble-text);
    box-shadow: inset 0 0 0 2px var(--bubble-border), inset 0 3px 0 0 rgb(255 255 255 / .55), var(--pet-shadow);
    font-size: 14px;
    line-height: 20px;
    font-weight: 700;
    text-align: left;
    text-wrap: balance;
    cursor: pointer;
    transition: background var(--fade) var(--ease-out);
  }
  :global(:root[data-theme='dark']) .nap {
    box-shadow: inset 0 0 0 2px var(--bubble-border), inset 0 3px 0 0 rgb(255 255 255 / .08), var(--pet-shadow);
  }
  .nap:hover { background: color-mix(in srgb, var(--primary) 12%, var(--bubble-bg)); }
  .nap:active { background: color-mix(in srgb, var(--primary) 20%, var(--bubble-bg)); }
  /* Inside the pill's own ring: outside it would sit on the bare desktop. */
  .nap:focus-visible { outline: 2px solid var(--primary-ink); outline-offset: -6px; }
  .menu {
    position: absolute;
    z-index: 3;
    display: flex;
    flex-direction: column;
    min-width: 176px;
    max-height: calc(100% - 12px);
    overflow-y: auto;
    padding: 6px;
    border-radius: var(--radius);
    background: var(--bubble-bg);
    box-shadow: inset 0 0 0 2px var(--bubble-border), var(--pet-shadow);
    animation: pop var(--quick) var(--ease-out);
  }
  /* 6 px in from a 20 px corner. */
  .menu button { display: flex; align-items: center; gap: var(--s2); height: 32px; padding: 0 10px; border: 0; border-radius: calc(var(--radius) - 6px); background: none; color: var(--bubble-text); font-size: 14px; line-height: 20px; font-weight: 700; text-align: left; white-space: nowrap; cursor: pointer; transition: background var(--fade) var(--ease-out); }
  .menu button:hover { background: color-mix(in srgb, var(--primary) 14%, transparent); }
  .menu button:disabled { opacity: .45; background: none; }
  .menu button:active { background: color-mix(in srgb, var(--primary) 22%, transparent); }
  .menu button:focus-visible { outline: 2px solid var(--primary-ink); outline-offset: -2px; }
  @keyframes pop { from { transform: scale(.96); opacity: 0; } }
</style>
