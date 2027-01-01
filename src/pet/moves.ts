// When the assistant plays a move with the word panel. Counted in words shown, not minutes, so a slow pace does not
// make her restless: a hug every few words, and now and then she swings to the panel's other side as the word changes.

export type Move = 'hug' | 'swing';

const HUG: [number, number] = [3, 5];
const SWING: [number, number] = [5, 8];

export interface MovePlan {
  /** Call once per word change; the move to play with it, if any. A move that could not play is asked for again soon. */
  next(can: { swing: boolean }): Move | null;
}

export function createMovePlan(random: () => number = Math.random): MovePlan {
  const roll = ([a, b]: [number, number]) => a + Math.floor(random() * (b - a + 1));
  // the first of each comes early
  let hug = 2, swing = 4;
  return {
    next(can) {
      hug--; swing--;
      // one move per word: a swing that is due goes first, and the hug waits for the next word
      if (swing <= 0 && can.swing) { swing = roll(SWING); hug = Math.max(hug, 1); return 'swing'; }
      if (hug <= 0) { hug = roll(HUG); return 'hug'; }
      return null;
    },
  };
}
