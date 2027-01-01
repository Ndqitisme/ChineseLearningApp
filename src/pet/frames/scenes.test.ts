import { readFileSync } from 'node:fs';
import { describe, expect, it } from 'vitest';
import { PET_SKINS, skinPad } from '../skins.ts';
import { BOOKS, createBooks } from './books.ts';
import { PANDA, createPanda } from './panda.ts';
import { outline, type Atlas, type Brush, type Place, type Scene } from './stage.ts';
import { SWORDS, Track, createSwords } from './swords.ts';

const SKINS: [string, Atlas, () => Scene][] = [['panda', PANDA, createPanda], ['swords', SWORDS, createSwords], ['books', BOOKS, createBooks]];

/** Runs a scene at 60 frames/s through `script` and hands every drawn sprite to `see`. Returns the ms until it stood
 * still after the last event, or Infinity. */
function play(make: () => Scene, box: { w: number; h: number }, script: { at: number; do(s: Scene, t: number): void }[], see: (id: string, p: Place, t: number) => void,
  felt: (t: number) => [number, number] = () => [0, 0], limit = 20_000) {
  const scene = make(), todo = [...script];
  const brush: Brush = { sprite: (id, p) => see(id, p, now), streak: () => {} };
  let now = 1000, lastEvent = 0;
  scene.layout(box.w, box.h);
  for (let t = 0; t < limit; t += 1000 / 60) {
    now = 1000 + t;
    while (todo.length && todo[0].at <= t) { todo.shift()!.do(scene, now); lastEvent = t; }
    const moving = scene.step(now, felt(t));
    scene.draw(brush, brush);
    if (!moving && !todo.length) return t - lastEvent;
  }
  return Infinity;
}
const word = (at: number) => ({ at, do: (s: Scene, t: number) => s.gust(t, true) });
const hover = (at: number, x: number, y: number, vx = 0) => ({ at, do: (s: Scene, t: number) => s.pointer({ x, y, vx }, t) });

