// Tabs and panes of the main window. A tab keeps its own history and stays mounted while another one is in front,
// so a half-done exercise or a search is still there on the way back. Pure state: App.svelte ties it to the window.
import { createContext } from 'svelte';
import { normalizePath, placeOf } from './routes.ts';

/** More tabs than this cost memory (docs/PLAN.md, section 6) and no longer fit their strip. */
export const MAX_TABS = 8;
/** Narrowest useful pane, and the gutter between two. */
export const MIN_PANE = 360;
export const GUTTER = 8;
/** Golden ratio split (61.8% / 38.2%): primary pane stays wide while the side pane stays readable. */
export const PHI_RATIO = 0.618;
/** Harmonic snap stops for the divider, within 12 px of the drop point. */
export const SNAP_RATIOS = [0.382, 0.5, PHI_RATIO] as const;

interface Entry { path: string; scroll: number }

let serial = 0;

export class Tab {
  readonly id = `t${++serial}`;
  entries = $state.raw<Entry[]>([]);
  index = $state(0);
  /** Goes up when the tab shows another page; the page is built again for it. */
  visit = $state(0);
  /** Its page exists: built when the tab is first in front, so a restored window does not build eight pages. */
  mounted = $state(false);
  /** The scroll box, set by TabView. */
  box: HTMLElement | undefined;

  constructor(path: string) { this.entries = [{ path: normalizePath(path), scroll: 0 }]; }

  get path(): string { return this.entries[this.index].path; }
  get place() { return placeOf(this.path); }
  get canBack(): boolean { return this.index > 0 || !!this.place.parent; }
  get canForward(): boolean { return this.index < this.entries.length - 1; }
  /** Scroll position the page had when the tab left it. */
  get scroll(): number { return this.entries[this.index].scroll; }

  private keepScroll() {
    const top = this.box?.scrollTop ?? 0;
    this.entries = this.entries.map((e, i) => (i === this.index ? { ...e, scroll: top } : e));
  }
  go(path: string) {
    const to = normalizePath(path);
    if (to === this.path) { this.box?.scrollTo({ top: 0, behavior: 'smooth' }); return; }
    this.keepScroll();
    this.entries = [...this.entries.slice(0, this.index + 1), { path: to, scroll: 0 }];
    this.index++;
    this.visit++;
  }
  /** The same page under a new address (the search box writes its query there). */
  rename(path: string) {
    const to = normalizePath(path);
    if (to !== this.path) this.entries = this.entries.map((e, i) => (i === this.index ? { ...e, path: to } : e));
  }
  back() {
    if (this.index > 0) { this.keepScroll(); this.index--; this.visit++; } else if (this.place.parent) this.go(this.place.parent);
  }
  forward() {
    if (this.canForward) { this.keepScroll(); this.index++; this.visit++; }
  }
}

export class Pane {
  tabs = $state.raw<Tab[]>([]);
  activeId = $state('');
  constructor(tabs: Tab[], active = 0) {
    this.tabs = tabs;
    this.activeId = tabs[active]?.id ?? tabs[0].id;
  }
  get active(): Tab { return this.tabs.find((t) => t.id === this.activeId) ?? this.tabs[0]; }
}

interface Saved { panes: { tabs: string[]; active: number }[]; focused: number; ratio: number; rail: boolean }

export class Workspace {
  panes = $state.raw<Pane[]>([new Pane([new Tab('/')])]);
  focused = $state(0);
  /** Share of the width the first pane takes. */
  ratio = $state(PHI_RATIO);
  /** The sidebar shows icons only. */
  rail = $state(false);

  constructor() { this.front(this.tab); }

  get pane(): Pane { return this.panes[this.focused] ?? this.panes[0]; }
  /** The tab that keys, links in the sidebar and the window's address belong to. */
  get tab(): Tab { return this.pane.active; }
  get tabs(): Tab[] { return this.panes.flatMap((p) => p.tabs); }
  get split(): boolean { return this.panes.length > 1; }
  get full(): boolean { return this.tabs.length >= MAX_TABS; }
  paneOf(tab: Tab): number { return this.panes.findIndex((p) => p.tabs.includes(tab)); }

  /** Brings a tab to the front of its pane and gives that pane the focus. */
  front(tab: Tab) {
    const at = this.paneOf(tab);
    if (at < 0) return;
    tab.mounted = true;
    this.panes[at].activeId = tab.id;
    this.focused = at;
  }
  focusPane(at: number) { if (this.panes[at]) this.focused = at; }

  /** A new tab, or the current one when there is no room for another. */
  open(path: string, { pane = this.focused, behind = false } = {}): Tab {
    if (this.full) { this.tab.go(path); return this.tab; }
    const tab = new Tab(path), p = this.panes[pane] ?? this.pane;
    // Opened behind, several in a row: at the end, in the order they were asked for.
    const at = behind ? p.tabs.length : p.tabs.indexOf(p.active) + 1;
    p.tabs = [...p.tabs.slice(0, at), tab, ...p.tabs.slice(at)];
    if (!behind) this.front(tab);
    return tab;
  }
  /** Opens beside the focused pane, splitting the window when it is whole. */
  openBeside(path: string): Tab {
    if (this.split) return this.open(path, { pane: this.focused === 0 ? 1 : 0 });
    if (this.full) return this.open(path);
    const tab = new Tab(path);
    this.panes = [...this.panes, new Pane([tab])];
    this.front(tab);
    return tab;
  }
  /** From outside the window (the word bubble, the tray): an exercise in progress is not replaced. */
  openOutside(path: string) {
    const to = normalizePath(path);
    const shown = this.tabs.find((t) => t.path === to);
    if (shown) this.front(shown);
    else if (this.tab.place.practice) this.open(to);
    else this.tab.go(to);
  }

