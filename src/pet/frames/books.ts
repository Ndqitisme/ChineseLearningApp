// The books skin: five books float around the bubble over a small desk set. On a new word the closed ones open and leaf
// through while the open ones close, so there is always something to read and something moving; the pointer opens or
// closes the book it enters. Art: tools/skins/books.

import type { Leaf } from './leaves.ts';
import { createSway } from './sway.ts';
import { Awake, Clock, RAD, Spring, TAU, clamp, ease, spread, type Atlas, type Hit, type Scene } from './stage.ts';
import data from './books.json';

interface BooksAtlas extends Atlas { open: number; turn: number }
export const BOOKS = data as unknown as BooksAtlas;
const { pad, open: OPEN, turn: TURN } = BOOKS;

interface Book { id: string; ax: number; dx: number; /** px from the top, or a share of the bubble's height. */ y: number; down?: number; angle: number; size: number }
const SHELF: Book[] = [
  { id: 'book-red', ax: 0.17, dx: 0, y: 46, angle: -9, size: 1 },
  { id: 'book-green', ax: 0.5, dx: 0, y: 40, angle: 2, size: 0.94 },
  { id: 'book-blue', ax: 0.83, dx: 0, y: 46, angle: 9, size: 1 },
  { id: 'book-blue', ax: 0, dx: 26, y: 0, down: 0.4, angle: -5, size: 0.64 },
  { id: 'book-red', ax: 1, dx: -28, y: 0, down: 0.52, angle: 4, size: 0.62 },
];
/** Which books lie open before the first word. */
const START_OPEN = [true, false, true, false, true];
/** Opening and closing, ms, and how long the leaves turn once it is open. */
const TIME = { open: 950, leaf: 1500, close: 800, gap: 190 };
/** Half a closed book's width, px as drawn: closed, it lies to the right of its spine. */
const HALF = 14;

const DESK: { id: string; ax: 0 | 1; x: number }[] = [
  { id: 'stack', ax: 0, x: 42 }, { id: 'mug', ax: 0, x: 92 }, { id: 'pencils', ax: 1, x: -24 },
];

interface Move { at: number; to: boolean }

