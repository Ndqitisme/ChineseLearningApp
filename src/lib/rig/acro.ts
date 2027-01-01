// The assistant's moves with the word panel: hugging its edge and swinging along its top to the other side.
// A move is baked once from the panel's place and size into frames (bake), then sampled by time; acro-draw.ts draws a
// frame. All lengths are frame px (the 139x340 art frame) on a stage as large as the pet window. She always starts at the
// left with the panel to her right; the window mirrors the canvas when she stands on the other side.
//
// Swing: she holds the edge with both hands and travels as a gibbon does, a pendulum under each hold and a short free
// flight between holds. Each flight starts with the velocity the pendulum ends with and lands on the next pendulum's
// start, so the body never changes speed in one frame. Hands on a hold are placed by inverse kinematics, whatever the
// body does. Legs, hair, bow and skirt are damped springs driven by the body's acceleration.

export type Vec = [number, number];
export interface Panel { x0: number; x1: number; top: number; bottom: number; r: number }
export interface StageBox { w: number; h: number; panel: Panel }
export type AcroName = 'hug' | 'swing';

/** One arm: where the hand is, how far the elbow stands out (1: as far as the bones allow), and its drawing. */
export interface ArmPose { x: number; y: number; bend: number; hand: number; strip: 'open' | 'grip' | 'flat'; rest: boolean; behind: boolean; over: boolean }
export interface LegPose { kx: number; ky: number; ax: number; ay: number; foot: number }
export interface AcroFrame {
  /** 1 as drawn, -1 mirrored (she faces the panel from the other side). */
  f: 1 | -1;
  hip: Vec; pelvis: number; torso: number; head: number; yaw: number; pitch: number;
  /** Her left and right limbs. */
  arms: [ArmPose, ArmPose]; legs: [LegPose, LegPose];
  shut: boolean; smile: boolean;
  /** Both hands hold the panel's top edge. */
  hold: boolean;
  hair: number; bow: number; skirt: number;
  /** The panel gives under her: px and degrees about its centre. */
  panel: { x: number; y: number; rot: number };
}
export interface Acro {
  name: AcroName; ms: number;
  /** She ends on the panel's other side. */
  crosses: boolean;
  /** When she lets go of the panel, ms. */
  release: number;
  frames: AcroFrame[];
}

/** Rest joints of the art (rig.json joints), 1x frame px. */
export const J = {
  hips: [59, 171.58], waist: [54, 120.76], neck: [54, 72.09], head: [54, 61.91],
  shoulder: [[87.98, 83.32], [26.96, 78.97]], hip: [[67.93, 171.58], [50.06, 171.58]],
  knee: [[73.34, 232.6], [44.42, 232.6]], ankle: [[74.27, 301.24], [43.11, 301.24]],
  /** Hand centres at rest. */
  hand: [[84, 138], [14.5, 184]],
} as const;
const FRAME_W = 139, FRAME_H = 340;
/** Middle of the shoulders, and the hips seen from it. */
const CHEST: Vec = [57.5, 81.1];
const TO_HIP: Vec = [J.hips[0] - CHEST[0], J.hips[1] - CHEST[1]];
export const DT = 1 / 120;
const D2R = Math.PI / 180;

const clamp = (x: number, a: number, b: number) => Math.max(a, Math.min(b, x));
const lerp = (a: number, b: number, u: number) => a + (b - a) * u;
const ease = (u: number) => { const x = clamp(u, 0, 1); return x * x * x * (x * (6 * x - 15) + 10); };
/** 0 before a, 1 after b. */
const ramp = (t: number, a: number, b: number) => ease((t - a) / (b - a));
const rot = (v: Vec, deg: number): Vec => { const c = Math.cos(deg * D2R), s = Math.sin(deg * D2R); return [c * v[0] - s * v[1], s * v[0] + c * v[1]]; };
/** Cubic Hermite over `T` seconds: from p0 with velocity v0 to p1 with velocity v1. */
function hermite(p0: Vec, v0: Vec, p1: Vec, v1: Vec, T: number, t: number): Vec {
  const u = clamp(t / T, 0, 1), u2 = u * u, u3 = u2 * u;
  const a = 2 * u3 - 3 * u2 + 1, b = u3 - 2 * u2 + u, c = -2 * u3 + 3 * u2, d = u3 - u2;
  return [0, 1].map((i) => a * p0[i] + b * T * v0[i] + c * p1[i] + d * T * v1[i]) as Vec;
}
/** A damped spring: `k` in rad/s, `z` its damping ratio (1 never overshoots). */
class Spring {
  x: number; v = 0;
  readonly k: number; readonly z: number;
  constructor(x: number, k: number, z = 1) { this.x = x; this.k = k; this.z = z; }
  to(target: number, push = 0) {
    for (let i = 0; i < 2; i++) { const h = DT / 2; this.v += (this.k * this.k * (target - this.x) - 2 * this.z * this.k * this.v + push) * h; this.x += this.v * h; }
    return this.x;
  }
}
/** Linear keys [t, value] with eased segments. */
const keys = (t: number, ks: [number, number][]) => {
  if (t <= ks[0][0]) return ks[0][1];
  for (let i = 1; i < ks.length; i++) if (t < ks[i][0]) return lerp(ks[i - 1][1], ks[i][1], ease((t - ks[i - 1][0]) / (ks[i][0] - ks[i - 1][0])));
  return ks[ks.length - 1][1];
};

