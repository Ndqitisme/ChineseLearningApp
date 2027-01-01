// Draws one frame of an acrobatic move (acro.ts) with the rig's own parts. Body, head and legs are the atlas drawings
// the other clips use; an arm away from rest is a straightened strip (acro.webp) laid along a curve through shoulder,
// elbow and hand, so no bend folds it.
import { J, type AcroFrame, type StageBox, type Vec } from './acro.ts';
import type { DrawItem, RigJson, RigPlayer } from './rig-player.js';

export interface StripSheet { size: [number, number]; pxPerUnit: number; half: number; head: number; joints: [number, number, number, number]; length: number; strips: Record<'open' | 'grip' | 'flat', number> }
export interface AcroAssets { sheet: StripSheet; image: ImageBitmap }

type M = [number, number, number, number, number, number];
const D2R = Math.PI / 180;
const mul = (m: M, n: M): M => [m[0] * n[0] + m[2] * n[1], m[1] * n[0] + m[3] * n[1], m[0] * n[2] + m[2] * n[3], m[1] * n[2] + m[3] * n[3], m[0] * n[4] + m[2] * n[5] + m[4], m[1] * n[4] + m[3] * n[5] + m[5]];
const T = (x: number, y: number): M => [1, 0, 0, 1, x, y];
const R = (deg: number): M => { const c = Math.cos(deg * D2R), s = Math.sin(deg * D2R); return [c, s, -s, c, 0, 0]; };
const S = (x: number, y: number): M => [x, 0, 0, y, 0, 0];
const ap = (m: M, p: readonly number[]): Vec => [m[0] * p[0] + m[2] * p[1] + m[4], m[1] * p[0] + m[3] * p[1] + m[5]];
const clamp = (x: number, a: number, b: number) => Math.max(a, Math.min(b, x));
const smooth = (u: number) => { const x = clamp(u, 0, 1); return x * x * (3 - 2 * x); };
const dist = (a: readonly number[], b: readonly number[]) => Math.hypot(b[0] - a[0], b[1] - a[1]);
const ang = (a: readonly number[], b: readonly number[]) => Math.atan2(b[1] - a[1], b[0] - a[0]);
const wrap = (a: number) => Math.atan2(Math.sin(a), Math.cos(a));
/** A rigid part: art point `from` lands on `to`, turned by `deg`, mirrored when f is -1. */
const place = (from: readonly number[], to: readonly number[], deg: number, f: number): M => mul(T(to[0], to[1]), mul(R(deg), mul(S(f, 1), T(-from[0], -from[1]))));
/** A limb segment: the art bone a-b lands on A-B, stretched along itself only. */
const bone = (a: readonly number[], b: readonly number[], A: readonly number[], B: readonly number[], f: number): M =>
  mul(T(A[0], A[1]), mul(R(ang(A, B) / D2R), mul(S(clamp(dist(A, B) / dist(a, b), 0.7, 1.1), f), mul(R(-ang(a, b) / D2R), T(-a[0], -a[1])))));

const ROW = 3, COLS = 4;      // strip mesh: frame px along the arm, cells across it
const HAND_AT = 99;           // the hand's centre along a strip
const UPPER = 47;             // shoulder to elbow along a strip

/** Gives the player the arm strips and a mesh for each arm. */
export function prepareAcro(player: RigPlayer, a: AcroAssets) {
  player.addTexture('acro', a.image);
  const rows = Math.round(a.sheet.length / ROW), idx: number[] = [];
  for (let j = 0; j < rows; j++) for (let i = 0; i < COLS; i++) { const q = j * (COLS + 1) + i; idx.push(q, q + 1, q + COLS + 2, q, q + COLS + 2, q + COLS + 1); }
  for (const [name, x] of Object.entries(a.sheet.strips)) {
    const uv = new Float32Array((rows + 1) * (COLS + 1) * 2), w = 2 * a.sheet.half * a.sheet.pxPerUnit;
    for (let j = 0, o = 0; j <= rows; j++) for (let i = 0; i <= COLS; i++) { uv[o++] = (x + (w * i) / COLS) / a.sheet.size[0]; uv[o++] = j / rows; }
    for (const k of [0, 1]) player.addRibbon(`acro.${name}.${k}`, { tex: 'acro', uv, idx: new Uint16Array(idx) });
  }
}

