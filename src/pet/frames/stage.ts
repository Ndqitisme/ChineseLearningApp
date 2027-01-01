// What the modelled skins (panda, swords, books) share: the sprite atlas they are cut from, the brush a scene paints
// with, and the small motion pieces. A scene is plain code with no DOM, so its tests run it and check every sprite it
// places (scenes.test.ts); CanvasFrame.svelte gives it a canvas, the pointer and the window's motion.

import type { Pad, Rect } from './meadow.ts';

export interface Sprite {
  w: number;
  h: number;
  /** The point the sprite turns about, inside it. */
  px: number;
  py: number;
  /** Top-left of each frame in the @1x atlas. */
  frames: [number, number][];
  /** Convex outline of each frame's visible pixels, within about 2 px; the tests check it stays in the window. */
  hulls: [number, number][][];
}

export interface Atlas {
  pad: Pad;
  scales: number[];
  atlas: { w: number; h: number };
  sprites: Record<string, Sprite>;
}

/** Where a sprite's pivot goes, frame box px. Angles are radians, clockwise. */
export interface Place { x: number; y: number; angle?: number; sx?: number; sy?: number; frame?: number; alpha?: number }

export interface Brush {
  sprite(id: string, p: Place): void;
  /** A tapering streak of light along closely spaced `points`, widest and brightest at the first. `color` is #rrggbb. */
  streak(points: [number, number][], width: number, color: string, alpha: number): void;
}

/** A length along the box: a share of its width or height, plus px. */
export type Along = [share: number, px: number];
/** An area that takes the pointer. It follows the box by itself, so it is right before the scene is first laid out. */
export interface Hit { x: Along; y: Along; w: Along; h: Along }

export interface Scene {
  /** The box has this size from now on: the window around the bubble, CSS px. */
  layout(w: number, h: number): void;
  readonly hits: readonly Hit[];
  /** A new word (`word`), or the pointer coming onto the bubble. */
  gust(now: number, word: boolean): void;
  /** The pointer at (x, y), moving sideways at vx px/s; null once it has left. */
  pointer(p: { x: number; y: number; vx: number } | null, now: number): void;
  /** Advances to `now`; `felt` is what the parts feel of the window's own motion, px/s². False once all is still. */
  step(now: number, felt: [number, number]): boolean;
  /** `front` lies over the bubble, `back` under it. */
  draw(back: Brush, front: Brush): void;
}

export const TAU = Math.PI * 2;
export const RAD = Math.PI / 180;
export const clamp = (x: number, a = 0, b = 1) => Math.min(b, Math.max(a, x));
export const mix = (a: number, b: number, k: number) => a + (b - a) * k;
/** Starts and stops with no jump in speed or acceleration. */
export const ease = (x: number) => { const t = clamp(x); return t * t * t * (t * (t * 6 - 15) + 10); };
/** 0 before `from`, 1 after `to`, eased between (any one unit). */
export const ramp = (from: number, to: number, x: number) => ease((x - from) / (to - from));

/** Fixed spread per part, so parts do not move in lockstep. */
export const spread = (i: number) => {
  const s = Math.sin(i * 12.9898 + 78.233) * 43758.5453;
  return s - Math.floor(s);
};

/** A damped spring toward `target`. */
export class Spring {
  value: number;
  target: number;
  speed = 0;
  private w: number;
  private z: number;
  constructor(hz: number, damping: number, value = 0) {
    this.w = TAU * hz;
    this.z = damping;
    this.value = this.target = value;
  }
  step(dt: number) {
    // Steps of at most 1/120 s keep the spring stable through a stalled frame.
    for (let left = Math.min(dt, 0.25); left > 1e-6; left -= 1 / 120) {
      const d = Math.min(left, 1 / 120);
      this.speed += (this.w * this.w * (this.target - this.value) - 2 * this.z * this.w * this.speed) * d;
      this.value += this.speed * d;
    }
    return this.value;
  }
  still(eps = 0.01) { return Math.abs(this.value - this.target) < eps && Math.abs(this.speed) < eps * 4; }
  settle() { this.value = this.target; this.speed = 0; }
}

/** How awake a scene is: rises at once on an event, holds, then fades, so idle movement (breathing, hovering) ends in
 * stillness and an idle panel draws nothing. */
export class Awake {
  private until = -1;
  private last: number | null = null;
  level = 0;
  hold(now: number, ms: number) { this.until = Math.max(this.until, now + ms); this.last ??= now; }
  step(now: number) {
    const dt = this.last === null ? 0 : Math.min((now - this.last) / 1000, 0.1);
    this.last = now;
    const on = now < this.until;
    this.level = clamp(this.level + (on ? dt / 0.9 : -dt / 2.2));
    if (!on && this.level === 0) this.last = null;
    return ease(this.level);
  }
  get busy() { return this.last !== null; }
}

/** Seconds since the last step, and 0 for the first after a rest. */
export class Clock {
  private last: number | null = null;
  tick(now: number) {
    const dt = this.last === null ? 0 : clamp((now - this.last) / 1000, 0, 0.1);
    this.last = now;
    return dt;
  }
  rest() { this.last = null; }
}

/** Corners of a placed sprite's visible outline, box px. */
export function outline(s: Sprite, p: Place): [number, number][] {
  const c = Math.cos(p.angle ?? 0), n = Math.sin(p.angle ?? 0);
  return s.hulls[p.frame ?? 0].map(([hx, hy]) => {
    const x = (hx - s.px) * (p.sx ?? 1), y = (hy - s.py) * (p.sy ?? 1);
    return [p.x + x * c - y * n, p.y + x * n + y * c];
  });
}

/** Atlas image addresses by scale, from the files named `<skin>@<scale>x.webp`. */
export const byScale = (files: Record<string, string>): Record<number, string> =>
  Object.fromEntries(Object.entries(files).map(([path, url]) => [Number(/@(\d)x\./.exec(path)?.[1]), url]));