export function createBooks(): Scene {
  let w = 0, h = 0, now = 0, phase = 0, entered = -1;
  const clock = new Clock(), awake = new Awake();
  const state = SHELF.map((_, i) => ({ open: START_OPEN[i], move: null as Move | null }));
  const float = SHELF.map((_, i) => ({ x: new Spring(1.0 + 0.25 * spread(i), 0.5), y: new Spring(1.0 + 0.25 * spread(i + 5), 0.5), tip: new Spring(0.9 + 0.2 * spread(i + 3), 0.4) }));
  const springs = float.flatMap((f) => [f.x, f.y, f.tip]);
  const desk = createSway(DESK.map((d): Leaf => ({ ax: d.ax, ay: 1, x: d.x, y: 0, angle: -90, length: 30 })), 364, 30);
  const hits: Hit[] = [
    ...SHELF.map((b): Hit => b.down === undefined
      ? { x: [b.ax, b.dx - 32], y: [0, b.y - 35], w: [0, 64], h: [0, 56] }
      : { x: [b.ax, b.dx - 22], y: [b.down, pad.top - (pad.top + pad.bottom) * b.down - 26], w: [0, 44], h: [0, 42] }),
    { x: [0, 8], y: [1, -pad.bottom], w: [0, 104], h: [0, pad.bottom] }, { x: [1, -44], y: [1, -56], w: [0, 40], h: [0, 54] },
  ];

  const home = (b: Book) => ({ x: b.ax * w + b.dx, y: b.down === undefined ? b.y : pad.top + (h - pad.top - pad.bottom) * b.down });
  const length = (m: Move) => (m.to ? TIME.open + TIME.leaf : TIME.close);

  function flip(i: number, at: number) {
    const s = state[i];
    if (s.move && now < s.move.at + length(s.move)) return;
    s.move = { at, to: !s.open };
    // It lifts a little as it opens and settles as it closes.
    float[i].y.speed -= s.open ? 6 : 16;
  }

  /** How far book i is open, 0..1, and the frame that shows it. */
  function look(i: number): { open: number; frame: number } {
    const s = state[i], m = s.move;
    const still = (o: boolean) => ({ open: o ? 1 : 0, frame: o ? OPEN - 1 : 0 });
    if (!m) return still(s.open);
    const t = now - m.at;
    if (t <= 0) return still(!m.to);
    if (t >= length(m)) return still(m.to);
    if (!m.to) { const o = 1 - ease(t / TIME.close); return { open: o, frame: Math.round(o * (OPEN - 1)) }; }
    if (t < TIME.open) { const o = ease(t / TIME.open); return { open: o, frame: Math.round(o * (OPEN - 1)) }; }
    return { open: 1, frame: OPEN + Math.min(TURN - 1, Math.floor(((t - TIME.open) / TIME.leaf) * TURN)) };
  }

  return {
    hits,
    layout(nw, nh) { w = nw; h = nh; },
    gust(t, word) {
      now = Math.max(now, t);
      awake.hold(t, word ? 4600 : 2400);
      desk.gust(word ? 5 : 3, t);
      float.forEach((f, i) => { f.tip.speed += (spread(i + 40 + Math.floor(t / 997)) - 0.5) * (word ? 0.9 : 0.4); });
      if (word) SHELF.forEach((_, i) => flip(i, t + 80 + i * TIME.gap));
    },
    pointer(p, t) {
      now = Math.max(now, t);
      const over = p ? SHELF.findIndex((b) => { const q = home(b), r = b.down === undefined ? 30 : 21; return Math.abs(p.x - q.x) < r && Math.abs(p.y - q.y + 6) < r * 0.85; }) : -1;
      if (over !== entered && over >= 0) { flip(over, t); if (p) float[over].tip.speed += Math.sign(p.vx) * 0.7; }
      entered = over;
      if (p) awake.hold(t, 1400);
      if (p && p.y > h - 58) DESK.forEach((d, i) => {
        const k = 1 - Math.abs(d.ax * w + d.x - p.x) / 30;
        if (k > 0 && p.vx) desk.kick(i, k * p.vx * 3, 0, t);
      });
    },
    step(t, felt) {
      now = t;
      const dt = clock.tick(t);
      awake.step(t);
      phase += dt;
      desk.push(...felt);
      const swaying = desk.step(t);
      const fx = Math.tanh(-felt[0] / 2600), fy = Math.tanh(-felt[1] / 2600);
      float.forEach((f, i) => {
        const loose = 0.75 + 0.5 * spread(i + 11);
        f.x.target = fx * 7 * loose;
        f.y.target = fy * 6 * loose;
        f.tip.target = fx * 12 * RAD * loose;
      });
      for (const k of springs) k.step(dt);
      let turning = false;
      for (const s of state) {
        if (!s.move) continue;
        if (t >= s.move.at + length(s.move)) { s.open = s.move.to; s.move = null; } else turning = true;
      }
      const moving = swaying || turning || awake.busy || springs.some((k) => !k.still(0.008));
      if (!moving) { for (const k of springs) k.settle(); clock.rest(); phase = 0; }
      return moving;
    },
    draw(back) {
      const life = ease(awake.level);
      SHELF.forEach((b, i) => {
        const p = home(b), f = float[i], { open, frame } = look(i);
        const bob = Math.sin(phase * (TAU / 3.8) + i * 1.6) * life;
        const angle = b.angle * RAD + f.tip.value + 1.4 * RAD * Math.sin(phase * (TAU / 4.6) + i * 2.3) * life;
        // Closed, the book lies to one side of its spine: shift it so its middle stays put.
        const off = -HALF * (1 - open) * b.size;
        back.sprite(b.id, { x: p.x + f.x.value + off * Math.cos(angle), y: p.y + f.y.value + 2.2 * bob + off * Math.sin(angle), angle, sx: b.size, sy: b.size, frame });
      });
      DESK.forEach((d, i) => back.sprite(d.id, { x: (d.ax ? w : 0) + d.x, y: h - 4, angle: clamp(desk.turn[i], -0.3, 0.3) * (d.id === 'stack' ? 0.05 : 0.16) }));
    },
  };
}
