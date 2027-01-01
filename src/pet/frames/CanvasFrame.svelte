<script lang="ts">
  // Puts a skin's scene (stage.ts) on a canvas behind the word bubble, with a second one over the bubble for what
  // rests on its edge. One canvas repaint per frame is the whole cost of a moving scene: no element moves, no style or
  // layout runs. The loop stops as soon as the scene is still.
  import { onMount, untrack } from 'svelte';
  import { atlasScale, type FrameProps } from './meadow.ts';
  import { createDragTracker, followWindow, frameLoop, frameWind } from './sway.ts';
  import type { Along, Atlas, Brush, Place, Scene } from './stage.ts';

  interface Props extends FrameProps {
    atlas: Atlas;
    /** Atlas image address per scale. */
    urls: Record<number, string>;
    scene: Scene;
    /** Height of the band, from the box's top, that is also painted over the bubble; 0 for none. */
    front?: number;
  }
  let { atlas, urls, scene, front = 0, ondown, onmove, onup }: Props = $props();

  let root = $state<HTMLElement>();
  let back = $state<HTMLCanvasElement>();
  let over = $state<HTMLCanvasElement>();
  const { sprites, pad } = untrack(() => atlas);
  const scales = untrack(() => atlas.scales.filter((s) => urls[s]));

  const css = ([share, px]: Along) => `calc(${share * 100}% + ${px}px)`;

  /** Faster displays gain nothing here: frames closer together than this are skipped. */
  const FRAME_MS = 15;

  /** Moves the front canvas out of the frame, which lies under the bubble, into the bubble's own slot. */
  function overBubble(node: HTMLElement) {
    const slot = node.closest('.frame')?.parentElement;
    slot?.append(node);
    return { destroy: () => node.remove() };
  }

  onMount(() => {
    let image: HTMLImageElement | undefined, scale = 0, w = 0, h = 0, dpr = 1, gone = false;

    /** A soft dot per colour: a row of them makes a streak with no seams on a bend. */
    const dots = new Map<string, HTMLCanvasElement>();
    function glow(color: string) {
      let dot = dots.get(color);
      if (dot) return dot;
      dot = document.createElement('canvas');
      dot.width = dot.height = 32;
      const c = dot.getContext('2d');
      if (c) {
        const g = c.createRadialGradient(16, 16, 0, 16, 16, 16);
        g.addColorStop(0, `${color}ff`);
        g.addColorStop(0.35, `${color}88`);
        g.addColorStop(1, `${color}00`);
        c.fillStyle = g;
        c.fillRect(0, 0, 32, 32);
      }
      dots.set(color, dot);
      return dot;
    }

    function brush(canvas: HTMLCanvasElement | undefined, height: number): Brush & { begin(): void } {
      const ctx = canvas?.getContext('2d') ?? null;
      return {
        begin() {
          if (!canvas || !ctx) return;
          const cw = Math.round(w * dpr), ch = Math.round(Math.min(height, h) * dpr);
          if (canvas.width !== cw || canvas.height !== ch) { canvas.width = cw; canvas.height = ch; }
          else { ctx.setTransform(1, 0, 0, 1, 0, 0); ctx.clearRect(0, 0, cw, ch); }
          ctx.imageSmoothingQuality = 'high';
        },
        sprite(id: string, p: Place) {
          const s = sprites[id];
          if (!ctx || !image || !s) return;
          const c = Math.cos(p.angle ?? 0) * dpr, n = Math.sin(p.angle ?? 0) * dpr, sx = p.sx ?? 1, sy = p.sy ?? 1;
          ctx.setTransform(c * sx, n * sx, -n * sy, c * sy, p.x * dpr, p.y * dpr);
          ctx.globalAlpha = p.alpha ?? 1;
          const [fx, fy] = s.frames[p.frame ?? 0];
          ctx.drawImage(image, fx * scale, fy * scale, s.w * scale, s.h * scale, -s.px, -s.py, s.w, s.h);
        },
        streak(points, width, color, alpha) {
          if (!ctx) return;
          const dot = glow(color), n = Math.max(1, points.length - 1);
          ctx.setTransform(dpr, 0, 0, dpr, 0, 0);
          points.forEach(([x, y], i) => {
            const k = 1 - i / n, r = (width / 2) * (0.35 + 0.65 * k);
            ctx.globalAlpha = alpha * k * k;
            ctx.drawImage(dot, x - r, y - r, 2 * r, 2 * r);
          });
        },
      };
    }
    const under = brush(back, Infinity), above = brush(over, front);
    const paint = () => {
      if (!w || !image) return;
      under.begin();
      above.begin();
      scene.draw(under, above);
    };

    async function load() {
      const want = atlasScale(window.devicePixelRatio, scales);
      if (want === scale) return;
      const img = new Image();
      img.src = urls[want];
      await img.decode().catch((e) => console.error('skin atlas', e));
      if (gone || atlasScale(window.devicePixelRatio, scales) !== want) return;
      image = img;
      scale = want;
      paint();
    }
    // A resolution query matches only the current ratio, so it fires once when the window moves to another display.
    let query: MediaQueryList | undefined;
    const watchDpr = () => {
      query?.removeEventListener('change', watchDpr);
      dpr = window.devicePixelRatio || 1;
      query = matchMedia(`(resolution: ${dpr}dppx)`);
      query.addEventListener('change', watchDpr);
      paint();
      void load();
    };

    const reduced = matchMedia('(prefers-reduced-motion: reduce)');
    const drag = createDragTracker();
    const follow = followWindow(drag);
    let lastFrame = 0;
    const loop = frameLoop((now) => {
      if (now - lastFrame < FRAME_MS) return true;
      lastFrame = now;
      const following = follow.step(now);
      const moving = scene.step(now, drag.felt(now));
      paint();
      return moving || !drag.idle || following;
    });

    const size = new ResizeObserver(() => {
      if (!root) return;
      w = root.clientWidth;
      h = root.clientHeight;
      scene.layout(w, h);
      paint();
    });
    if (root) size.observe(root);
    watchDpr();

    const stop = frameWind.listen((e) => {
      if (reduced.matches) return;
      if (e.kind === 'gust') scene.gust(performance.now(), e.strength >= 10);
      else follow.start(performance.now());
      loop.wake();
    });
    // The first word is on screen before the skin is: greet it too.
    if (!reduced.matches) { scene.gust(performance.now(), true); loop.wake(); }

    let last: { x: number; y: number; t: number } | null = null;
    const onPointer = (e: PointerEvent) => {
      if (reduced.matches || e.buttons || !root) return;
      const r = root.getBoundingClientRect(), x = e.clientX - r.left, y = e.clientY - r.top, now = performance.now();
      const dt = last ? (now - last.t) / 1000 : 1;
      const vx = last && dt < 0.15 ? Math.max(-900, Math.min(900, (x - last.x) / Math.max(dt, 0.008))) : 0;
      last = { x, y, t: now };
      scene.pointer({ x, y, vx }, now);
      loop.wake();
    };
    const onLeave = () => {
      last = null;
      if (reduced.matches) return;
      scene.pointer(null, performance.now());
      loop.wake();
    };
    window.addEventListener('pointermove', onPointer);
    document.documentElement.addEventListener('pointerleave', onLeave);

    return () => {
      gone = true;
      stop();
      loop.stop();
      size.disconnect();
      query?.removeEventListener('change', watchDpr);
      window.removeEventListener('pointermove', onPointer);
      document.documentElement.removeEventListener('pointerleave', onLeave);
    };
  });
</script>

<div class="skin" bind:this={root} aria-hidden="true">
  <canvas bind:this={back}></canvas>
  {#each scene.hits as r, i (i)}
    <div
      class="hit"
      role="presentation"
      style:left={css(r.x)}
      style:top={css(r.y)}
      style:width={css(r.w)}
      style:height={css(r.h)}
      onpointerdown={ondown}
      onpointermove={onmove}
      onpointerup={onup}
    ></div>
  {/each}
  {#if front}
    <canvas class="over" bind:this={over} use:overBubble style:left="{-pad.side}px" style:top="{-pad.top}px" style:width="calc(100% + {2 * pad.side}px)" style:height="{front}px"></canvas>
  {/if}
</div>

<style>
  .skin { position: absolute; inset: 0; pointer-events: none; }
  canvas { position: absolute; inset: 0; width: 100%; height: 100%; pointer-events: none; }
  /* Over the bubble, under the menu. */
  .over { inset: auto; z-index: 1; }
  /* Invisible, but it takes the pointer: Pet.svelte reports these as click-through holes in the transparent window. */
  .hit { position: absolute; pointer-events: auto; cursor: grab; }
</style>
