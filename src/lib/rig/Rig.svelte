<script lang="ts">
  // Draws the assistant on a WebGL canvas at devicePixelRatio and plays the motion spec through the
  // reference scheduler: idle is a held frame plus events, so between events no timer runs and no
  // frame is presented. The parent raises app events with emit(); the loop stops while hidden.
  import { onMount } from 'svelte';
  import { frameAt, hug, swing, type AcroFrame, type AcroName, type StageBox } from './acro.ts';
  import { acroItems, prepareAcro } from './acro-draw.ts';
  import { FRAME, loadAcro, loadRig } from './load.ts';
  import { RigPlayer, Timeline, startLoop, type Loop, type MotionSpec } from './rig-player.js';

  let { scale, mirror = false, hidden = false, onready, onrestart, onlost }: {
    /** CSS px per frame px. */
    scale: number;
    mirror?: boolean;
    hidden?: boolean;
    /** The rig draws from now on; also after a rebuild (a monitor with another pixel ratio), when the
     * scheduler starts empty again, so the parent re-sends any held state such as sleep. */
    onready?: () => void;
    /** The scheduler was replaced by a fresh one (see FRESH_MS) and starts in plain idle. Called before the event
     * that caused it, so the parent can re-send held state (sleep, open menu) first. */
    onrestart?: () => void;
    /** Nothing is drawn any more (the WebGL context was lost); onready follows if it comes back. */
    onlost?: () => void;
  } = $props();

  let host = $state<HTMLDivElement>();
  /** The canvas on the page: the WebGL one, or its 2D copy (see start). */
  let view: HTMLCanvasElement | undefined;
  let ready = $state(false);
  let timeline: Timeline | undefined, loop: Loop | undefined, player: RigPlayer | undefined;
  let spec: MotionSpec | undefined;
  // Timeline pre-rolls idle ticks for one hour and re-simulates its whole event log on every emit, so a pet
  // that runs for days gets a fresh one every half hour, at a moment when the frame is held.
  const FRESH_MS = 30 * 60_000;
  // Events raised before the atlas is decoded replay in order once the loop starts.
  let pending: [string, object | undefined][] = [];

  export function emit(name: string, data?: object) {
    if (!timeline || !loop || !player || move) { pending.push([name, data]); return; }
    if (loop.t() > FRESH_MS && !timeline.activity(loop.t()).busy) restart();
    timeline.emit(loop.t(), name, data);
    loop.poke();
  }

  /** A fresh scheduler from the rest frame, then whatever was raised meanwhile. */
  function restart() {
    loop?.stop();
    timeline = new Timeline(spec!, { seed: Date.now() >>> 0 });
    loop = startLoop(player!, timeline);
    loop.setHidden(hidden);
    onrestart?.();
    for (const [name, data] of pending.splice(0)) timeline.emit(loop.t(), name, data);
    loop.poke();
  }

  // ---------------------------------------------------------------- moves with the word panel (acro.ts)
  /** Where a move happens, CSS px: the window, which is the stage, and the panel's box from its top left. */
  export interface Place { stage: { w: number; h: number }; panel: { x: number; y: number; w: number; h: number; r: number } }
  /** What the parent does with a move. */
  export interface Move {
    name: AcroName;
    /** Asked as the move starts; null calls it off. */
    place: () => Place | null;
    /** The panel gives under her: px and degrees about its centre, every frame and zeros at the end. */
    onpanel: (x: number, y: number, rot: number) => void;
    /** Milliseconds to wait for the clip that is playing to end; 0 gives up at once. */
    patience?: number;
    /** Once, as she lets go of the panel. */
    onrelease?: () => void;
    /** She stands at rest again; `crossed`: on the panel's other side; `cut`: the move was cut short, perhaps from an
     * effect. Runs before the next paint. */
    ondone: (crossed: boolean, cut: boolean) => void;
  }
  let move: { end: (crossed: boolean, cut: boolean) => void; side: () => number } | undefined;
  /** Is a move playing (or about to)? */
  let arriving = false;
  export const moving = () => !!move || arriving;
  /** Cuts a move short: she is at rest on the side she had reached. */
  export function cancelMove() { move?.end(move.side() < 0, true); }

  /** Starts a move if she is at rest. Resolves to whether it plays. */
  export async function perform(m: Move): Promise<boolean> {
    const free = () => !!player && !!loop && !!timeline && !hidden && !move && !timeline.activity(loop.t()).busy && player.settled();
    if (arriving || (!free() && !m.patience)) return false;
    arriving = true;
    for (const until = performance.now() + (m.patience ?? 0); !free() && performance.now() < until;) await new Promise((r) => setTimeout(r, 50));
    const assets = await loadAcro().catch((e) => { console.error('assistant moves', e); return undefined; });
    arriving = false;
    const at = assets && free() ? m.place() : null;
    if (!assets || !at) return false;
    const p = player!, css = scale, flip = mirror ? -1 : 1, { stage, panel } = at;
    const left = mirror ? stage.w - panel.x - panel.w : panel.x;
    const box: StageBox = { w: stage.w / css, h: stage.h / css, panel: { x0: left / css, x1: (left + panel.w) / css, top: panel.y / css, bottom: (panel.y + panel.h) / css, r: panel.r / css } };
    const acro = (m.name === 'swing' ? swing : hug)(box);
    loop!.stop();
    prepareAcro(p, assets);
    const cv = view!;
    // at most 60 frames a second for the fast swing and 30 for the slow hug, whatever the display's rate
    const gap = m.name === 'swing' ? 15 : 31;
    let raf = 0, t0 = -1, drawn = 0, last: AcroFrame | undefined, released = false, ended = false;
    const end = (crossed: boolean, cut: boolean) => {
      // the callbacks below may cut the move short themselves
      if (ended) return;
      ended = true;
      cancelAnimationFrame(raf);
      p.setStage(FRAME.w, FRAME.h);
      cv.style.cssText = '';
      p.drawRest();
      if (!released) { released = true; m.onrelease?.(); }
      m.onpanel(0, 0, 0);
      m.ondone(crossed, cut);
      // events raised until here waited, and play from the fresh scheduler
      move = undefined;
      restart();
    };
    const draw = (ms: number) => {
      last = frameAt(acro, ms);
      p.paint(acroItems(assets.sheet, last, box, p.rig));
      m.onpanel(last.panel.x * css * flip, last.panel.y * css, last.panel.rot * flip);
      if (!released && ms >= acro.release) { released = true; m.onrelease?.(); }
    };
    const tick = (now: number) => {
      if (t0 < 0) t0 = now;
      const ms = now - t0;
      if (ms >= acro.ms) return end(acro.crosses, false);
      if (ms - drawn >= gap) { drawn = ms; draw(ms); }
      raf = requestAnimationFrame(tick);
    };
    move = { end, side: () => last?.f ?? 1 };
    // The stage is the whole window; the frame's bottom corner on her side is the window's.
    p.setStage(box.w, box.h);
    cv.style.cssText = `position:absolute;left:0;bottom:0;width:${stage.w}px;height:${stage.h}px`;
    draw(0);
    raf = requestAnimationFrame(tick);
    return true;
  }

  $effect(() => { if (hidden) cancelMove(); loop?.setHidden(hidden); });

  /** A 2D canvas that repeats every frame the player paints. */
  function copyOf(p: RigPlayer): HTMLCanvasElement {
    const copy = document.createElement('canvas'), ctx = copy.getContext('2d')!, paint = p.paint.bind(p);
    p.paint = (...args: Parameters<RigPlayer['paint']>) => {
      paint(...args);
      // Same task as the paint: the WebGL canvas keeps its picture no longer.
      const { width, height } = p.canvas;
      if (copy.width !== width || copy.height !== height) { copy.width = width; copy.height = height; }
      else ctx.clearRect(0, 0, width, height);
      ctx.drawImage(p.canvas, 0, 0);
    };
    return copy;
  }

  onMount(() => {
    let gone = false, dprQuery: MediaQueryList | undefined, canvas: HTMLCanvasElement | undefined;
    const onDpr = () => { if (!gone) start(); };
    const onLost = (e: Event) => {
      e.preventDefault();   // lets the browser restore the context
      cancelMove();
      loop?.stop();
      ready = false;
      onlost?.();
    };
    const onRestored = () => { if (!gone) start(); };
    // Free the GPU side now: a dropped context otherwise keeps its textures until garbage collection,
    // which a mostly idle window rarely runs.
    const release = () => {
      cancelMove();
      loop?.stop();
      dprQuery?.removeEventListener('change', onDpr);
      if (!canvas) return;
      canvas.removeEventListener('webglcontextlost', onLost);
      canvas.removeEventListener('webglcontextrestored', onRestored);
      canvas.getContext('webgl')?.getExtension('WEBGL_lose_context')?.loseContext();
      canvas = undefined;
    };
    const start = () => {
      release();
      const assets = loaded!;
      // A fresh canvas per build: a WebGL context cannot be resized without keeping the old buffers alive.
      canvas = document.createElement('canvas');
      canvas.addEventListener('webglcontextlost', onLost);
      canvas.addEventListener('webglcontextrestored', onRestored);
      const dpr = window.devicePixelRatio;
      spec = assets.spec;
      player = new RigPlayer({ rig: assets.rig, spec: assets.spec, atlas: assets.atlas, canvas, scale: dpr });
      view = canvas;
      // In the macOS app WebKit draws the WebGL canvas but may never put it on screen, so there the page shows a 2D
      // copy. navigator.userAgentData exists only in Chromium (WebView2), which needs no copy.
      if (!('userAgentData' in navigator)) view = copyOf(player);
      host!.replaceChildren(view);
      timeline = new Timeline(assets.spec, { seed: Date.now() >>> 0 });
      loop = startLoop(player, timeline);
      loop.setHidden(hidden);
      for (const [name, data] of pending.splice(0)) timeline.emit(loop.t(), name, data);
      loop.poke();
      dprQuery = window.matchMedia(`(resolution: ${dpr}dppx)`);
      dprQuery.addEventListener('change', onDpr);
      ready = true;
      onready?.();
    };
    let loaded: Awaited<ReturnType<typeof loadRig>> | undefined;
    loadRig().then((assets) => {
      if (gone) return;
      loaded = assets;
      start();
    }).catch((e) => console.error('assistant rig', e));
    return () => {
      gone = true;
      release();
    };
  });
</script>

<div class="rig" class:mirror bind:this={host} data-ready={ready || undefined} style:width="{FRAME.w * scale}px" style:height="{FRAME.h * scale}px"></div>

<style>
  .rig { position: relative; }
  .mirror { transform: scaleX(-1); }
  .rig :global(canvas) {
    display: block;
    width: 100%;
    height: 100%;
    pointer-events: none;
  }
</style>
