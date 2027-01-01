// The panda skin: she sits on the bubble's top edge with a sprig of bamboo, between bamboo that grows up both sides.
// On a new word she looks down at it, takes a few bites and blinks; her head follows the pointer, and she shuts her
// eyes when stroked. Art: tools/skins/panda.

import { SWAY_MAX, type Leaf } from './leaves.ts';
import type { Pad } from './meadow.ts';
import { createSway } from './sway.ts';
import { Awake, Clock, RAD, Spring, TAU, clamp, ease, mix, ramp, spread, type Along, type Atlas, type Brush, type Hit, type Scene } from './stage.ts';
import data from './panda.json';

interface PandaAtlas extends Atlas { yaws: number[]; pitches: number[] }
export const PANDA = data as unknown as PandaAtlas;
const { yaws, pitches, sprites } = PANDA;
const pad: Pad = PANDA.pad;

/** Her seat: along the box's width, and how far she sinks into the bubble's edge, px. */
const SEAT = 0.685;
const SINK = 2;
/** The band painted over the bubble: down to the soles of her feet. */
export const PANDA_FRONT = pad.top + 12;
/** Arm angle with the sprig at her mouth (0, as drawn) and held low. */
const ARM_REST = -24 * RAD;

interface Twig { id: string; /** Node it grows from, counted down from the top. */ node: number; side: 1 | -1; size: number }
interface Culm { ax: 0 | 1; x: number; part: 'culm-a' | 'culm-b'; /** Top of the culm, px from the box's top. */ top: number; twigs: Twig[]; lean: number }

const CULMS: Culm[] = [
  { ax: 0, x: 47, part: 'culm-b', top: 44, lean: 0.9, twigs: [
    { id: 'sprig-b', node: 0, side: 1, size: 0.95 }, { id: 'sprig-d', node: 0, side: -1, size: 0.8 }, { id: 'sprig-a', node: 1, side: 1, size: 0.9 }] },
  { ax: 0, x: 15, part: 'culm-b', top: 78, lean: 0.7, twigs: [
    { id: 'sprig-d', node: 0, side: 1, size: 0.95 }, { id: 'sprig-b', node: 2, side: 1, size: 0.8 }, { id: 'sprig-d', node: 4, side: 1, size: 0.9 }] },
  { ax: 0, x: 30, part: 'culm-a', top: 16, lean: 0.8, twigs: [
    { id: 'sprig-c', node: 0, side: 1, size: 1 }, { id: 'sprig-d', node: 0, side: -1, size: 0.76 }, { id: 'sprig-a', node: 1, side: 1, size: 1 },
    { id: 'sprig-b', node: 3, side: -1, size: 0.62 }] },
  { ax: 1, x: -15, part: 'culm-b', top: 76, lean: 0.7, twigs: [
    { id: 'sprig-d', node: 0, side: -1, size: 0.9 }, { id: 'sprig-d', node: 3, side: -1, size: 0.9 }] },
  { ax: 1, x: -30, part: 'culm-a', top: 40, lean: 0.75, twigs: [
    { id: 'sprig-d', node: 0, side: 1, size: 0.72 }, { id: 'sprig-b', node: 0, side: -1, size: 0.8 }, { id: 'sprig-d', node: 2, side: -1, size: 0.8 }] },
];

