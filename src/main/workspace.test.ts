import { describe, expect, it } from 'vitest';
import { normalizePath, placeOf } from './routes.ts';
import { dividerRatio, GUTTER, MAX_TABS, MIN_PANE, PHI_RATIO, Workspace } from './workspace.svelte.ts';

const paths = (w: Workspace) => w.panes.map((p) => p.tabs.map((t) => t.path));
const fresh = (...open: string[]) => {
  const w = new Workspace();
  for (const p of open) w.open(p);
  return w;
};

describe('paths', () => {
  it('have one spelling', () => {
    for (const p of ['#/word/吃', '/word/%E5%90%83', 'word/吃/']) expect(normalizePath(p)).toBe('/word/%E5%90%83');
    expect(normalizePath('#')).toBe('/');
  });
  it('know the page above them', () => {
    expect(placeOf('/quiz/meaning/topic/drinks').parent).toBe('/topic/drinks');
    expect(placeOf('/tones/hsk/2/3').parent).toBe('/hsk/2');
    expect(placeOf('/write/starred').parent).toBe('/notebook');
    expect(placeOf('/settings/voice').parent).toBeUndefined();
    expect(placeOf('/no-such-page').title).toBe('Trang chủ');
  });
});

describe('a tab', () => {
  it('goes back and forward through its own pages', () => {
    const t = new Workspace().tab;
    t.go('/topics');
    t.go('/topic/drinks');
    t.back();
    expect([t.path, t.canForward]).toEqual(['/topics', true]);
    t.forward();
    expect(t.path).toBe('/topic/drinks');
    t.back();
    t.go('/search');
    expect(t.canForward).toBe(false);
  });
  it('leads up when it has no earlier page', () => {
    const w = fresh('/quiz/meaning/hsk/1');
    w.tab.back();
    expect(w.tab.path).toBe('/hsk/1');
  });
  it('keeps its page when only the address changes', () => {
    const t = new Workspace().tab;
    t.go('/search');
    const visit = t.visit;
    t.rename('/search/an');
    expect([t.path, t.visit]).toEqual(['/search/an', visit]);
  });
});

describe('tabs', () => {
  it('open beside the one in use or behind the rest, and the next one comes forward on close', () => {
    const w = fresh('/topics', '/search');
    w.front(w.tabs[1]);
    w.open('/review', { behind: true });
    expect(paths(w)).toEqual([['/', '/topics', '/search', '/review']]);
    expect(w.tab.path).toBe('/topics');
    w.close(w.tab);
    expect(w.tab.path).toBe('/search');
  });
  it('closing the last one leaves Home', () => {
    const w = new Workspace();
    w.tab.go('/topics');
    w.close(w.tab);
    expect(paths(w)).toEqual([['/']]);
  });
  it('stop at the limit and use the tab in front', () => {
    const w = fresh(...Array.from({ length: MAX_TABS + 2 }, () => '/topics'));
    expect(w.tabs.length).toBe(MAX_TABS);
    w.openBeside('/search');
    expect([w.split, w.tab.path]).toEqual([false, '/search']);
  });
  it('a word from the bubble does not replace an exercise', () => {
    const w = fresh('/quiz/meaning');
    w.openOutside('/word/吃');
    expect(paths(w)[0].slice(1)).toEqual(['/quiz/meaning', '/word/%E5%90%83']);
    w.openOutside('/word/喝');
    expect(w.tabs.length).toBe(3);
    w.openOutside('/quiz/meaning');
    expect([w.tabs.length, w.tab.path]).toEqual([3, '/quiz/meaning']);
  });
});

describe('two panes', () => {
  it('split, move tabs across and join again', () => {
    const w = fresh('/topics', '/search');
    const [home, topics, search] = w.tabs;
    w.move(search, 1);
    expect(paths(w)).toEqual([['/', '/topics'], ['/search']]);
    expect(w.tab).toBe(search);
    w.move(topics, 1, 0);
    expect(paths(w)).toEqual([['/'], ['/topics', '/search']]);
    w.move(home, 1);
    expect(paths(w)).toEqual([['/topics', '/search', '/']]);
    expect(w.tab).toBe(home);
  });
  it('dropping to the left puts the tab in the first pane', () => {
    const w = fresh('/topics');
    w.openBeside('/search');
    w.move(w.tab, 0, 0);
    expect(paths(w)).toEqual([['/search', '/', '/topics']]);
  });
  it('closing the only tab of a pane closes the pane', () => {
    const w = fresh();
    w.openBeside('/search');
    w.close(w.tab);
    expect([w.split, w.tab.path]).toEqual([false, '/']);
  });
});

describe('the saved arrangement', () => {
  it('comes back as it was', () => {
    const w = fresh('/topics');
    w.openBeside('/search/an');
    w.ratio = 0.6;
    w.rail = true;
    const back = new Workspace();
    back.restore(JSON.parse(JSON.stringify(w.save())));
    expect(back.save()).toEqual(w.save());
    expect(back.tabs.map((t) => t.mounted)).toEqual([false, true, true]);
  });
  it('is ignored when damaged', () => {
    for (const bad of [null, 1, {}, { panes: 'x' }, { panes: [] }, { panes: [{ tabs: [1, null] }] }, { panes: [null] }]) {
      const w = new Workspace();
      w.restore(bad);
      expect(paths(w)).toEqual([['/']]);
    }
    const w = new Workspace();
    w.restore({ panes: [{ tabs: ['/topics'], active: 9 }], focused: 7, ratio: 40 });
    expect([w.tab.path, w.ratio]).toEqual(['/topics', PHI_RATIO]);
  });
});

describe('the divider', () => {
  const width = 1000;
  it('defaults to the golden ratio', () => {
    expect(PHI_RATIO).toBe(0.618);
    expect(new Workspace().ratio).toBe(PHI_RATIO);
  });
  it('keeps both panes at their smallest or wider', () => {
    for (const w of [740, 950, width]) {
      const usable = w - GUTTER;
      for (const x of [-50, 0, 200, 360, 380, 500, 620, 800, 2000]) {
        const r = dividerRatio(x, w);
        expect(Math.min(r, 1 - r) * usable).toBeGreaterThanOrEqual(MIN_PANE - 0.01);
      }
    }
  });
  it('holds on at the three harmonic stops within 12 px', () => {
    const usable = width - GUTTER;
    for (const stop of [0.382, 0.5, 0.618]) {
      const center = stop * usable;
      expect(dividerRatio(center - 6, width)).toBe(stop);
      expect(dividerRatio(center + 6, width)).toBe(stop);
    }
    expect(dividerRatio(450, width)).toBeCloseTo(450 / usable);
    expect(dividerRatio(550, width)).toBeCloseTo(550 / usable);
  });
  it('does not snap past MIN_PANE on narrower splits', () => {
    // At width 950 (usable 942), 0.382 * 942 = 359.84 < 360, so clamping must win over snapping.
    const w = 950, usable = w - GUTTER;
    expect(dividerRatio(360, w) * usable).toBeGreaterThanOrEqual(MIN_PANE - 0.01);
    expect((1 - dividerRatio(usable - 360, w)) * usable).toBeGreaterThanOrEqual(MIN_PANE - 0.01);
  });
});