/** The strip's vertices along the arm: the elbow and wrist turn over a stretch of arm, not at a point. */
function ribbon(sheet: StripSheet, from: Vec, hand: Vec, bend: number, turn: number, side: number): Float32Array {
  const l1 = UPPER, l2 = HAND_AT - UPPER, full = l1 + l2;
  let d = dist(from, hand) || 1;
  const reach = full * 1.04;
  if (d > reach) { hand = [from[0] + (hand[0] - from[0]) * reach / d, from[1] + (hand[1] - from[1]) * reach / d]; d = reach; }
  const along = (l1 * l1 - l2 * l2 + d * d) / (2 * d), h = Math.sqrt(Math.max(0, l1 * l1 - along * along));
  const ux = (hand[0] - from[0]) / d, uy = (hand[1] - from[1]) / d;
  // The elbow stands out to her side on a hanging or raised arm and hangs below an arm held level. Degrees from straight
  // down, + outward: between the two the arm passes straight, as if the elbow came round toward the viewer.
  const from0 = Math.atan2(ux * side, uy) / D2R;
  const out = (1 - 2 * smooth((from0 - 32) / 40)) * (from0 < -100 ? 1 - 2 * smooth((-100 - from0) / 40) : 1) * side * bend * h;
  const elbow: Vec = [from[0] + ux * along + uy * out, from[1] + uy * along - ux * out];
  const a1 = ang(from, elbow), a2 = a1 + wrap(ang(elbow, hand) - a1), a3 = a2 + turn * D2R;
  const k1 = clamp(dist(from, elbow) / l1, 0.6, 1.08), k2 = clamp(dist(elbow, hand) / l2, 0.55, 1.08);
  const rows = Math.round(sheet.length / ROW), pos = new Float32Array((rows + 1) * (COLS + 1) * 2);
  const angle = (u: number) => a1 + (a2 - a1) * smooth((u - l1 + 12) / 24) + (a3 - a2) * smooth((u - sheet.joints[2] + 5) / 10);
  const k = (u: number) => k1 + (k2 - k1) * smooth((u - l1 + 8) / 16);
  const pts: [number, number, number, number][] = [];
  // walk out from the shoulder in small steps, both ways
  const STEP = 1, at = (u: number): Vec => {
    let x = 0, y = 0;
    for (let s = 0; s < Math.abs(u); s += STEP) { const du = Math.min(STEP, Math.abs(u) - s), m = Math.sign(u) * (s + du / 2), a = angle(m); x += Math.cos(a) * du * k(m) * Math.sign(u); y += Math.sin(a) * du * k(m) * Math.sign(u); }
    return [x, y];
  };
  // rounding the elbow cuts the corner: the small miss at the hand is spread along the arm
  const e = at(HAND_AT), miss: Vec = [hand[0] - from[0] - e[0], hand[1] - from[1] - e[1]];
  for (let j = 0; j <= rows; j++) {
    const u = (j / rows) * sheet.length - sheet.head, p = at(u), w = clamp(u / HAND_AT, 0, 1);
    pts.push([from[0] + p[0] + miss[0] * w, from[1] + p[1] + miss[1] * w, 0, 0]);
  }
  for (let j = 0, o = 0; j <= rows; j++) {
    const p = pts[Math.max(0, j - 1)], q = pts[Math.min(rows, j + 1)], a = Math.atan2(q[1] - p[1], q[0] - p[0]);
    for (let i = 0; i <= COLS; i++) {
      const v = ((i / COLS) * 2 - 1) * sheet.half * side;
      pos[o++] = pts[j][0] + Math.sin(a) * v; pos[o++] = pts[j][1] - Math.cos(a) * v;
    }
  }
  return pos;
}

