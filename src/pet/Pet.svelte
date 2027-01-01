<script lang="ts">
  import Icon from '../lib/ui/Icon.svelte';
  import { flushSync, onMount, tick } from 'svelte';
  import { listen } from '@tauri-apps/api/event';
  import {
    getCurrentWindow, LogicalSize, monitorFromPoint, PhysicalPosition, primaryMonitor, type Monitor,
  } from '@tauri-apps/api/window';
  import { loadLevels, studyPool, wordById } from '../lib/data.ts';
  import { EVENTS, ipc } from '../lib/ipc.ts';
  import { initProgress, progress, saveProgress, today } from '../lib/progress.svelte.ts';
  import { pickNext, recordExposure } from '../lib/scheduler.ts';
  import { openWordAnyEdition, settings, updateSettings } from '../lib/settings.svelte.ts';
  import { onSpeech, speak, speechAvailable } from '../lib/speech/index.ts';
  import Rig from '../lib/rig/Rig.svelte';
  import { FRAME, displayScale, loadRig, type HitRect } from '../lib/rig/load.ts';
  import { applyTheme } from '../lib/theme/apply.svelte.ts';
  import type { Word } from '../lib/types.ts';
  import Bubble from './Bubble.svelte';
  import { PLAIN_PAD, skinFrame, skinPad } from './skins.ts';
  import { boxHeight, boxWidth } from './frames/meadow.ts';
  import { frameWind } from './frames/sway.ts';
  import {
    BASE_BUBBLE_ROOM, SHADOW_PAD, bubbleInset, canCross, defaultPlacement, snap, spotOf, spriteOffset, windowAt, windowSize, type Anchor, type Rect, type Spot,
  } from './geometry.ts';
  import { createMovePlan, type Move } from './moves.ts';
  import { inQuietWindow, quietWindowEnd } from './quiet.ts';
  import HoverPinyin from '../lib/ui/HoverPinyin.svelte';

  const win = getCurrentWindow();
  // The rig plays the motion spec's state machine; every app event below is one of spec.stateMachine.events.
  let rig = $state<ReturnType<typeof Rig>>();
  const emit = (name: string, data?: object) => rig?.emit(name, data);
  // The rig mounts a tick after `ready`, so the start event goes out once it exists (it queues until drawn).
  let appStarted = false;
  $effect(() => { if (rig && !appStarted) { appStarted = true; rig.emit('appStart'); } });
  /** A rebuilt or fresh rig scheduler starts awake with no menu: tell it what is held now. */
  function resendHeldState() {
    if (sleeping) emit('longIdle');
    if (menuOpen) emit('menuOpen');
  }
  // True while the rig draws: the character's click-through rect is reported only then, so a canvas that
  // failed or lost its context never blocks clicks to what is underneath.
  let drawing = $state(false);
  /** The character stands beside the bubble only with the skin switch on and her skin chosen; other skins are borders. */
  const character = $derived(settings.petSkinOn && settings.petSkin === 'assistant');
  const Frame = $derived(settings.petSkinOn ? skinFrame(settings.petSkin) : undefined);
  $effect(() => { if (!character) drawing = false; });

  let ready = $state(false);
  let anchor = $state<Anchor>({ h: 'right' });
  let bubble = $state<{ word: Word; revealed: boolean } | null>(null);
  let menuOpen = $state(false);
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

  let spriteEl = $state<HTMLElement>();
  let bubbleEl = $state<HTMLElement>();
  let menuEl = $state<HTMLElement>();

  /** Visible character box inside the frame, known once rig.json has loaded. */
  let hit = $state<HitRect>({ x: 0, y: 0, w: 1, h: 1 });
  const spriteScale = $derived(displayScale(settings.petScale));
  // With the character hidden, the window holds only the bubble. The "sprite" then becomes a
  // zero-height strip along the window bottom, so placement and snapping keep working unchanged.
  /** Margin around the bubble without the character: the shadow's, or more for a border skin that needs it. */
  const pad = $derived(skinPad(settings.petSkinOn ? settings.petSkin : undefined));
  /** Bubble zoom: the grip's value while it is dragged, otherwise the saved one. */
  let liveZoom = $state<number | null>(null);
  const zoom = $derived(liveZoom ?? settings.bubbleScale);
  function onZoom(z: number, done: boolean) {
    liveZoom = done ? null : z;
    if (done && z !== settings.bubbleScale) updateSettings({ bubbleScale: z });
  }
  const BUBBLE_ONLY_W = $derived(boxWidth(pad, zoom));
  /** Grows when a bubble (long meaning, example sentence) needs more height than the default. */
  let bubbleRoom = $state(BASE_BUBBLE_ROOM);
  let lastMargin = '';
  const spriteCss = $derived(
    !character ? { w: BUBBLE_ONLY_W, h: 0 }
    : { w: Math.round(FRAME.w * spriteScale), h: Math.round(FRAME.h * spriteScale) },
  );
  // The art faces the image right; on the right edge it is mirrored so she looks toward the middle of the screen.
  const mirror = $derived(anchor.h === 'right');
  const visible = $derived(settings.petEnabled && !(busy && settings.hideOnFullscreen));
  const winCss = $derived(character ? windowSize(spriteCss, bubbleRoom, zoom) : { w: BUBBLE_ONLY_W, h: bubbleRoom });
  const slotInset = $derived(character ? bubbleInset(winCss, spriteCss, bubbleRoom) : { side: pad.side, top: pad.top, tail: 0 });
  const offset = $derived(spriteOffset(anchor, winCss, spriteCss));
  // Packs load once the shared settings unlock them; the main window does the unlocking.
  let loadedOpen = $state(settings.hskOpen);
  $effect(() => {
    const level = settings.hskOpen;
    loadLevels(level).then(() => { if (level > loadedOpen) loadedOpen = level; }, (e) => console.error('HSK pack', level, e));
  });
  const pool = $derived(studyPool(settings.topics, settings.hsk.filter((l) => l <= loadedOpen), settings.hskEdition));
  const starred = $derived(bubble ? !!progress.exposure[bubble.word.id]?.s : false);

  const nowMin = () => Date.now() / 60000;

  // ------------------------------------------------------------------ placement
  const workRect = (m: Monitor): Rect => ({
    x: m.workArea.position.x, y: m.workArea.position.y, w: m.workArea.size.width, h: m.workArea.size.height,
  });

  async function monitorForSprite(pos: { x: number; y: number }, scale: number) {
    const cx = pos.x + (offset.x + spriteCss.w / 2) * scale;
    const cy = pos.y + (offset.y + spriteCss.h / 2) * scale;
    return (await monitorFromPoint(cx, cy)) ?? (await primaryMonitor());
  }

  /** Puts the window where it belongs and remembers the spot. She keeps her side of the bubble while it fits there. */
  async function settle(snapDistanceCss?: number) {
    const pos = await win.outerPosition();
    const scale = await win.scaleFactor();
    const monitor = await monitorForSprite(pos, scale);
    if (!monitor) return;
    const r = snap({ windowPos: pos, scale, winCss, spriteCss, anchor, workArea: workRect(monitor), keepSide: character, snapDistanceCss });
    anchor = r.anchor;
    if (Math.abs(r.pos.x - pos.x) > 1 || Math.abs(r.pos.y - pos.y) > 1) {
      await win.setPosition(new PhysicalPosition(r.pos.x, r.pos.y));
    }
    const saved: SavedPlacement = { spot: spotOf(r.pos, scale, winCss, spriteCss, r.anchor), anchor: r.anchor };
    try { localStorage.setItem(PLACEMENT_KEY, JSON.stringify(saved)); } catch { /* storage unavailable */ }
  }

  // Saved as where her feet are, not as the window's top-left: the window's height follows the bubble, so a
  // top-left restored with another height leaves her floating. 'petPlacement' holds top-left values; not read.
  const PLACEMENT_KEY = 'petPlacement2';
  interface SavedPlacement { spot: Spot; anchor: Anchor }

  async function restorePlacement() {
    await win.setSize(new LogicalSize(winCss.w, winCss.h));
    const scale = await win.scaleFactor();
    let saved: SavedPlacement | null = null;
    try { saved = JSON.parse(localStorage.getItem(PLACEMENT_KEY) ?? 'null'); } catch { /* ignore */ }
    if (saved?.spot && (await monitorFromPoint(saved.spot.x + 10, saved.spot.bottom - 10))) {
      anchor = saved.anchor;
      const pos = windowAt(saved.spot, scale, winCss, spriteCss, saved.anchor);
      await win.setPosition(new PhysicalPosition(pos.x, pos.y));
      await settle(0);
      return;
    }
    const monitor = await primaryMonitor();
    if (!monitor) return;
    const r = defaultPlacement(workRect(monitor), scale, winCss, spriteCss);
    anchor = r.anchor;
    await win.setPosition(new PhysicalPosition(r.pos.x, r.pos.y));
  }

  // ------------------------------------------------------------------ moves with the bubble
  const plan = createMovePlan();
  const stillness = matchMedia('(prefers-reduced-motion: reduce)');
  /** There is room on screen on the bubble's other side. Checked before each word and when the menu opens. */
  let roomAcross = $state(false);
  async function lookAcross() {
    const pos = await win.outerPosition();
    const scale = await win.scaleFactor();
    const monitor = await monitorForSprite(pos, scale);
    return (roomAcross = !!monitor && character && canCross({ windowPos: pos, scale, winCss, spriteCss, anchor, workArea: workRect(monitor) }));
  }
  /** Plays a move if she is at rest beside an open bubble. `onrelease` runs as she lets go of the bubble. */
  async function play(name: Move, { onrelease, patience }: { onrelease?: () => void; patience?: number } = {}): Promise<boolean> {
    if (!rig || !drawing) return false;
    let el: HTMLElement | undefined, origin = '';
    return rig.perform({
      name,
      place: () => {
        const box = bubbleEl?.querySelector<HTMLElement>('.bubble');
        if (!box || !bubble || sleeping || dragging || !visible) return null;
        el = bubbleEl!;
        const slot = el.getBoundingClientRect(), b = box.getBoundingClientRect();
        origin = `${b.x + b.width / 2 - slot.x}px ${b.y + b.height / 2 - slot.y}px`;
        return { stage: { w: winCss.w, h: winCss.h }, panel: { x: b.x, y: b.y, w: b.width, h: b.height, r: (parseFloat(getComputedStyle(box).borderTopLeftRadius) || 0) * zoom } };
      },
      onpanel: (x, y, rot) => {
        if (!el) return;
        el.style.transformOrigin = origin;
        el.style.transform = x || y || rot ? `translate(${x.toFixed(2)}px, ${y.toFixed(2)}px) rotate(${rot.toFixed(3)}deg)` : '';
      },
      onrelease,
      patience,
      ondone: (crossed, cut) => {
        if (!crossed) return;
        anchor = { h: anchor.h === 'left' ? 'right' : 'left' };
        // in this task, so the sprite's slot and mirroring change in the same paint as the canvas; not allowed in the
        // effects that cut a move short
        if (!cut) flushSync();
        settle(0);
      },
    });
  }
  /** To the bubble's other side: along its top edge, or at once when the system asks for less motion. */
  async function swingAcross() {
    if (!(await lookAcross())) return;
    if (!stillness.matches) { await play('swing', { patience: 8000 }); return; }
    anchor = { h: anchor.h === 'left' ? 'right' : 'left' };
    await settle(0);
  }

  // ------------------------------------------------------------------ click-through regions
  async function reportHitRects() {
    await tick();
    const rects = [];
    if (spriteEl && drawing) {
      const r = spriteEl.getBoundingClientRect();
      const hx = mirror ? 1 - hit.x - hit.w : hit.x;
      rects.push({ x: r.x + r.width * hx, y: r.y + r.height * hit.y, w: r.width * hit.w, h: r.height * hit.h });
    }
    for (const el of [bubbleEl, menuEl]) {
      if (!el) continue;
      const r = el.getBoundingClientRect();
      rects.push({ x: r.x - 4, y: r.y - 4, w: r.width + 8, h: r.height + 14 });
    }
    // A border skin's plants take the pointer too (brush, click for the next word, drag).
    for (const el of bubbleEl?.querySelectorAll('.frame .hit') ?? []) {
      const r = el.getBoundingClientRect();
      rects.push({ x: r.x, y: r.y, w: r.width, h: r.height });
    }
    await ipc.setHitRects(rects);
  }
  // A new window size reports again once the resize is applied (see resizing below), and the bubble's own size
  // changes (example line, Hán Việt, theme, custom CSS) through its ResizeObserver.
  $effect(() => {
    void [ready, drawing, hit, mirror, sleeping, nothingOn, bubble, menuOpen, anchor.h, spriteCss, bubble?.revealed, character,
      bubbleRoom, settings.showExample, settings.showHanviet, settings.theme, settings.mode, settings.customCss, menuBottom];
    reportHitRects();
  });
  $effect(() => {
    // Fit the window to the bubble. Grow at once; shrink only after a clear drop so the window
    // does not resize on every word.
    const el = bubbleEl;
    if (!el) return;
    // Read here so a skin change re-runs the effect; a new margin then fits exactly instead of waiting for a clear drop.
    const margin = character ? PLAIN_PAD : pad;
    const key = `${margin.top},${margin.bottom},${zoom}`;
    let marginChanged = key !== lastMargin;
    lastMargin = key;
    const ro = new ResizeObserver(() => {
      const needed = boxHeight(margin, Math.ceil(el.offsetHeight));
      if (needed > bubbleRoom || needed < bubbleRoom - 60 || marginChanged) bubbleRoom = Math.max(BASE_BUBBLE_ROOM, needed);
      marginChanged = false;
      reportHitRects();
    });
    ro.observe(el);
    return () => ro.disconnect();
  });
  $effect(() => {
    // A bubble removed under the cursor never gets pointerleave; don't let the flag stick.
    if (!bubble) hoveringBubble = false;
  });
  let menuWas = false;
  $effect(() => {
    // Open from the context menu; closed by an item, a blur or a drag start. She glances at the menu meanwhile.
    if (menuOpen === menuWas) return;
    menuWas = menuOpen;
    if (menuOpen) lookAcross();
    emit(menuOpen ? 'menuOpen' : 'menuClose');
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

  /** Set by "Tiếp tục" during quiet hours: she stays awake until that quiet window ends or the user pauses again. */
  let quietSkippedUntil = 0;
  function inQuietHours(d = new Date()) {
    return settings.quietEnabled && d.getTime() >= quietSkippedUntil && inQuietWindow(d, settings.quietFrom, settings.quietTo);
  }
  /** Paused from the menu or tray, or in quiet hours: the menu then offers "Tiếp tục". */
  const paused = () => progress.pausedUntil > Date.now() || inQuietHours();

  /** Sleep is a state the rig holds until userBack; it is sent once, never while already asleep. */
  function goSleep(why: 'longIdle' | 'quietHours') {
    if (sleeping) return;
    sleeping = true;
    closeBubble();
    emit(why);
  }
  function wake() {
    if (!sleeping) return;
    sleeping = false;
    emit('userBack');
  }

  /** Idle this long means nobody is looking: words still change, but the showings do not count. */
  const AWAY_SECS = 60;

  async function loop() {
    if (!settings.petEnabled) return; // re-armed by the effect below when re-enabled
    if (progress.pausedUntil > Date.now() || inQuietHours()) {
      goSleep('quietHours');
      return scheduleTick(30_000);
    }
    // The system:busy event can fire before this window listens, so the poll sets busy too. While a fullscreen
    // app hides her the loop keeps polling, so she comes back even if the event that it closed was missed.
    const sys = await ipc.systemState().catch(() => null);
    if (sys) busy = sys.busy;
    if (!visible) return scheduleTick(5_000);
    if (!shown) return; // visible again this moment: the show effect restarts the loop
    if (busy) return scheduleTick(5_000);
    const idleSecs = sys?.idleSecs ?? 0;
    if (settings.idlePauseMin > 0 && idleSecs > settings.idlePauseMin * 60) {
      goSleep('longIdle');
      return scheduleTick(3_000);
    }
    wake();
    if (hoveringBubble || menuOpen || dragging) return scheduleTick(3_000);
    advance(idleSecs < AWAY_SECS);
  }

  /** Next word: straight in if no bubble is open, otherwise a short fade inside the open bubble.
   * `seen`: someone is at the computer, so the showing counts. */
  async function advance(seen: boolean) {
    clearTimeout(swapTimer);
    clearTimeout(hugTimer);
    scheduleTick(settings.wordSec * 1000 + (bubble ? SWAP_MS : 0));
    if (!bubble) return showNext(seen);
    swapping = true;
    swapTimer = setTimeout(() => { showNext(seen); swapping = false; }, SWAP_MS);
    if (!seen || !drawing || stillness.matches || rig?.moving()) return;
    const move = plan.next({ swing: await lookAcross() });
    if (!move || !swapping) return;
    if (move === 'hug') { hugNext = true; return; }
    // She swings across while the bubble is blank, and the next word appears as she lets go.
    const waiting = swapTimer;
    const playing = await play('swing', { onrelease: () => {
      if (!swapping || swapTimer !== waiting) return;
      showNext(seen);
      swapping = false;
      scheduleTick(settings.wordSec * 1000);
    } });
    if (playing && swapTimer === waiting) { clearTimeout(swapTimer); scheduleTick(settings.wordSec * 1000 + 8000); }
  }

  /** The next word gets a hug instead of her presenting it. */
  let hugNext = false;
  let hugTimer: ReturnType<typeof setTimeout> | undefined;
  const HUG_AFTER_MS = 600;

  function showNext(seen: boolean) {
    const now = nowMin();
    const due = Object.entries(progress.srs).filter(([id, c]) => Date.parse(c.due) <= Date.now() && openWordAnyEdition(id)).map(([id]) => id);
    const next = pickNext({ pool, exposure: progress.exposure, due, recent, now });
    nothingOn = !next && !pool.length && !due.length;
    if (nothingOn) return closeBubble();
    // No pick from a non-empty pool: a tiny pool whose every word waits out its gap. The word on screen stays;
    // with none on screen, the last one shown comes back, not counted, so she never stands there empty.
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

    // Guess mode: she ponders (chin on hand) while the learner tries to recall the meaning.
    const hug = hugNext && revealed;
    if (hug) { hugNext = false; clearTimeout(hugTimer); hugTimer = setTimeout(() => play('hug'), HUG_AFTER_MS); }
    else emit(revealed ? 'wordShownRevealed' : 'wordShownGuess');
    clearTimeout(revealTimer);
    if (!revealed) {
      // A long wait still leaves the meaning on screen for a while before the next word.
      const waitSec = settings.revealSec;
      revealTimer = setTimeout(reveal, waitSec * 1000);
      if (waitSec + MIN_ANSWER_SEC > settings.wordSec) scheduleTick((waitSec + MIN_ANSWER_SEC) * 1000);
    }
    else autoplay(word);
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
    if (!bubble || bubble.revealed) return;
    bubble = { ...bubble, revealed: true };
    emit('reveal');
    autoplay(bubble.word);
  }

  function closeBubble() {
    clearTimeout(swapTimer);
    clearTimeout(hugTimer);
    rig?.cancelMove();
    swapping = false;
    bubble = null;
  }

  function nextNow() {
    // Hidden by a fullscreen app nobody sees a word, so tray "next" does nothing then.
    if (!visible) return;
    // While asleep the rig treats this as a userBack (wake, then wave); otherwise it is nothing.
    sleeping = false;
    emit('nextNow');
    advance(true);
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

  // Drag starts from the character or from any part of the bubble that is not a button.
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
    rig?.cancelMove();
    emit('dragStart');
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
      emit('dragEnd');
      if (movedSinceDrag) backToEdge();
    }, 50);
  }
  /** Dropped on the other half of the screen she keeps her side of the bubble, then swings to the one nearer the edge. */
  let edgeTimer: ReturnType<typeof setTimeout> | undefined;
  const EDGE_AFTER_MS = 1600;
  function backToEdge() {
    clearTimeout(edgeTimer);
    edgeTimer = setTimeout(async () => {
      if (!character || dragging) return;
      const pos = await win.outerPosition(), scale = await win.scaleFactor(), m = await monitorForSprite(pos, scale);
      if (!m) return;
      const w = workRect(m), mid = pos.x + (winCss.w / 2) * scale;
      if ((mid > w.x + w.w / 2 ? 'right' : 'left') !== anchor.h) await swingAcross();
    }, EDGE_AFTER_MS);
  }
  function onSpriteUp() {
    if (!down) return;
    down = null;
    resume();
  }
  function resume() {
    emit('click');
    if (sleeping) { endPause(); wake(); }
    nextNow();
  }
  /** Ends a menu or tray pause; in quiet hours she also stays awake until that quiet window ends. */
  function endPause() {
    if (progress.pausedUntil) { progress.pausedUntil = 0; saveProgress('pausedUntil'); }
    const now = new Date();
    if (settings.quietEnabled && inQuietWindow(now, settings.quietFrom, settings.quietTo)) quietSkippedUntil = quietWindowEnd(now, settings.quietTo);
  }
  function onSpriteEnter() {
    emit('hoverEnter');
  }

  // ------------------------------------------------------------------ menu actions
  let menuHeight = $state(0);
  /** Beside her chest, but never past the window's top: at sizes Vừa and Lớn a 250 px window cut the menu off. */
  const menuBottom = $derived(Math.max(
    SHADOW_PAD,
    // Its top edge stays clear of the bubble's top edge (24px lower), so the two outlines never merge.
    Math.min(character ? spriteCss.h * 0.45 : 6, winCss.h - menuHeight - (slotInset.top + 24)),
  ));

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
    goSleep('quietHours');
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
  let shown = false, hiddenBefore = false;
  $effect(() => {
    // The only place that shows/hides the window: assistant toggled (here, tray, settings) or a
    // fullscreen app appearing/leaving. Re-showing always restarts the scheduler loop.
    if (!ready) return;
    if (visible) {
      if (!shown) {
        shown = true;
        win.show();
        scheduleTick(1500);
        if (hiddenBefore) emit('fullscreenShow');
      }
    } else {
      if (shown) {
        shown = false;
        hiddenBefore = true;
        closeBubble();
        win.hide();
        emit('fullscreenHide');
      }
      // Hidden by a fullscreen app (also one open at start-up) the loop only polls until it closes;
      // switched off, the loop stops at once.
      scheduleTick(5_000);
    }
  });

  /** Resize for a new size setting or character on/off, keeping the bottom corner on her side put. */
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
    loadRig().then((a) => (hit = a.hit), () => {});
    const unlistenSpeech = onSpeech((phase, token) => emit(phase === 'start' ? 'speakStart' : 'speakEnd', { token }));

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
      unlistenSpeech();
      window.removeEventListener('blur', onBlur);
      window.removeEventListener('pointermove', onPointer);
      clearInterval(dropWatch);
      clearTimeout(tickTimer);
      clearTimeout(swapTimer);
      clearTimeout(hugTimer);
      clearTimeout(edgeTimer);
    };
  });