/** What grows along the ground, back to front. */
const GROUND: { ax: 0 | 1; x: number; id: string; size: number; flip?: boolean }[] = [
  { ax: 0, x: 74, id: 'tuft-b', size: 1 }, { ax: 0, x: 20, id: 'tuft-a', size: 1 }, { ax: 0, x: 52, id: 'shoot-a', size: 1 },
  { ax: 0, x: 96, id: 'stone-a', size: 0.95 }, { ax: 0, x: 38, id: 'tuft-b', size: 0.9, flip: true }, { ax: 0, x: 114, id: 'stone-b', size: 0.9 },
  { ax: 1, x: -88, id: 'tuft-b', size: 0.95, flip: true }, { ax: 1, x: -24, id: 'tuft-a', size: 0.95, flip: true }, { ax: 1, x: -58, id: 'shoot-b', size: 1.05 },
  { ax: 1, x: -44, id: 'stone-a', size: 0.8, flip: true }, { ax: 1, x: -74, id: 'stone-b', size: 0.85 },
];
/** Lean of a culm's tip at a full sway, rad, and the furthest it may carry the tip sideways, px: the window is narrow. */
const CULM_LEAN = 9 * RAD;
const CULM_REACH = 8;
const TWIG_LEAN = 13 * RAD;
const TUFT_LEAN = 9 * RAD;

/** The bite after a new word, ms: she looks at the word, lifts the sprig, chews and lowers it. */
const BITE = { look: 250, lift: 1300, chew: 2000, lower: 4300, done: 5300 };
const BLINKS = [1050, 3300, 5450];
const BLINK_MS = 140;

