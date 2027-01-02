import { tick } from 'svelte';

const reduced = matchMedia('(prefers-reduced-motion: reduce)');
const parts = () => new Map([...document.querySelectorAll<HTMLElement>('[data-morph]')].filter((el) => el.offsetParent).map((el) => [el, el.getBoundingClientRect()]));

/** Runs a layout change (split, sidebar width) and glides what moved from its old place to the new one. The layout
 *  itself happens once; only transform and opacity are animated, so no frame lays a page out again.
 *  Not a view transition: WebKitGTK 2.52 under software rendering leaves the window black after one. */
export async function morph(change: () => void) {
  const before = reduced.matches ? undefined : parts();
  change();
  if (!before) return;
  await tick();
  const style = getComputedStyle(document.documentElement);
  const duration = parseFloat(style.getPropertyValue('--move'));
  if (!duration || duration <= 1) return;
  const easeMove = style.getPropertyValue('--ease-move').trim() || 'cubic-bezier(0.32, 0.72, 0, 1)';
  const easeOut = style.getPropertyValue('--ease-out').trim() || style.getPropertyValue('--ease-in').trim() || 'cubic-bezier(0.16, 1, 0.3, 1)';
  for (const [el, now] of parts()) {
    const old = before.get(el);
    const dx = old ? old.left - now.left : 24;
    const dy = old ? old.top - now.top : 0;
    if (!dx && !dy) continue;
    el.animate([{ transform: `translate(${dx}px, ${dy}px)`, ...(old ? {} : { opacity: 0 }) }, { transform: 'none' }],
      { duration, easing: old ? easeMove : easeOut });
  }
}