describe.each(SKINS)('%s', (name, atlas, make) => {
  const W = 264 + 2 * atlas.pad.side;
  const boxes = [{ w: W, h: 250 }, { w: W, h: 340 }, { w: W, h: 470 }, { w: Math.ceil(264 * 0.8) + 2 * atlas.pad.side, h: 260 }, { w: Math.ceil(264 * 1.6) + 2 * atlas.pad.side, h: 620 }];

  it('is offered in Settings with its own window margin', () => {
    expect(PET_SKINS.some((s) => s.id === name)).toBe(true);
    expect(skinPad(name as 'panda')).toEqual(atlas.pad);
  });

  it('has every atlas at its scale, with every frame inside it', () => {
    for (const k of atlas.scales) {
      const f = readFileSync(new URL(`./${name}@${k}x.webp`, import.meta.url));
      expect([f.toString('latin1', 0, 4), f.toString('latin1', 8, 16)]).toEqual(['RIFF', 'WEBPVP8X']);
      const size = [1 + f.readUIntLE(24, 3), 1 + f.readUIntLE(27, 3)];
      expect(size, `@${k}x`).toEqual([atlas.atlas.w * k, atlas.atlas.h * k]);
    }
    for (const [id, s] of Object.entries(atlas.sprites)) for (const [x, y] of s.frames) {
      expect(x >= 0 && y >= 0 && x + s.w <= atlas.atlas.w && y + s.h <= atlas.atlas.h, id).toBe(true);
    }
  });

  it('keeps every sprite inside the window through a word, a passing pointer and a hard drag', () => {
    const out = new Map<string, string>();
    for (const box of boxes) {
      const sides = (id: string, p: Place, t: number) => {
        for (const [x, y] of outline(atlas.sprites[id], p)) {
          // Past the bottom edge is where things stand; the taskbar is there.
          const over = Math.max(-x, x - box.w, -y);
          if (over > 0.5 && over > Number(out.get(id)?.split(' ')[0] ?? 0)) out.set(id, `${over.toFixed(1)} px out at ${x.toFixed(0)},${y.toFixed(0)} in ${box.w}x${box.h}, ${Math.round(t - 1000)} ms`);
        }
      };
      play(make, box, [word(0), hover(6500, 30, 120, 600), hover(6600, box.w - 30, 150, -600), hover(6700, box.w / 2, box.h - 15, 900)], sides);
      for (const way of [1, -1]) play(make, box, [{ at: 0, do: () => {} }, { at: 1500, do: () => {} }], sides, (t) => (t < 1200 ? [5000 * way, 2500 * way] : [0, 0]));
    }
    expect(Object.fromEntries(out)).toEqual({});
  });

  it('draws only frames that exist, at finite places', () => {
    const bad: string[] = [];
    play(make, boxes[1], [word(0), word(300), hover(1500, 200, 60, 200), word(7000)], (id, p) => {
      const s = atlas.sprites[id];
      if (!s?.frames[p.frame ?? 0] || ![p.x, p.y, p.angle ?? 0, p.sx ?? 1, p.sy ?? 1].every(Number.isFinite)) bad.push(`${id} ${JSON.stringify(p)}`);
    });
    expect(bad.slice(0, 3)).toEqual([]);
  });

  it('comes to rest within 10 s of a word and 6 s of a hover, so an idle panel draws nothing', () => {
    expect(play(make, boxes[1], [word(0)], () => {})).toBeLessThan(10_000);
    expect(play(make, boxes[1], [{ at: 0, do: (s, t) => s.gust(t, false) }], () => {})).toBeLessThan(6_000);
  });

  it('moves smoothly: no sprite jumps between two frames', () => {
    const last = new Map<string, Place>(), jumps: string[] = [];
    let frameAt = -1, n = new Map<string, number>();
    play(make, boxes[1], [word(0), word(9000), hover(12_500, 200, 60, 200)], (id, p, t) => {
      if (t !== frameAt) { frameAt = t; n = new Map(); }
      const nth = (n.get(id) ?? 0) + 1;
      n.set(id, nth);
      const key = `${id} ${nth}`, q = last.get(key);
      // 1100 px/s is the fastest a sword goes; anything quicker is a jump, not a move.
      if (q && Math.hypot(p.x - q.x, p.y - q.y) > 20) jumps.push(`${id} ${Math.round(t)} ms: ${Math.hypot(p.x - q.x, p.y - q.y).toFixed(1)} px`);
      const turn = q ? Math.abs(Math.atan2(Math.sin((p.angle ?? 0) - (q.angle ?? 0)), Math.cos((p.angle ?? 0) - (q.angle ?? 0)))) : 0;
      if (turn > 0.45) jumps.push(`${id} ${Math.round(t)} ms: turned ${turn.toFixed(2)} rad`);
      last.set(key, p);
    });
    expect(jumps.slice(0, 5)).toEqual([]);
  });

  it('takes the pointer over its parts, inside the window', () => {
    const scene = make();
    expect(scene.hits.length).toBeGreaterThan(2);
    for (const box of boxes) for (const r of scene.hits) {
      const at = ([k, px]: readonly [number, number], size: number) => k * size + px;
      const x = at(r.x, box.w), y = at(r.y, box.h), w = at(r.w, box.w), h = at(r.h, box.h);
      expect(x >= 0 && y >= 0 && w > 0 && h > 0 && x + w <= box.w && y + h <= box.h, JSON.stringify(r)).toBe(true);
    }
  });
});

describe('sword track', () => {
  it('is one closed, even loop inside the margin', () => {
    const t = new Track();
    t.set(356, 340);
    for (let s = 0; s < t.length; s += 1) {
      const a = t.at(s), b = t.at(s + 1);
      expect(Math.hypot(b.x - a.x, b.y - a.y)).toBeGreaterThan(0.97);
      expect(Math.hypot(b.x - a.x, b.y - a.y)).toBeLessThan(1.01);
      // The heading points along the path.
      expect((b.x - a.x) * Math.sin(a.angle) - (b.y - a.y) * Math.cos(a.angle)).toBeGreaterThan(0.95);
    }
  });
});