  close(tab: Tab) {
    const at = this.paneOf(tab);
    if (at < 0) return;
    const pane = this.panes[at], i = pane.tabs.indexOf(tab);
    if (pane.tabs.length === 1) {
      if (this.split) return this.dropPane(at);
      pane.tabs = [new Tab('/')];
      return this.front(pane.tabs[0]);
    }
    const wasActive = pane.active === tab, focused = this.focused;
    pane.tabs = pane.tabs.filter((t) => t !== tab);
    // The tab after the closed one comes forward, as the ARIA tabs pattern has it; the focus stays in its pane.
    if (wasActive) { this.front(pane.tabs[Math.min(i, pane.tabs.length - 1)]); this.focused = focused; }
  }
  closeOthers(tab: Tab) {
    const pane = this.panes[this.paneOf(tab)];
    pane.tabs = [tab];
    this.front(tab);
  }
  private dropPane(at: number) {
    this.panes = this.panes.filter((_, i) => i !== at);
    this.focused = 0;
    this.front(this.tab);
  }
  /** One pane again; the second pane's tabs move to the end of the first. */
  unsplit() {
    if (!this.split) return;
    const tab = this.tab, [a, b] = this.panes;
    a.tabs = [...a.tabs, ...b.tabs];
    this.panes = [a];
    this.front(tab);
  }
  toggleSplit() {
    if (this.split) this.unsplit();
    else this.openBeside(this.tab.place.nav === 'search' ? '/' : '/search');
  }
  /** Moves a tab to `index` of pane `to` (1 on a whole window splits it). */
  move(tab: Tab, to: number, index = Infinity) {
    const from = this.paneOf(tab);
    if (from < 0) return;
    if (from === to) {
      const rest = this.panes[to].tabs.filter((t) => t !== tab), at = Math.min(index, rest.length);
      this.panes[to].tabs = [...rest.slice(0, at), tab, ...rest.slice(at)];
      return;
    }
    const source = this.panes[from];
    // The only tab of a whole window has nothing to leave behind.
    if (!this.split && source.tabs.length === 1) return;
    const i = source.tabs.indexOf(tab), left = source.tabs.filter((t) => t !== tab);
    if (this.split) {
      const target = this.panes[to], at = Math.min(index, target.tabs.length);
      target.tabs = [...target.tabs.slice(0, at), tab, ...target.tabs.slice(at)];
    } else this.panes = to === 0 ? [new Pane([tab]), source] : [source, new Pane([tab])];
    if (left.length) {
      const next = source.active === tab ? left[Math.min(i, left.length - 1)] : source.active;
      source.tabs = left;
      source.activeId = next.id;
      next.mounted = true;
    } else this.panes = this.panes.filter((p) => p !== source);
    this.front(tab);
  }
  cycle(step: number) {
    const { tabs, active } = this.pane;
    this.front(tabs[(tabs.indexOf(active) + step + tabs.length) % tabs.length]);
  }

  save(): Saved {
    return {
      panes: this.panes.map((p) => ({ tabs: p.tabs.map((t) => t.path), active: p.tabs.indexOf(p.active) })),
      focused: this.focused, ratio: this.ratio, rail: this.rail,
    };
  }
  /** Takes what `save` wrote; anything else leaves the one Home tab. */
  restore(saved: unknown) {
    const s = saved as Partial<Saved> | null;
    if (!s || !Array.isArray(s.panes)) return;
    let room = MAX_TABS;
    const panes = s.panes.slice(0, 2).flatMap((p) => {
      const paths = Array.isArray(p?.tabs) ? p.tabs.filter((x) => typeof x === 'string').slice(0, room) : [];
      room -= paths.length;
      return paths.length ? [new Pane(paths.map((x) => new Tab(x)), Number.isInteger(p.active) ? p.active : 0)] : [];
    });
    if (!panes.length) return;
    this.panes = panes;
    this.focused = s.focused === 1 && panes.length > 1 ? 1 : 0;
    for (const p of panes) p.active.mounted = true;
    if (typeof s.ratio === 'number' && s.ratio > 0.1 && s.ratio < 0.9) this.ratio = s.ratio;
    this.rail = s.rail === true;
  }
}

/** First pane's share for a divider dropped at `x` of `width`: both panes stay usable, and harmonic stops hold on. */
export function dividerRatio(x: number, width: number): number {
  const usable = width - GUTTER;
  if (usable <= 0) return 0.5;
  const min = Math.min(0.5, MIN_PANE / usable);
  const r = Math.min(1 - min, Math.max(min, x / usable));
  let best = r, bestDist = 12;
  for (const stop of SNAP_RATIOS) {
    if (stop < min || stop > 1 - min) continue;
    const dist = Math.abs(r - stop) * usable;
    if (dist < bestDist) { best = stop; bestDist = dist; }
  }
  return best;
}

export const workspace = new Workspace();

/** What a page knows about the tab it is in. */
export interface PageContext {
  tab: Tab;
  /** In front of the focused pane: single-key shortcuts go to this page and no other. */
  readonly keys: boolean;
}
export const [getPage, setPage] = createContext<PageContext>();
