// The flying swords skin: seven jian hover in a fan over the bubble and at its sides, above a low sea of clouds. On a
// new word they turn to the path, fly once around the bubble in line, and come back to their places.
// Art: tools/skins/swords.

import type { Leaf } from './leaves.ts';
import { createSway } from './sway.ts';
import { Awake, Clock, RAD, Spring, TAU, clamp, ease, mix, ramp, spread, type Atlas, type Brush, type Hit, type Scene } from './stage.ts';
import data from './swords.json';

export const SWORDS = data as unknown as Atlas;
const { pad, sprites } = SWORDS;

const SIZE = 0.8;
/** From the sword's middle down to where its tassel hangs, px as drawn. */
const TAIL = 40;
const ROLLS = sprites['sword-jade'].frames.length;

type Style = 'jade' | 'azure' | 'crimson';
/** Streak colours read on a white desktop and on a dark one. */
const GLOW: Record<Style, string> = { jade: '#2fc79a', azure: '#3d9bf0', crimson: '#ee5f5b' };
interface Slot { style: Style; /** Place: a share of the width plus px (the fan's px are for a bubble at its usual size), and px from the top or a
   * share of the bubble's height. */ ax: number; dx: number; y: number; down?: number; angle: number }
/** Places in the order the path runs through them, clockwise, so nobody overtakes. */
const SLOTS: Slot[] = [
  { style: 'azure', ax: 0, dx: 25, y: 0, down: 0.5, angle: 0 },
  { style: 'jade', ax: 0.5, dx: -122, y: 52, angle: -34 },
  { style: 'crimson', ax: 0.5, dx: -63, y: 43, angle: -17 },
  { style: 'azure', ax: 0.5, dx: 0, y: 40, angle: 0 },
  { style: 'jade', ax: 0.5, dx: 63, y: 43, angle: 17 },
  { style: 'crimson', ax: 0.5, dx: 122, y: 52, angle: 34 },
  // Point down: the way the lap runs on this side, so it need not turn around in the narrow margin.
  { style: 'jade', ax: 1, dx: -25, y: 0, down: 0.5, angle: 180 },
];

/** Flight, ms after the word: each sword turns to the path, flies one lap, turns back; the first in line goes first. */
const FLIGHT = { gap: 85, turn: 620, lap: 3900, back: 900 };
const FLIGHT_END = FLIGHT.gap * (SLOTS.length - 1) + FLIGHT.turn + FLIGHT.lap + FLIGHT.back;

const CLOUDS: { id: string; ax: number; x: number; y: number; size: number; front: boolean; flip?: boolean; drift: number }[] = [
  { id: 'cloud-d', ax: 0.5, x: -6, y: -14, size: 0.95, front: false, drift: 5 },
  { id: 'cloud-a', ax: 0, x: 62, y: -9, size: 0.95, front: false, drift: -6 },
  { id: 'cloud-a', ax: 1, x: -62, y: -8, size: 0.95, front: false, flip: true, drift: 6 },
  { id: 'cloud-b', ax: 0, x: 44, y: -3, size: 0.95, front: true, drift: 4 },
  { id: 'cloud-c', ax: 0, x: 106, y: -4, size: 0.95, front: true, flip: true, drift: -5 },
  { id: 'cloud-c', ax: 0.5, x: 24, y: -3, size: 0.9, front: true, drift: 5 },
  { id: 'cloud-b', ax: 1, x: -46, y: -3, size: 0.95, front: true, flip: true, drift: -4 },
];