export function acroItems(sheet: StripSheet, F: AcroFrame, box: StageBox, rig: RigJson): DrawItem[] {
  const f = F.f, items: DrawItem[] = [], parts = rig.parts as Record<string, { z: number }>;
  const sec = rig.secondary as Record<string, { anchorY: number; depth: number; box?: number[] }>;
  const sway = (name: string, px: number) => [px * f, sec[name].anchorY, sec[name].depth];
  const Mp = place(J.hips, F.hip, F.pelvis, f), waist = ap(Mp, J.waist);
  const Mt = place(J.waist, waist, F.torso, f), neck = ap(Mt, J.neck);
  const Mn = place(J.neck, neck, F.torso + (F.head - F.torso) * 0.45, f), Mh = place(J.head, ap(Mn, J.head), F.head, f);

  items.push({ z: parts.pelvis.z, mesh: 'pelvis', mats: [Mp], sway: sway('pelvis', F.skirt) });
  items.push({ z: parts['torso.noLeftSleeve'].z, mesh: 'torso.noLeftSleeve', mats: [Mt], sway: sway('bow', F.bow), box: sec.bow.box });
  items.push({ z: parts.neck.z, mesh: 'neck', mats: [Mn] });

  const chains = rig.chains as Record<string, { z: number; bones: [Vec, Vec][] }>;
  F.legs.forEach((L, k) => {
    const name = k ? 'rightLeg' : 'leftLeg', c = chains[name], H = ap(Mp, J.hip[k]), K: Vec = [L.kx, L.ky], A: Vec = [L.ax, L.ay];
    items.push({ z: c.z, mesh: name, mats: [bone(...c.bones[0], H, K, f), bone(...c.bones[1], K, A, f), place(c.bones[2][0], A, L.foot, f)] });
  });

  F.arms.forEach((a, k) => {
    const rest = k ? 'rightArm.rest' : 'leftArm.rest';
    if (a.rest) { items.push({ z: chains[rest].z, mesh: rest, mats: [Mt, Mt, Mt], tm: Mt }); return; }
    const side = (k ? -1 : 1) * f, s0 = ap(Mt, J.shoulder[k]), hand: Vec = [a.x, a.y];
    // a raised arm takes its shoulder up and in with it
    const up = smooth((s0[1] - hand[1] + 20) / 90), from: Vec = ap(Mt, [J.shoulder[k][0] + (k ? 1 : -1) * 4 * up, J.shoulder[k][1] - 3 * up + 1]);
    const P = box.panel, r = P.r;
    const hole = a.behind ? [(P.x0 + P.x1) / 2 + F.panel.x, box.h - (P.top + P.bottom) / 2 - F.panel.y, (P.x1 - P.x0) / 2, (P.bottom - P.top) / 2, r] : undefined;
    items.push({ z: a.behind ? 6.5 : a.over ? 15 : 13.5, mesh: `acro.${a.strip}.${k}`, mats: [[1, 0, 0, 1, 0, 0]], pos: ribbon(sheet, from, hand, a.bend, a.hand * side, side), hole });
  });

  const head = rig.head as { front: { closed: string }; warp: object }, face = rig.face as { smile: { part: string } };
  const turn = [F.yaw * D2R, F.pitch * D2R], warp = head.warp;
  items.push({ z: parts.backHair.z, mesh: 'backHair', mats: [Mh, Mt], sway: sway('backHair', F.hair), turn, warp });
  items.push({ z: 16, mesh: F.shut ? head.front.closed : 'head', mats: [Mh], turn, warp });
  items.push({ z: parts.frontHair.z, mesh: 'frontHair', mats: [Mh], sway: sway('frontHair', F.hair * 0.6), turn, warp });
  if (F.smile) items.push({ z: 18, mesh: face.smile.part, mats: [Mh], turn, warp });
  return items;
}