</script>

<div class="stage" style:width="{winCss.w}px" style:height="{winCss.h}px">
  {#if bubble || (sleeping && !character) || (nothingOn && !sleeping)}
    <div
      class="bubble-slot"
      bind:this={bubbleEl}
      role="presentation"
      style:left={anchor.h === 'left' ? `${slotInset.side}px` : null}
      style:right={anchor.h === 'right' ? `${slotInset.side}px` : null}
      style:top="{slotInset.top}px"
      oncontextmenu={(e) => { e.preventDefault(); menuOpen = !menuOpen; }}
    >
      {#if bubble}
      {#if Frame}<div class="frame" aria-hidden="true" style:inset="{-pad.top}px {-pad.side}px {-pad.bottom}px"><Frame ondown={onDragDown} onmove={onDragMove} onup={onSpriteUp} /></div>{/if}
      <Bubble
        word={bubble.word}
        revealed={bubble.revealed}
        {swapping}
        {anchor}
        {starred}
        canSpeak={speechAvailable()}
        tail={character}
        tailTop={slotInset.tail}
        showHanviet={settings.showHanviet}
        showExample={settings.showExample}
        onopen={() => ipc.openMain(`/word/${encodeURIComponent(bubble!.word.id)}`)}
        onspeak={() => bubble && speak(bubble.word.hanzi).catch(() => {})}
        onsetupvoice={() => ipc.openMain('/settings/voice')}
        onhandledown={onDragDown}
        onhandlemove={onDragMove}
        onknown={() => { if (bubble) patchExposure(bubble.word.id, { known: true }); emit('known'); nextNow(); }}
        onstar={() => { if (!bubble) return; const save = !starred; patchExposure(bubble.word.id, { starred: save }); if (save && !stillness.matches) play('hug', { patience: 3000 }); }}
        onreveal={reveal}
        onhover={(inside) => { hoveringBubble = inside; if (inside) { emit('hoverBubble'); frameWind.gust(5); } }}
        {zoom}
        onzoom={onZoom}
      />
      {:else if !sleeping}
        <button class="nap" onclick={() => ipc.openMain('/topics')}><Icon name="bell" /> Chưa bật chủ đề nào, bấm để chọn chủ đề</button>
      {:else}
        <button class="nap" onclick={resume}><Icon name="pet-sleep" /> Đang tạm dừng, bấm để tiếp tục</button>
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
      style:left={anchor.h === 'left' ? `${character ? spriteCss.w * 0.7 : 6}px` : null}
      style:right={anchor.h === 'right' ? `${character ? spriteCss.w * 0.7 : 6}px` : null}
      style:bottom="{menuBottom}px"
      bind:offsetHeight={menuHeight}
    >
      <button role="menuitem" onclick={() => { menuOpen = false; nextNow(); }}><Icon name="pet-next" /> Từ tiếp theo</button>
      {#if paused()}
        <button role="menuitem" onclick={() => pauseFor(0)}><Icon name="play" /> Tiếp tục</button>
      {:else}
        <button role="menuitem" onclick={() => pauseFor(30)}><Icon name="pet-sleep" /> Tạm dừng 30 phút</button>
      {/if}
      {#if character && bubble}
        <button role="menuitem" disabled={!roomAcross} onclick={() => { menuOpen = false; swingAcross(); }}><Icon name="pet-swing" /> Đu sang bên kia</button>
      {/if}
      <button role="menuitem" onclick={() => { menuOpen = false; ipc.openMain(); }}><Icon name="pet-open" /> Mở Tiểu Mai</button>
      <button role="menuitem" onclick={toggleSkin}><Icon name={settings.petSkinOn ? 'pet-hide-character' : 'pet-show-character'} /> {settings.petSkinOn ? 'Tắt Skin' : 'Bật Skin'}</button>
      <button role="menuitem" onclick={hidePet}><Icon name="pet-hide" /> Ẩn bảng gợi ý</button>
    </div>
  {/if}

  {#if character}
  <div
    class="sprite-slot"
    class:sleeping
    bind:this={spriteEl}
    style:left="{offset.x}px"
    style:top="{offset.y}px"
    role="button"
    tabindex="-1"
    aria-label="Tiểu Mai — bấm để xem từ mới, kéo để di chuyển, chuột phải để mở menu"
    onpointerdown={onDragDown}
    onpointermove={onDragMove}
    onpointerup={onSpriteUp}
    onpointerenter={onSpriteEnter}
    oncontextmenu={(e) => { e.preventDefault(); menuOpen = !menuOpen; }}
  >
    {#if ready}<Rig bind:this={rig} scale={spriteScale} {mirror} hidden={!visible} onready={() => { drawing = true; resendHeldState(); }} onrestart={resendHeldState} onlost={() => (drawing = false)} />{/if}
    {#if sleeping}<span class="zzz" aria-hidden="true">z<small>z</small></span>{/if}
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
  .sprite-slot:focus-visible { outline: 2px solid var(--primary-ink); outline-offset: 2px; border-radius: 12px; }
  .sprite-slot {
    position: absolute;
    cursor: grab;
    outline: none;
  }
  /* Its own stacking context, so the skin's border below the bubble stays above everything behind the slot. */
  .bubble-slot {
    position: absolute;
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
    border: 0;
    /* No wider than the bubble, so it stays inside the window; a wrapped label balances its two lines. */
    max-width: 264px;
    padding: var(--s3) var(--s4) var(--s3) var(--s3);
    border-radius: var(--radius);
    background: var(--bubble-bg);
    color: var(--bubble-text);
    box-shadow: inset 0 0 0 2px var(--bubble-border), var(--pet-shadow);
    font-size: 14px;
    line-height: 20px;
    font-weight: 700;
    text-align: left;
    text-wrap: balance;
    transition: background var(--fade) linear;
  }
  .nap:hover { background: color-mix(in srgb, var(--primary) 12%, var(--bubble-bg)); }
  .nap:active { background: color-mix(in srgb, var(--primary) 20%, var(--bubble-bg)); }
  /* Inside the pill's own ring: outside it would sit on the bare desktop. */
  .nap:focus-visible { outline: 2px solid var(--primary-ink); outline-offset: -6px; }
  .menu {
    position: absolute;
    z-index: 2;
    display: flex;
    flex-direction: column;
    min-width: 176px;
    padding: 6px;
    border-radius: var(--radius);
    background: var(--bubble-bg);
    box-shadow: inset 0 0 0 2px var(--bubble-border), var(--pet-shadow);
    animation: pop var(--quick) var(--ease-in);
  }
  /* 6 px in from a 20 px corner. */
  .menu button { display: flex; align-items: center; gap: var(--s2); height: 32px; padding: 0 10px; border: 0; border-radius: calc(var(--radius) - 6px); background: none; color: var(--bubble-text); font-size: 14px; line-height: 20px; font-weight: 700; text-align: left; white-space: nowrap; transition: background var(--fade) linear; }
  .menu button:hover { background: color-mix(in srgb, var(--primary) 14%, transparent); }
  .menu button:disabled { opacity: .45; background: none; }
  .menu button:active { background: color-mix(in srgb, var(--primary) 22%, transparent); }
  .menu button:focus-visible { outline: 2px solid var(--primary-ink); outline-offset: -2px; }
  @keyframes pop { from { transform: scale(.96); opacity: 0; } }
  .zzz {
    position: absolute;
    top: 6%;
    right: 12%;
    font-weight: 900;
    font-size: 20px;
    color: var(--primary);
  }
  .zzz small { font-size: 14px; margin-left: 2px; }
</style>