/** The lap: a rounded rectangle in the middle of the window's margin, by distance from its top left, clockwise. */
export class Track {
  length = 0;
  private r = 56;
  private x0 = 0; private y0 = 0; private x1 = 0; private y1 = 0;
  set(w: number, h: number) {
    this.x0 = pad.side / 2 + 1; this.x1 = w - this.x0;
    this.y0 = 34; this.y1 = h - 21;
    this.r = Math.min(56, (this.x1 - this.x0) / 2, (this.y1 - this.y0) / 2);
    this.length = 2 * (this.x1 - this.x0 + this.y1 - this.y0) - (8 - TAU) * this.r;
  }
  /** Place and heading (rad, clockwise from up, growing by a full turn each lap) at distance `s`. */
  at(s: number): { x: number; y: number; angle: number } {
    const { r, x0, y0, x1, y1 } = this, a = x1 - x0 - 2 * r, b = y1 - y0 - 2 * r, q = (Math.PI / 2) * r;
    const laps = Math.floor(s / this.length);
    let d = s - laps * this.length;
    const sides: [number, number, number, number][] = [[x0 + r, y0, a, 1], [x1, y0 + r, b, 2], [x1 - r, y1, a, 3], [x0, y1 - r, b, 4]];
    for (const [x, y, len, quarter] of sides) {
      const angle = quarter * (Math.PI / 2) + laps * TAU, ux = Math.sin(angle), uy = -Math.cos(angle);
      if (d <= len) return { x: x + ux * d, y: y + uy * d, angle };
      d -= len;
      if (d <= q) {
        // Corner: around the centre that lies r to the right of the heading.
        const ex = x + ux * len, ey = y + uy * len, cx = ex - uy * r, cy = ey + ux * r, t = angle + d / r;
        return { x: cx + Math.sin(t - Math.PI / 2) * r, y: cy - Math.cos(t - Math.PI / 2) * r, angle: t };
      }
      d -= q;
    }
    return { x: x0 + r, y: y0, angle: Math.PI / 2 + laps * TAU };
  }
  /** Distance along the lap of the point closest to (x, y). */
  nearest(x: number, y: number): number {
    let best = 0, bd = Infinity;
    for (let s = 0; s < this.length; s += 2) {
      const p = this.at(s), d = (p.x - x) ** 2 + (p.y - y) ** 2;
      if (d < bd) { bd = d; best = s; }
    }
    return best;
  }
}

/** `b` or an equal heading, the short way round from `a`. Where both ways are about the same it goes clockwise, so the
 * tassel on the right swings in under the bubble and not out of the window. */
const turnTo = (a: number, b: number, lean = 0.6) => a + Math.PI + lean - ((((Math.PI + lean - (b - a)) % TAU) + TAU) % TAU);