export function createPanda(): Scene {
  let w = 0, h = 0;
  const upright = (ax: number, x: number, length: number): Leaf => ({ ax: ax as 0 | 1, ay: 1, x, y: 0, angle: -90, length });
  // One sway spring per culm, per twig (stiffer, so its leaves lag and overlap), per ground plant; then her legs.
  const twigs = CULMS.flatMap((c, i) => c.twigs.map((t) => ({ ...t, culm: i })));
  const leaves: Leaf[] = [
    ...CULMS.map((c) => upright(c.ax, c.x, 78)),
    ...twigs.map((t) => upright(CULMS[t.culm].ax, CULMS[t.culm].x + 20 * t.side, 34)),
    ...GROUND.map((g) => upright(g.ax, g.x, 30)),
  ];
  const sway = createSway(leaves, 264 + 2 * pad.side, 50);
  const twigAt = CULMS.length, groundAt = twigAt + twigs.length;
  const share = (i: number) => sway.turn[i] / (SWAY_MAX * RAD);

  const clock = new Clock(), awake = new Awake();
  const lean = new Spring(0.9, 0.5), headLag = new Spring(1.3, 0.42), legs = [new Spring(1.25, 0.22), new Spring(1.15, 0.22)];
  const yaw = new Spring(1.5, 0.95), pitch = new Spring(1.5, 0.95), tilt = new Spring(1.2, 0.8);
  const springs = [lean, headLag, ...legs, yaw, pitch, tilt];
  let wordAt = -1e9, now = 0, breath = 0, strokeUntil = -1, pointerUntil = -1;
  let pointerPos: { x: number; y: number } | null = null;

  const seat = () => ({ x: Math.round(w * SEAT), y: pad.top + SINK });
  const headBox = () => { const s = seat(); return { x: s.x - 38, y: s.y - 98, w: 76, h: 62 }; };

  const beside: Along = [1, -pad.top - pad.bottom];
  const hits: Hit[] = [
    { x: [SEAT, -36], y: [0, 6], w: [0, 72], h: [0, pad.top - 4] },
    // The bamboo above the bubble, beside it, and the ground.
    { x: [0, 4], y: [0, 24], w: [0, 74], h: [0, pad.top - 24] }, { x: [1, -44], y: [0, 44], w: [0, 38], h: [0, pad.top - 44] },
    { x: [0, 4], y: [0, pad.top], w: [0, pad.side - 8], h: beside }, { x: [1, -pad.side + 4], y: [0, pad.top], w: [0, pad.side - 8], h: beside },
    { x: [0, 2], y: [1, -pad.bottom], w: [0, 122], h: [0, pad.bottom] }, { x: [1, -104], y: [1, -pad.bottom], w: [0, 102], h: [0, pad.bottom] },
  ];

  function drawCulm(b: Brush, c: Culm, i: number) {
    const s = sprites[c.part], step = s.h - 8;
    const foot = { x: (c.ax ? w : 0) + c.x, y: h + 2 };
    const n = Math.max(2, Math.round((foot.y - c.top) / step)), sy = (foot.y - c.top) / (n * step);
    // The bend grows toward the tip, where the culm is thin.
    const arm = (foot.y - c.top) * 0.6;
    const total = (CULM_REACH * Math.tanh((share(i) * CULM_LEAN * c.lean * arm) / CULM_REACH)) / arm, sum = (n * (n + 1)) / 2;
    const nodes: { x: number; y: number; angle: number }[] = [];
    let { x, y } = foot, angle = 0;
    for (let k = 0; k < n; k++) {
      angle += (total * (k + 1)) / sum;
      nodes.push({ x, y, angle });
      x += Math.sin(angle) * step * sy;
      y -= Math.cos(angle) * step * sy;
    }
    nodes.push({ x, y, angle });
    // Top first: each length's ring then covers the cut end of the one below.
    for (let k = 0; k < n; k++) b.sprite(c.part, { ...nodes[k], sy, sx: 1 - 0.16 * (k / n) });
    twigs.forEach((t, j) => {
      if (t.culm !== i) return;
      const at = nodes[n - t.node];
      if (!at || t.node >= n) return;
      b.sprite(t.id, { x: at.x, y: at.y, angle: at.angle + share(twigAt + j) * TWIG_LEAN, sx: t.size * t.side, sy: t.size });
    });
  }

  function drawPanda(b: Brush) {
    const s = seat(), life = ease(awake.level), t = now - wordAt;
    const swell = Math.sin(breath * TAU) * life;
    const body = lean.value;
    const at = (x: number, z: number) => ({ x: s.x + x * Math.cos(body) + z * Math.sin(body), y: s.y + x * Math.sin(body) - z * Math.cos(body) });

    const lift = ramp(BITE.lift, BITE.chew, t) * (1 - ramp(BITE.lower, BITE.done, t));
    const chewing = t > BITE.chew && t < BITE.lower;
    const beat = chewing ? (t - BITE.chew) / 210 : 0;
    const nod = chewing ? Math.sin(beat * Math.PI) ** 2 : 0;

    b.sprite('body', { ...at(0, 0), angle: body, sx: 1 + 0.006 * swell, sy: 1 + 0.014 * swell });
    b.sprite('leg-l', { ...at(-18, 12), angle: body + legs[0].value });
    b.sprite('leg-r', { ...at(18, 12), angle: body + legs[1].value });
    b.sprite('arm-l', { ...at(-25, 42 + 0.7 * swell), angle: body + headLag.value * 0.35 - 0.02 * swell });

    const shut = now < strokeUntil || BLINKS.some((m) => t > m && t < m + BLINK_MS);
    const iy = nearest(yaws, yaw.value), ip = nearest(pitches, pitch.value);
    // Between two drawn turns the head slides the rest of the way, so a slow turn does not step.
    const slide = (yaw.value - yaws[iy]) * 0.38, drop = (pitch.value - pitches[ip]) * 0.16;
    const front = iy === yaws.indexOf(0) && ip === 0;
    const frame = chewing && front && !shut ? 2 * pitches.length * yaws.length + (Math.floor(beat) % 2)
      : (shut ? 1 : 0) * pitches.length * yaws.length + ip * yaws.length + iy;
    const neck = at(0, 44 + 1.1 * swell);
    b.sprite('head', { x: neck.x + slide, y: neck.y + drop + 0.9 * nod, angle: body + headLag.value + tilt.value, frame });
    b.sprite('arm-r', { ...at(25, 42 + 0.7 * swell), angle: body + mix(ARM_REST, 0, lift) + 0.03 * nod * lift + headLag.value * 0.3 + 0.02 * swell });
  }

  return {
    hits,
    layout(nw, nh) { w = nw; h = nh; },
    gust(t, word) {
      sway.gust(word ? 11 : 6, t);
      awake.hold(t, word ? 5600 : 1100);
      if (!word) return;
      wordAt = t;
      // A small kick of the feet, one after the other.
      legs[0].speed += 1.5;
      legs[1].speed -= 1.2;
    },
    pointer(p, t) {
      pointerPos = p;
      if (!p) { pointerUntil = t; return; }
      pointerUntil = t + 1600;
      awake.hold(t, 1600);
      const b = headBox();
      if (p.x > b.x && p.x < b.x + b.w && p.y > b.y && p.y < b.y + b.h && Math.abs(p.vx) > 15) strokeUntil = t + 650;
      // The bamboo under the pointer is brushed aside.
      leaves.forEach((l, i) => {
        const x = l.ax * w + l.x, low = i >= groundAt;
        if (low ? p.y < h - 40 : p.y > h - pad.bottom) return;
        const k = 1 - Math.abs(p.x - x) / 24;
        if (k > 0 && p.vx) sway.kick(i, k * p.vx * (low ? 5 : 3), 0, t);
      });
    },
    step(t, felt) {
      now = t;
      const dt = clock.tick(t), life = awake.step(t), since = t - wordAt;
      breath = (breath + dt / 3.4) % 1;
      sway.push(...felt);
      const swaying = sway.step(t);

      const drag = Math.tanh(-felt[0] / 2600);
      lean.target = drag * 7 * RAD;
      headLag.target = drag * 9 * RAD;
      legs[0].target = drag * 30 * RAD + 3.5 * RAD * Math.sin(breath * TAU * 2) * life;
      legs[1].target = drag * 26 * RAD - 3.5 * RAD * Math.sin(breath * TAU * 2 + 0.6) * life;

      const s = seat(), head = { x: s.x, y: s.y - 62 };
      if (t < strokeUntil && pointerPos) {
        tilt.target = clamp((pointerPos.x - head.x) / 30, -1, 1) * 8 * RAD;
        yaw.target = clamp((pointerPos.x - head.x) / 30, -1, 1) * 9;
        pitch.target = pitches[0];
      } else if (pointerPos && t < pointerUntil && !(since > BITE.lift && since < BITE.lower)) {
        const dx = pointerPos.x - head.x, dy = pointerPos.y - head.y;
        yaw.target = clamp(dx / 110, -1, 1) * 21;
        pitch.target = mix(pitches[0], pitches[1], ramp(10, 110, dy));
        tilt.target = clamp(dx / 160, -1, 1) * 3 * RAD;
      } else {
        // Down and to the word, back to the sprig while she eats, then straight ahead.
        const look = ramp(0, BITE.look, since) * (1 - ramp(BITE.lift - 150, BITE.lift + 350, since));
        yaw.target = -15 * look;
        pitch.target = mix(pitches[0], pitches[1], look);
        tilt.target = -4 * RAD * look + 1.5 * RAD * Math.sin(breath * TAU) * life;
      }
      for (const k of springs) k.step(dt);

      const moving = swaying || awake.busy || since < BITE.done + 300 || t < strokeUntil || t < pointerUntil || springs.some((k) => !k.still(k === yaw || k === pitch ? 0.2 : 0.0015));
      if (!moving) { for (const k of springs) k.settle(); clock.rest(); breath = 0; }
      return moving;
    },
    draw(back, front) {
      CULMS.forEach((c, i) => drawCulm(back, c, i));
      GROUND.forEach((g, i) => back.sprite(g.id, {
        x: (g.ax ? w : 0) + g.x, y: h - 3 + 1.5 * spread(i), sx: g.flip ? -g.size : g.size, sy: g.size,
        angle: g.id.startsWith('tuft') ? share(groundAt + i) * TUFT_LEAN : 0,
      }));
      drawPanda(front);
    },
  };
}

function nearest(list: readonly number[], v: number): number {
  let best = 0;
  list.forEach((x, i) => { if (Math.abs(x - v) < Math.abs(list[best] - v)) best = i; });
  return best;
}