/** What a move asks for at a time; the baker turns it into limbs. Arms are by screen side: 0 left, 1 right. */
interface Ask {
  chest: Vec; roll: number; lean: number; head: number; yaw: number; pitch: number; f: 1 | -1;
  hands: [HandAsk, HandAsk];
  /** Feet on the ground: 0 in the air to 1 planted, and where they stand. */
  plant: number; stand: number;
  /** In the air: thigh and shin from straight down (degrees, + toward the panel side), and how much they foreshorten. */
  thigh: number; shin: number; tuck: number;
  /** One foot kicks up behind her: 0 to 1, on the screen side `kickSide`. */
  kick: number;
  shut: boolean; smile: boolean;
  /** Force on the panel: along x, down, and turning. */
  pull: [number, number, number];
  /** Near the moment she is mirrored (1 at it): her head-to-hip line is brought upright and centred, so the mirror image
   * lands on it and only the sides of her change places. */
  turn?: number;
  hold?: boolean;
}
/** The drawing's head-to-hip line leans this many degrees, and passes this far from the middle of the shoulders. */
const AXIS = { lean: Math.atan2(J.hips[0] - J.head[0], J.hips[1] - J.head[1]) / D2R, off: CHEST[0] - lerp(J.head[0], J.hips[0], (CHEST[1] - J.head[1]) / (J.hips[1] - J.head[1])) };
interface HandAsk { at: Vec; bend: number; hand: number; strip: ArmPose['strip']; rest: boolean; behind?: boolean; over?: boolean }