export function createSwords(): Scene {
  let w = 0, h = 0, now = 0, wordAt = -1e9, phase = 0;
  const track = new Track();
  let starts: number[] = SLOTS.map(() => 0);
  const clock = new Clock(), awake = new Awake();
  const trail = SLOTS.map((_, i) => ({ x: new Spring(1.15 + 0.3 * spread(i), 0.55), y: new Spring(1.15 + 0.3 * spread(i + 9), 0.55), tip: new Spring(1.0 + 0.3 * spread(i + 4), 0.4), roll: new Spring(0.7, 0.9) }));
  const tassels = SLOTS.map((_, i) => new Spring(1.7 + 0.3 * spread(i), 0.38));
  const cloudSway = createSway(CLOUDS.map((c): Leaf => ({ ax: c.ax > 0.5 ? 1 : 0, ay: 1, x: c.ax === 0.5 ? 178 : c.x, y: 0, angle: -90, length: 110 })), 356, 60);
  const all = trail.flatMap((t) => [t.x, t.y, t.tip, t.roll]);
  const hits: Hit[] = [
    ...SLOTS.map((s): Hit => s.down === undefined
      ? { x: [s.ax + s.dx / 264, -15 - (s.dx * 2 * pad.side) / 264], y: [0, 4], w: [0, 30], h: [0, pad.top - 4] }
      : { x: [s.ax, s.dx - 14], y: [s.down, pad.top - (pad.top + pad.bottom) * s.down - 36], w: [0, 28], h: [0, 92] }),
    { x: [0, 4], y: [1, -pad.bottom], w: [1, -8], h: [0, pad.bottom] },
  ];

  /** The fan opens and closes with the bubble's zoom. */
  const fan = () => (w - 2 * pad.side) / 264;
  const home = (s: Slot) => ({ x: s.ax * w + s.dx * (s.down === undefined ? fan() : 1), y: s.down === undefined ? s.y : pad.top + (h - pad.top - pad.bottom) * s.down, angle: s.angle * RAD });

  /** Where sword i is, and how fast it flies (0..1 of its top speed). */
  function pose(i: number, t: number) {
    const s = SLOTS[i], at = home(s), since = t - wordAt - (SLOTS.length - 1 - i) * FLIGHT.gap;
    const total = FLIGHT.turn + FLIGHT.lap + FLIGHT.back;
    if (since <= 0 || since >= total) return { ...at, rush: 0, roll: 0, on: 0, s: starts[i], wake: at.angle };
    const q = clamp((since - FLIGHT.turn * 0.62) / FLIGHT.lap), along = starts[i] + ease(q) * track.length;
    const p = track.at(along);
    // Onto the path while it starts to move, and off it as it slows down.
    const on = ramp(0, FLIGHT.turn * 1.15, since) * (1 - ramp(FLIGHT.turn * 0.62 + FLIGHT.lap * 0.9, total, since));
    // The lap is one full turn; counting it back off after halfway lets the sword go straight back to its place.
    const from = track.at(starts[i]).angle + (q > 0.5 ? TAU : 0), heading = mix(at.angle, turnTo(at.angle, from), on);
    // A breath back before it goes.
    const wind = -7 * RAD * Math.sin(Math.PI * clamp(since / (FLIGHT.turn * 0.5))) ** 2;
    return {
      x: mix(at.x, p.x, on), y: mix(at.y, p.y, on), angle: heading + (p.angle - from) * on + wind,
      rush: 30 * q * q * (1 - q) * (1 - q) / 1.875, roll: 3 * ROLLS * ease(q), on, s: along,
      // The way it came by, where its tassel streams.
      wake: heading + (track.at(along - 34).angle - from) * on,
    };
  }

  return {
    hits,
    layout(nw, nh) {
      w = nw; h = nh;
      track.set(w, h);
      starts = SLOTS.map((s) => { const p = home(s); return track.nearest(p.x, p.y); });
    },
    gust(t, word) {
      cloudSway.gust(word ? 9 : 5, t);
      awake.hold(t, word ? FLIGHT_END + 900 : 1500);
      // A word that comes mid-flight waits for the lap to end.
      if (word && t - wordAt > FLIGHT_END) wordAt = t;
      if (!word) trail.forEach((s, i) => { s.y.speed -= 9 + 5 * spread(i + 30); });
    },
    pointer(p, t) {
      if (!p) return;
      awake.hold(t, 1500);
      SLOTS.forEach((s, i) => {
        const at = pose(i, t);
        if (at.on > 0.02) return;
        const dx = at.x - p.x, dy = at.y - p.y, k = clamp(1 - Math.hypot(dx, dy * 0.6) / 34);
        if (!k || Math.abs(p.vx) < 15) return;
        // A sword the pointer passes gives way and rings about its own axis.
        trail[i].x.speed += Math.sign(p.vx) * k * 26;
        trail[i].tip.speed += Math.sign(p.vx) * k * 0.9;
        if (trail[i].roll.still(0.3)) trail[i].roll.target += Math.sign(p.vx) * ROLLS;
      });
      if (p.y > h - pad.bottom - 10) CLOUDS.forEach((c, i) => {
        const k = 1 - Math.abs(c.ax * w + c.x - p.x) / 46;
        if (k > 0 && p.vx) cloudSway.kick(i, k * p.vx * 4, 0, t);
      });
    },
    step(t, felt) {
      now = t;
      const dt = clock.tick(t);
      awake.step(t);
      phase += dt;
      cloudSway.push(...felt);
      const drifting = cloudSway.step(t);
      const fx = Math.tanh(-felt[0] / 2600), fy = Math.tanh(-felt[1] / 2600);
      trail.forEach((s, i) => {
        const loose = 0.7 + 0.6 * spread(i + 17);
        s.x.target = fx * 9 * loose;
        s.y.target = fy * 7 * loose;
        s.tip.target = fx * 13 * RAD * loose;
      });
      for (const k of all) k.step(dt);
      tassels.forEach((k, i) => {
        // The tassel hangs down and trails whatever its sword does.
        const a = pose(i, t - 30), b = pose(i, t), vx = (b.x - a.x) / 0.03, vy = (b.y - a.y) / 0.03;
        const pull = Math.hypot(vx, vy);
        const hang = clamp(pull / 260);
        // In flight it streams out behind; at rest gravity holds it, whatever way the sword leans.
        const sway = fx * 34 * RAD + 5 * RAD * Math.sin(phase * 1.9 + i * 1.7) * ease(awake.level);
        k.target = mix(turnTo(k.value, sway), turnTo(k.value, b.wake), hang);
        k.step(dt);
      });
      const moving = drifting || awake.busy || t - wordAt < FLIGHT_END + 200 || all.some((k) => !k.still(0.01)) || tassels.some((k) => !k.still(0.004));
      if (!moving) {
        for (const k of all) k.settle();
        trail.forEach((s) => { s.roll.value = s.roll.target = 0; });
        tassels.forEach((k) => { k.value = k.target = 0; k.speed = 0; });
        clock.rest();
        phase = 0;
      }
      return moving;
    },
    draw(back) {
      const life = ease(awake.level);
      const clouds = (front: boolean) => CLOUDS.forEach((c, i) => {
        if (c.front !== front) return;
        const roam = Math.sin(phase * 0.8 + i * 1.3) * c.drift * life * 0.6 + cloudSway.turn[i] * 24;
        back.sprite(c.id, { x: c.ax * w + c.x + roam, y: h + c.y, sx: c.flip ? -c.size : c.size, sy: c.size });
      });
      clouds(false);
      SLOTS.forEach((s, i) => {
        const p = pose(i, now), o = trail[i], rest = 1 - p.on;
        const bob = Math.sin(phase * (TAU / 3.4) + i * 1.1) * life * rest;
        const x = p.x + o.x.value * rest, y = p.y + (o.y.value + 2.4 * bob) * rest;
        const angle = p.angle + (o.tip.value + 1.6 * RAD * Math.sin(phase * (TAU / 4.3) + i * 2.1) * life) * rest;
        if (p.rush > 0.03) {
          // The path behind it, longer the faster it goes.
          const points: [number, number][] = [], reach = 112 * p.rush, n = 1 + Math.ceil(reach / 3);
          for (let k = 0; k <= n; k++) { const q = track.at(p.s - 14 - (reach * k) / n); points.push([mix(x, q.x, p.on), mix(y, q.y, p.on)]); }
          back.streak(points, 11, GLOW[s.style], 0.55 * p.rush);
        }
        const turn = p.roll + o.roll.value;
        const blade = () => back.sprite(`sword-${s.style}`, { x, y, angle, sx: SIZE, sy: SIZE, frame: ((Math.round(turn) % ROLLS) + ROLLS) % ROLLS });
        const cos = Math.cos(angle);
        // Hanging from a sword that points down, the tassel falls over it.
        if (cos < 0) blade();
        back.sprite(`tassel-${s.style}`, { x: x - Math.sin(angle) * TAIL * SIZE, y: y + cos * TAIL * SIZE, angle: tassels[i].value, sx: SIZE, sy: SIZE });
        if (cos >= 0) blade();
      });
      clouds(true);
    },
  };
}
