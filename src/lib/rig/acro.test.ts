import { describe, expect, it } from 'vitest';
import { DT, J, hug, onPanel, swing, type Acro, type AcroFrame, type StageBox } from './acro.ts';
import { BASE_BUBBLE_ROOM, SHADOW_PAD, bubbleInset, windowSize } from '../../pet/geometry.ts';

/** The stage for a character height, bubble zoom and bubble height, as Pet.svelte lays them out, in frame px. */
function stage(h: number, zoom: number, bubble: number): StageBox {
  const sprite = { w: Math.round((139 * h) / 340), h }, room = Math.max(BASE_BUBBLE_ROOM, bubble + 2 * SHADOW_PAD), s = h / 340;
  const win = windowSize(sprite, room, zoom), { side, top } = bubbleInset(win, sprite, room);
  return { w: win.w / s, h: win.h / s, panel: { x0: side / s, x1: (side + 264 * zoom) / s, top: top / s, bottom: (top + bubble) / s, r: 20 / s } };
}
const CASES: [string, StageBox][] = [160, 210, 270].flatMap((h) => [0.8, 1, 1.6].flatMap((z) => [150, 200, 340].map((b) => [`${h} px, zoom ${z}, bubble ${b}`, stage(h, z, Math.round(b * z))] as [string, StageBox])));
const MOVES: [string, (b: StageBox) => Acro][] = [['swing', swing], ['hug', hug]];

/** Points a viewer follows, by screen side so the turn to face the panel does not count as a move. */
function points(f: AcroFrame) {
  const order = f.f === 1 ? [0, 1] : [1, 0];
  return {
    hip: f.hip, ...Object.fromEntries(order.flatMap((k, i) => [[`hand${i}`, [f.arms[k].x, f.arms[k].y]], [`knee${i}`, [f.legs[k].kx, f.legs[k].ky]], [`ankle${i}`, [f.legs[k].ax, f.legs[k].ay]]])),
  } as Record<string, number[]>;
}

/** Most speed a point may gain in one baked step (1/120 s), frame px a second. */
const KICK = 350;
/** The fastest any point moves, and the most its speed changes in one step. */
function worst(a: Acro) {
  const out = { speed: { v: 0, at: '' }, kick: { v: 0, at: '' } }, P = a.frames.map(points);
  for (let i = 2; i < P.length; i++) for (const k of Object.keys(P[i])) {
    const d = (j: number) => [P[j][k][0] - P[j - 1][k][0], P[j][k][1] - P[j - 1][k][1]], u = d(i - 1), v = d(i), at = `${k} at ${(i * DT).toFixed(3)} s`;
    const speed = Math.hypot(v[0], v[1]) / DT, kick = Math.hypot(v[0] - u[0], v[1] - u[1]) / DT;
    if (speed > out.speed.v) out.speed = { v: speed, at };
    if (kick > out.kick.v) out.kick = { v: kick, at };
  }
  return out;
}

it('the jump rule catches a hand that is 4 px off for one step', () => {
  const a = swing(CASES[10][1]);
  a.frames[200].arms[0].x += 4;
  expect(worst(a).kick.v).toBeGreaterThan(KICK);
});

describe.each(MOVES)('%s', (name, make) => {
  it.each(CASES)('starts and ends exactly at rest (%s)', (_, box) => {
    const a = make(box), dy = box.h - 340, first = a.frames[0], last = a.frames[a.frames.length - 1];
    for (const f of [first, last]) {
      const x = (v: number) => (f.f === 1 ? v : box.w - v);
      expect(Math.hypot(f.hip[0] - x(J.hips[0]), f.hip[1] - J.hips[1] - dy)).toBeLessThan(0.05);
      for (const r of [f.pelvis, f.torso, f.head, f.yaw, f.pitch, f.hair, f.bow, f.skirt, f.panel.x, f.panel.y, f.panel.rot]) expect(Math.abs(r)).toBeLessThan(0.06);
      f.legs.forEach((l, k) => { expect(Math.hypot(l.ax - x(J.ankle[k][0]), l.ay - J.ankle[k][1] - dy)).toBeLessThan(0.05); expect(Math.hypot(l.kx - x(J.knee[k][0]), l.ky - J.knee[k][1] - dy)).toBeLessThan(0.3); });
      expect(f.arms.every((a) => a.rest)).toBe(true);
    }
    expect(last.f).toBe(a.crosses ? -1 : 1);
    expect(a.crosses).toBe(name === 'swing');
  });

  it.each(CASES)('no point jumps: speed changes smoothly (%s)', (_, box) => {
    const w = worst(make(box));
    // frame px a second: a hand thrown up to the panel is the fastest thing there is
    expect(w.speed.v, w.speed.at).toBeLessThan(2200);
    expect(w.kick.v, w.kick.at).toBeLessThan(KICK);
  });

  it.each(CASES)('stays on the stage and above the floor (%s)', (_, box) => {
    for (const f of make(box).frames) {
      expect(Math.max(...f.legs.map((l) => l.ay))).toBeLessThan(box.h - 340 + J.ankle[0][1] + 0.6);
      for (const a of f.arms) { expect(a.x).toBeGreaterThan(7); expect(a.x).toBeLessThan(box.w - 7); }
      expect(f.hip[0]).toBeGreaterThan(40); expect(f.hip[0]).toBeLessThan(box.w - 40);
      // head and raised hands: the window is cut off at its top
      expect(Math.min(...f.arms.map((a) => a.y))).toBeGreaterThan(6);
    }
  });
});

describe('swing', () => {
  it.each(CASES)('both hands hold the panel\'s top edge through every pass (%s)', (_, box) => {
    const a = swing(box), P = box.panel;
    let held = 0;
    for (const f of a.frames) {
      if (!f.hold) continue;
      held++;
      for (const h of f.arms) {
        expect(h.strip).toBe('grip');
        // the edge gives a few px under her weight, and the hands go with it
        const edge = onPanel([h.x, P.top], P, f.panel);
        expect(Math.abs(h.y - edge[1])).toBeLessThan(2);
        // clear of the round corners
        expect(h.x).toBeGreaterThan(onPanel([P.x0 + P.r * 0.5, P.top], P, f.panel)[0]);
        expect(h.x).toBeLessThan(onPanel([P.x1 - P.r * 0.5, P.top], P, f.panel)[0]);
      }
    }
    expect(held * DT).toBeGreaterThan(0.7);
  });
});