function bake(name: AcroName, box: StageBox, secs: number, release: number, crosses: boolean, ask: (t: number, panel: AcroFrame['panel']) => Ask): Acro {
  const frames: AcroFrame[] = [], n = Math.round(secs / DT), dy = box.h - FRAME_H;
  const first = ask(0, { x: 0, y: 0, rot: 0 });
  const px = new Spring(0, 15, 0.38), py = new Spring(0, 17, 0.4), pr = new Spring(0, 11, 0.3);
  const pelvis = new Spring(first.roll, 15, 0.62), thigh = new Spring(first.thigh, 13, 0.5), shin = new Spring(first.shin, 11, 0.45);
  const hair = new Spring(0, 12, 0.35), bow = new Spring(0, 14, 0.35), skirt = new Spring(0, 15, 0.45);
  const hands: [HandAsk, HandAsk][] = [], fixed: boolean[] = [];
  let lastHip: Vec | null = null, lastV: Vec = [0, 0], ax = 0;
  for (let i = 0; i <= n; i++) {
    const t = i * DT, panel = { x: px.x, y: py.x, rot: pr.x };
    const a = ask(t, panel);
    px.to(a.pull[0]); py.to(a.pull[1]); pr.to(a.pull[2]);
    const f = a.f, turn = f * (a.turn ?? 0), pel = pelvis.to(a.roll + a.lean) + turn * AXIS.lean;
    a.roll += turn * AXIS.lean; a.head += turn * AXIS.lean;
    a.chest = [a.chest[0] + turn * AXIS.off, a.chest[1]];
    const waist = add(a.chest, rot([f * (J.waist[0] - CHEST[0]), J.waist[1] - CHEST[1]], a.roll));
    const hip = add(waist, rot([f * (J.hips[0] - J.waist[0]), J.hips[1] - J.waist[1]], pel));
    if (lastHip) { const v: Vec = [(hip[0] - lastHip[0]) / DT, (hip[1] - lastHip[1]) / DT]; if (i > 1) ax = lerp(ax, clamp((v[0] - lastV[0]) / DT, -6000, 6000), 0.25); lastV = v; }
    lastHip = hip;
    const th = thigh.to(a.thigh, -ax * 0.35), sh = shin.to(a.shin, -ax * 0.45);
    hair.to(0, -ax * 0.16); bow.to(0, -ax * 0.2); skirt.to(0, -ax * 0.12);
    // everything settles into the exact rest frame at the end
    const fade = 1 - ramp(t, secs - 0.25, secs);
    const legs = [0, 1].map((k) => {
      const H = add(hip, rot([f * (J.hip[k][0] - J.hips[0]), J.hip[k][1] - J.hips[1]], pel));
      const side = f * (k === 0 ? 1 : -1);          // +1: this leg is on the right of the screen
      const ankle0: Vec = [a.stand + f * (J.ankle[k][0] - FRAME_W / 2), J.ankle[k][1] + dy];
      const kicked = a.kick * (side < 0 ? 1 : 0);
      const spread = side * 3;
      const T1 = 61.3 * lerp(1, 0.84, a.tuck), T2 = 68.6 * lerp(1, 0.86, a.tuck);
      const kf = add(H, rot([0, T1], -(th + spread))), af = add(kf, rot([0, T2], -(sh + spread * 0.4)));
      const kp = knee(H, ankle0, side);
      const p = a.plant * (1 - kicked);
      // the kicked foot: thigh stays near the other one, the shin folds up behind and outward
      const kk = add(H, rot([0, 59], 7)), ak = add(kk, rot([0, 50], 64));
      const K = mix(mix(kf, kk, kicked), kp, p), A = mix(mix(af, ak, kicked), ankle0, p);
      A[1] = Math.min(A[1], ankle0[1]);
      const air = Math.atan2(A[1] - K[1], A[0] - K[0]) / D2R - 90;
      return { kx: K[0], ky: K[1], ax: A[0], ay: A[1], foot: (1 - p) * air * 0.9 } satisfies LegPose;
    }) as [LegPose, LegPose];
    hands.push(a.hands); fixed.push(!!a.hold);
    frames.push({
      f, hip, pelvis: pel, torso: a.roll, head: a.head, yaw: a.yaw * f, pitch: a.pitch, arms: [] as unknown as [ArmPose, ArmPose], legs, shut: a.shut, smile: a.smile, hold: !!a.hold,
      hair: clamp(hair.x, -6, 6) * fade, bow: clamp(bow.x, -5, 5) * fade, skirt: clamp(skirt.x, -3.5, 3.5) * fade,
      panel: { x: panel.x * fade, y: panel.y * fade, rot: panel.rot * fade },
    });
  }
  // A free hand is asked for along straight and round paths joined together; averaging over up to SOFT steps either
  // side rounds the joins. The reach shrinks toward a hold or the rest pose, so those stay exact.
  const SOFT = 7;
  frames.forEach((fr, i) => {
    fr.arms = [0, 1].map((k) => {
      const side = fr.f * (k === 0 ? 1 : -1) > 0 ? 1 : 0, h = hands[i][side];
      let n = 0;
      while (n < SOFT && i - n > 0 && i + n < frames.length - 1 && !fixed[i - n] && !fixed[i + n] && !hands[i - n][side].rest && !hands[i + n][side].rest) n++;
      let x = 0, y = 0, w = 0;
      for (let j = -n; j <= n; j++) { const q = n + 1 - Math.abs(j), p = hands[i + j][side].at; x += q * p[0]; y += q * p[1]; w += q; }
      return { x: box.w - inside(box.w - inside(x / w)), y: y / w, bend: h.bend, hand: h.hand, strip: h.strip, rest: h.rest, behind: !!h.behind, over: !!h.over };
    }) as [ArmPose, ArmPose];
  });
  return { name, ms: secs * 1000, crosses, release: release * 1000, frames };
}
const add = (a: Vec, b: Vec): Vec => [a[0] + b[0], a[1] + b[1]];
/** Eases a coordinate to a stop 7 px from the stage's edge. */
const inside = (x: number) => (x > 14 ? x : 7 + 7 * Math.exp((x - 14) / 7));
const mix = (a: Vec, b: Vec, u: number): Vec => [lerp(a[0], b[0], u), lerp(a[1], b[1], u)];
/** Knee of a planted leg: seen from the front a bent knee comes mostly toward the viewer, and a little outward. */
function knee(H: Vec, A: Vec, side: number): Vec {
  const d = Math.hypot(A[0] - H[0], A[1] - H[1]), full = 129.7, u = 61.3 / full;
  // 2.4: where the drawing has the knee on a straight leg; the 30 keeps the start of a bend gradual
  const out = 2.4 + (Math.sqrt(Math.max(0, full * full - d * d) + 900) - 30) * 0.2;
  return [lerp(H[0], A[0], u) + side * out, lerp(H[1], A[1], u)];
}

/** Shoulder on a screen side (0 left, 1 right) for a chest centre and roll. */
const shoulderAt = (chest: Vec, roll: number, side: number): Vec => add(chest, rot([side ? 30.5 : -30.5, 0], roll));
/** A point that moves with the panel (px, turned about its centre). */
export function onPanel(p: Vec, panel: Panel, m: AcroFrame['panel']): Vec {
  const c: Vec = [(panel.x0 + panel.x1) / 2, (panel.top + panel.bottom) / 2];
  const r = rot([p[0] - c[0], p[1] - c[1]], m.rot);
  return [c[0] + r[0] + m.x, c[1] + r[1] + m.y];
}

// ------------------------------------------------------------------------------------------------ swing
const PHI = 37;             // degrees either way under a hold
const ARM = 84;             // hold to chest
const GRIP = 19;            // each hand from the middle of a hold
const INSET = 46;           // first and last hold from the panel's ends
const FALL = 430;           // speed at touchdown, px a second: how deep she crouches
const PASS = 0.37;          // seconds under one hold

export function swing(box: StageBox): Acro {
  const { panel: P, w } = box, dy = box.h - FRAME_H;
  const inset = Math.max(INSET, GRIP + P.r * 0.85);  // the outer hand past the round corner
  const first = P.x0 + inset, last = P.x1 - inset, span = Math.max(0, last - first);
  const hops = Math.max(1, Math.round(span / 158)), step = span / hops;
  // short panels: swing less, so a hold's two halves and a flight still fit between holds
  const phi = Math.min(PHI, Math.asin(clamp((step * 0.36) / ARM, 0.2, 1)) / D2R);
  const s = Math.sin(phi * D2R), c = Math.cos(phi * D2R);
  const dx = step - 2 * ARM * s;                     // flown between two holds
  const edge = (w: number) => w * 2 * phi * D2R / PASS;
  const om = edge(0.8);                              // speed at the ends of a pass, rad/s (the middle is faster)
  const vx = om * ARM * c, vy = om * ARM * s, fly = clamp(dx / vx, 0.14, 0.42);
  const rest0: Vec = [CHEST[0], CHEST[1] + dy], rest1: Vec = [w - CHEST[0], CHEST[1] + dy];
  const crouch: Vec = [rest0[0] - 7, rest0[1] + 21];
  const hang = P.top - 1 + ARM * c;
  // a panel high above her takes a longer jump and a longer drop
  const high = Math.sqrt(1 + Math.max(0, rest0[1] - hang) / 90);
  const tA = 0.4, tB = 0.3 * high, tD = 0.34 * high, tE = 1.0;
  const t1 = tA + tB, cycle = PASS + fly, t2 = t1 + cycle * hops + PASS, t3 = t2 + tD, end = t3 + tE;
  const grips = Array.from({ length: hops + 1 }, (_, i) => first + i * step);
  const land = new Spring(0, 12, 0.66);
  land.v = FALL;
  const dip: number[] = [0];
  for (let i = 0; i * DT <= tE + 0.1; i++) dip.push(land.to(0));
  const dipAt = (t: number) => { const i = clamp(t / DT, 0, dip.length - 2), k = Math.floor(i); return lerp(dip[k], dip[k + 1], i - k) * (1 - ramp(t, tE - 0.3, tE)); };
  const angle = (u: number) => { const m = 0.8; return phi * (hermite([-1, 0], [2 * m, 0], [1, 0], [2 * m, 0], 1, u)[0]); };
  const crossT = t1 + cycle * hops - fly / 2;        // she turns to face the panel in the last flight

  return bake('swing', box, end, t2, true, (t, m) => {
    const f = (t < crossT ? 1 : -1) as 1 | -1;
    let chest: Vec, roll = 0, hold = -1, next = -1, air = 0, weight = 0;
    if (t < tA) chest = mix(rest0, crouch, ramp(t, 0.02, tA - 0.04));
    else if (t < t1) {
      chest = hermite(crouch, [60, -260], [first - ARM * s, hang], [vx, vy], tB, t - tA);
      roll = -hermite([0, 0], [0, 0], [-phi, 0], [om / D2R, 0], tB, t - tA)[0] * 0.55; next = 0; air = (t - tA) / tB;
    } else if (t < t2) {
      const k = Math.min(hops, Math.floor((t - t1) / cycle)), u = t - t1 - k * cycle;
      if (u <= PASS) {
        const a = angle(u / PASS);
        hold = k; weight = 1;
        chest = [grips[k] + ARM * Math.sin(a * D2R), P.top - 1 + ARM * Math.cos(a * D2R)];
        roll = -a * 0.55;
      } else {
        const v = (u - PASS) / fly;
        chest = hermite([grips[k] + ARM * s, hang], [vx, -vy], [grips[k + 1] - ARM * s, hang], [vx, vy], fly, u - PASS);
        roll = -hermite([phi, 0], [om / D2R, 0], [-phi, 0], [om / D2R, 0], fly, u - PASS)[0] * 0.55; hold = k; next = k + 1; air = v;
      }
    } else if (t < t3) {
      chest = hermite([last + ARM * s, hang], [vx, -vy], [rest1[0], rest1[1]], [0, FALL], tD, t - t2);
      roll = -hermite([phi, 0], [om / D2R, 0], [0, 0], [0, 0], tD, t - t2)[0] * 0.55; hold = hops; air = (t - t2) / tD;
    } else chest = [rest1[0], rest1[1] + dipAt(t - t3)];

    const g = (k: number, side: number): Vec => onPanel([grips[k] + (side ? GRIP : -GRIP), P.top - 1], P, m);
    const hands = [0, 1].map((side) => {
      const out = side ? 1 : -1, S = shoulderAt(chest, roll, side);
      const k = f * out > 0 ? 0 : 1;                       // her left or right hand
      const rest: Vec = [chest[0] + f * (J.hand[k][0] - CHEST[0]), chest[1] + J.hand[k][1] - CHEST[1]];
      const restBend = k === 0 ? 0.68 : 0.15;
      if (t < tA) {
        // both arms swing down and back before the jump
        const u = ramp(t, 0.06, tA), back: Vec = [S[0] + out * 9 - 22, S[1] + 82];
        return { at: mix(rest, back, u), bend: lerp(restBend, 0.25, u), hand: 0, strip: 'open', rest: t < 0.1 } satisfies HandAsk;
      }
      if (t < t1) {
        // up past her sides to the edge
        const u = ease(air), th = lerp(side ? 15 : 35, side ? 178 : 182, u), to = g(0, side);
        const arc: Vec = [S[0] + out * Math.sin(th * D2R) * (side ? 78 : 44), S[1] + Math.cos(th * D2R) * 88], back: Vec = [S[0] + out * 9 - 22, S[1] + 82];
        return { at: mix(mix(back, arc, ramp(air, 0, 0.5)), to, ramp(air, 0.5, 1)), bend: 0.45, hand: 0, strip: air > 0.55 ? 'grip' : 'open', rest: false } satisfies HandAsk;
      }
      if (t < t2) {
        if (next < 0) return { at: g(hold, side), bend: 0.55, hand: 0, strip: 'grip', rest: false } satisfies HandAsk;
        const u = ease(air), a = g(hold, side), b = g(next, side);
        return { at: [lerp(a[0], b[0], u), lerp(a[1], b[1], u) - 15 * Math.sin(Math.PI * air)], bend: 0.5, hand: 0, strip: air > 0.12 && air < 0.8 ? 'open' : 'grip', rest: false } satisfies HandAsk;
      }
      // off the last hold: arms come down out to the sides, steady her, then go home
      const a = g(hops, side), wide: Vec = [S[0] + out * (side ? 40 : 62), S[1] + 50], u = clamp((t - t2) / (tD + 0.06), 0, 1);
      const th = lerp(172, 52, ease(u)), arc: Vec = [S[0] + out * Math.sin(th * D2R) * (side ? 52 : 80), S[1] + Math.cos(th * D2R) * 80];
      const go = ramp(t, t3 + 0.16, t3 + 0.66);
      let at = mix(mix(a, arc, ramp(t, t2, t2 + 0.2)), wide, ramp(t, t3 - 0.06, t3 + 0.2));
      // her hand comes round to the hip from outside it
      const via: Vec = [lerp(wide[0], rest[0], go) + out * 16 * Math.sin(Math.PI * go) * (k === 0 ? 1 : 0.2), lerp(wide[1], rest[1], go) + 14 * Math.sin(Math.PI * go)];
      if (go > 0) at = via;
      return { at, bend: lerp(0.4, restBend, go), hand: 0, strip: t < t2 + 0.05 ? 'grip' : 'open', rest: t > t3 + 0.66 } satisfies HandAsk;
    }) as unknown as [HandAsk, HandAsk];

    const moving = ramp(t, tA, t1) * (1 - ramp(t, t2, t2 + 0.2));
    // the lower the panel's edge, the more she folds her legs to keep them off the floor
    const drop = P.top + ARM + (FRAME_H - CHEST[1]) - box.h + 12;
    const fold = clamp(drop / 45, 0.25, 1);
    const cx = (P.x0 + P.x1) / 2, load = weight;
    return {
      hold: weight === 1, chest, roll, lean: 0, f, head: roll * 0.25 + keys(t, [[0, 0], [tA * 0.7, 5], [t1, 0], [t2, 0], [t3, -3], [t3 + 0.5, 0]]),
      yaw: keys(t, [[0, 0], [0.15, 9], [crossT - 0.15, 7], [crossT + 0.15, -7], [t3 + 0.2, -7], [t3 + 0.7, 0]]),
      turn: 1 - Math.min(1, Math.abs(t - crossT) / 0.2) ** 2 * (3 - 2 * Math.min(1, Math.abs(t - crossT) / 0.2)),
      pitch: keys(t, [[0, 0], [0.2, -8], [t1, -8], [t1 + 0.3, 0], [t2, 0], [t3, 6], [t3 + 0.4, 0]]),
      hands, plant: 1 - ramp(t, tA + 0.02, tA + 0.12) + ramp(t, t3 - 0.1, t3), stand: t < (tA + t3) / 2 ? FRAME_W / 2 : w - FRAME_W / 2,
      thigh: moving * (hold >= 0 && weight ? -roll * 0.9 : -6), shin: -moving * (22 + 34 * fold), tuck: moving * fold, kick: 0,
      shut: false, smile: t > tA && t < t3 + 0.55,
      pull: [0, load * 3.2, load * ((grips[Math.max(0, hold)] - cx) / Math.max(1, cx - P.x0)) * 1.5],
    };
  });
}

// ------------------------------------------------------------------------------------------------ hug
export function hug(box: StageBox): Acro {
  const { panel: P } = box, dy = box.h - FRAME_H;
  const rest0: Vec = [CHEST[0], CHEST[1] + dy];
  // her side against the panel's edge, a little over it
  const close = P.x0 - 84 + 8;
  const shift = Math.max(0, close), tIn = 0.72, tOut = 3.55, end = 4.5;
  return bake('hug', box, end, tOut, false, (t, m) => {
    // two small steps in, one out
    const u = ramp(t, 0.2, tIn), back = ramp(t, tOut, tOut + 0.42), on = u * (1 - back);
    const hop = 9 * Math.sin(Math.PI * clamp((t - 0.24) / 0.36, 0, 1)) + 7 * Math.sin(Math.PI * clamp((t - tOut - 0.04) / 0.32, 0, 1));
    const held = ramp(t, tIn - 0.05, tIn + 0.3) * (1 - ramp(t, tOut - 0.3, tOut));
    const rock = Math.sin((t - tIn) * 2 * Math.PI * 0.62) * held;
    const roll = 7.5 * on + 1.5 * rock - 3 * Math.sin(Math.PI * clamp(t / 0.3, 0, 1)) * (1 - u);
    const chest: Vec = [rest0[0] + shift * on + 8 * on + m.x * on + 1.5 * rock, rest0[1] + 1.5 * on + 4 * Math.sin(Math.PI * clamp(t / 0.28, 0, 1)) - hop];
    const hands = [0, 1].map((side) => {
      const out = side ? 1 : -1, S = shoulderAt(chest, roll, side), k = side ? 0 : 1;
      const rest: Vec = [chest[0] + J.hand[k][0] - CHEST[0], chest[1] + J.hand[k][1] - CHEST[1]];
      // arms open toward the panel, then close round its edge: the near one behind it, the far one across the front
      const open: Vec = side ? [S[0] + 62, S[1] - 26] : [S[0] + 34, S[1] + 62];
      const y = clamp(S[1] + (side ? 26 : 40), P.top + 26, P.bottom - 20);
      const wrap = onPanel(side ? [P.x0 + 50, y] : [P.x0 + 26, y], P, m);
      wrap[1] += rock * (side ? -2 : 2);
      const a = ramp(t, 0.1, 0.46), b = ramp(t, 0.42, tIn + 0.12), c = ramp(t, tOut, tOut + 0.3), d = ramp(t, tOut + 0.16, tOut + 0.68);
      let at = mix(mix(rest, open, a), wrap, b);
      at = mix(mix(at, side ? [S[0] + 50, S[1] + 34] : [S[0] + 8, S[1] + 84], c), rest, d);
      const bend = lerp(k === 0 ? 0.68 : 0.15, side ? 0.22 : 0.62, ramp(t, 0.1, 0.24) * (1 - d));
      return { at, bend, hand: side ? 0 : 8 * b * (1 - c), strip: a > 0.3 && d < 0.5 ? 'flat' : 'open', rest: t < 0.1 || t > tOut + 0.68, behind: !!side && b > 0.02 && c < 0.6, over: !side && a > 0.5 && c < 0.5 } satisfies HandAsk;
    }) as unknown as [HandAsk, HandAsk];
    return {
      chest, roll, lean: -2.5 * on, f: 1, head: keys(t, [[0, 0], [0.3, -3], [tIn + 0.1, 17], [tOut - 0.1, 17], [tOut + 0.5, 0]]) + 1.2 * rock,
      yaw: keys(t, [[0, 0], [0.2, 10], [tIn, 6], [tOut, 6], [tOut + 0.2, 9], [tOut + 0.7, 0]]), pitch: keys(t, [[0.3, 0], [tIn + 0.2, 4], [tOut - 0.2, 4], [tOut + 0.3, 0]]),
      hands, plant: 1, stand: FRAME_W / 2 + (shift + 4) * on, thigh: 0, shin: 0, tuck: 0,
      kick: ramp(t, tIn + 0.1, tIn + 0.5) * (1 - ramp(t, tOut - 0.35, tOut)),
      shut: t > tIn + 0.12 && t < tOut - 0.12, smile: t > 0.25 && t < end - 0.25,
      pull: [-(3.2 * held), 0, -(0.9 * held + 0.5 * rock)],
    };
  });
}

/** The pose at a time. Positions blend between baked steps; drawings change on the step. */
export function frameAt(a: Acro, ms: number): AcroFrame {
  const x = clamp(ms / 1000 / DT, 0, a.frames.length - 1), i = Math.floor(x), u = x - i;
  const A = a.frames[i], B = a.frames[Math.min(i + 1, a.frames.length - 1)];
  if (!u || A.f !== B.f) return A;
  const L = (p: number, q: number) => lerp(p, q, u);
  return {
    ...A, hip: mix(A.hip, B.hip, u), pelvis: L(A.pelvis, B.pelvis), torso: L(A.torso, B.torso), head: L(A.head, B.head), yaw: L(A.yaw, B.yaw), pitch: L(A.pitch, B.pitch),
    arms: A.arms.map((p, k) => ({ ...p, x: L(p.x, B.arms[k].x), y: L(p.y, B.arms[k].y), bend: L(p.bend, B.arms[k].bend), hand: L(p.hand, B.arms[k].hand) })) as [ArmPose, ArmPose],
    legs: A.legs.map((p, k) => ({ kx: L(p.kx, B.legs[k].kx), ky: L(p.ky, B.legs[k].ky), ax: L(p.ax, B.legs[k].ax), ay: L(p.ay, B.legs[k].ay), foot: L(p.foot, B.legs[k].foot) })) as [LegPose, LegPose],
    hair: L(A.hair, B.hair), bow: L(A.bow, B.bow), skirt: L(A.skirt, B.skirt),
    panel: { x: L(A.panel.x, B.panel.x), y: L(A.panel.y, B.panel.y), rot: L(A.panel.rot, B.panel.rot) },
  };
}
