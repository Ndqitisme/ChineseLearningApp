<script lang="ts">
  import { onMount, tick } from 'svelte';
  import { listen } from '@tauri-apps/api/event';
  import { getCurrentWindow } from '@tauri-apps/api/window';
  import { EVENTS } from '../lib/ipc.ts';
  import { initProgress } from '../lib/progress.svelte.ts';
  import { applyTheme } from '../lib/theme/apply.svelte.ts';
  import HoverPinyin from '../lib/ui/HoverPinyin.svelte';
  import Divider from './components/Divider.svelte';
  import Menu, { type MenuItem } from './components/Menu.svelte';
  import PaneHead from './components/PaneHead.svelte';
  import Sidebar from './components/Sidebar.svelte';
  import TabView from './components/TabView.svelte';
  import TitleBar from './components/TitleBar.svelte';
  import { startClock } from './review-queue.svelte.ts';
  import { morph } from './motion.ts';
  import { normalizePath } from './routes.ts';
  import { GUTTER, MIN_PANE, workspace, type Tab } from './workspace.svelte.ts';
  import './app.css';

  let ready = $state(false);
  let stageW = $state(0);
  let windowW = $state(innerWidth);
  let menu = $state<{ x: number; y: number; items: MenuItem[] } | null>(null);
  /** Pane a dragged tab would land in. */
  let dropAt = $state<number | null>(null);

  // With two panes a medium window (< 1168 px) folds the sidebar so both panes keep the full 61.8/38.2 split; below two minimum panes only the focused one shows.
  const rail = $derived(workspace.rail || (workspace.split && windowW < 1168));
  const both = $derived(workspace.split && stageW >= 2 * MIN_PANE + GUTTER);
  const minRatio = $derived(stageW > GUTTER ? Math.min(0.5, MIN_PANE / (stageW - GUTTER)) : 0.5);
  const ratio = $derived(Math.min(1 - minRatio, Math.max(minRatio, workspace.ratio)));
  const shown = (pane: number) => both || workspace.focused === pane;

  // ------------------------------------------------------------------ address
  const KEY = 'workspace';
  const hashPath = () => normalizePath(location.hash);
  function restore() {
    let saved: unknown = null;
    try { saved = JSON.parse(localStorage.getItem(KEY) ?? 'null'); } catch { /* damaged or unavailable: one Home tab */ }
    workspace.restore(saved);
    if (location.hash.length <= 1 || hashPath() === workspace.tab.path) return;
    // The window was opened for a page (a word in the bubble): show it without losing the restored tabs. With none, the
    // first tab starts there, so Back leads to the page above it and not to a Home nobody visited.
    if (saved) workspace.openOutside(hashPath());
    else workspace.tab.rename(hashPath());
  }
  restore();
  $effect(() => {
    const path = workspace.tab.path;
    if (hashPath() !== path || !location.hash) history.replaceState(null, '', `#${path}`);
  });
  $effect(() => {
    const saved = JSON.stringify(workspace.save());
    try { localStorage.setItem(KEY, saved); } catch { /* storage unavailable */ }
  });

  // ------------------------------------------------------------------ links
  const inPane = (el: Element) => {
    const at = el.closest<HTMLElement>('[data-pane]')?.dataset.pane;
    return at === undefined ? undefined : Number(at);
  };
  function linkOf(e: Event) {
    const a = e.target instanceof Element ? e.target.closest<HTMLAnchorElement>('a[href^="#/"]') : null;
    return a && { a, path: normalizePath(a.getAttribute('href')!) };
  }
  /** Plain click: this tab. Ctrl or middle click: a tab behind this one. Shift: the other pane. */
  function onClick(e: MouseEvent) {
    const link = linkOf(e);
    if (!link || e.defaultPrevented || e.button > 1) return;
    e.preventDefault();
    const pane = inPane(link.a);
    if (pane !== undefined) workspace.focusPane(pane);
    if (e.shiftKey) morph(() => workspace.openBeside(link.path));
    else if (e.ctrlKey || e.metaKey || e.button === 1) workspace.open(link.path, { behind: true });
    else workspace.tab.go(link.path);
  }
  function onContext(e: MouseEvent) {
    const link = linkOf(e);
    if (!link) return;
    e.preventDefault();
    const pane = inPane(link.a);
    if (pane !== undefined) workspace.focusPane(pane);
    menu = { x: e.clientX, y: e.clientY, items: [
      { label: 'Mở', icon: 'pet-open', run: () => workspace.tab.go(link.path) },
      { label: 'Mở trong thẻ mới', icon: 'ui-plus', hint: 'Ctrl + bấm', off: workspace.full, run: () => workspace.open(link.path) },
      { label: 'Mở ở khung bên cạnh', icon: 'ui-split', hint: 'Shift + bấm', off: workspace.full, run: () => morph(() => workspace.openBeside(link.path)) },
    ] };
  }
  function tabMenu(tab: Tab, x: number, y: number) {
    const at = workspace.paneOf(tab), alone = workspace.panes[at].tabs.length === 1;
    menu = { x, y, items: [
      { label: 'Mở thêm một thẻ giống thẻ này', icon: 'ui-plus', off: workspace.full, run: () => { workspace.front(tab); workspace.open(tab.path); } },
      { label: workspace.split ? 'Chuyển sang khung bên cạnh' : 'Tách ra khung bên cạnh', icon: 'ui-split', off: !workspace.split && alone, run: () => morph(() => workspace.move(tab, at === 0 ? 1 : 0)) },
      { label: 'Đóng các thẻ khác', icon: 'cross', off: alone, run: () => workspace.closeOthers(tab) },
      { label: 'Đóng thẻ', icon: 'ui-close', hint: 'Ctrl + W', run: () => close(tab) },
    ] };
  }
  const close = (tab: Tab) => (workspace.split && workspace.panes[workspace.paneOf(tab)].tabs.length === 1 ? morph(() => workspace.close(tab)) : workspace.close(tab));

  // ------------------------------------------------------------------ keys
  function onKey(e: KeyboardEvent) {
    const typing = e.target instanceof Element && !!e.target.closest('input:not([type=checkbox], [type=range]), textarea, [contenteditable]');
    const mod = e.ctrlKey || e.metaKey;
    const run = (f: () => void) => { e.preventDefault(); f(); };
    if (mod && e.key === 'Tab') return run(() => workspace.cycle(e.shiftKey ? -1 : 1));
    if (mod && !e.altKey && !e.shiftKey) {
      const k = e.key.toLowerCase();
      if (k === 't') return run(() => workspace.open('/'));
      if (k === 'w') return run(() => close(workspace.tab));
      if (k === 'b') return run(() => morph(() => (workspace.rail = !workspace.rail)));
      if (k === '\\') return run(() => morph(() => workspace.toggleSplit()));
      if (/^[1-9]$/.test(k)) { const t = workspace.pane.tabs[Number(k) - 1]; if (t) run(() => workspace.front(t)); }
      return;
    }
    if (e.key === 'F6' && workspace.split) return run(() => workspace.focusPane(workspace.focused ? 0 : 1));
    if (e.altKey && e.key === 'ArrowLeft') return run(() => workspace.tab.back());
    if (e.altKey && e.key === 'ArrowRight') return run(() => workspace.tab.forward());
    // Esc leaves a page that has one above it; on a sidebar page it does nothing.
    if (e.key === 'Escape' && !typing && !e.defaultPrevented && workspace.tab.place.parent) run(() => workspace.tab.back());
  }
  /** The mouse's side buttons. */
  function onMouseUp(e: MouseEvent) {
    if (e.button === 3) { e.preventDefault(); workspace.tab.back(); }
    if (e.button === 4) { e.preventDefault(); workspace.tab.forward(); }
  }

  onMount(() => {
    const unlisten = listen<string>(EVENTS.navigate, ({ payload }) => workspace.openOutside(payload));
    const stopClock = startClock();
    (async () => {
      await initProgress();
      applyTheme();
      ready = true;
      await tick();
      await getCurrentWindow().show();
    })();
    return () => { unlisten.then((f) => f()); stopClock(); };
  });
</script>

<svelte:window
  bind:innerWidth={windowW}
  onkeydown={onKey}
  onmouseup={onMouseUp}
  onhashchange={() => { if (hashPath() !== workspace.tab.path) workspace.tab.go(hashPath()); }}
/>

<!-- svelte-ignore a11y_click_events_have_key_events, a11y_no_static_element_interactions (links inside handle their own keys; this only routes them) -->
<div class="shell" onclick={onClick} onauxclick={onClick} oncontextmenu={onContext}>
  <TitleBar />
  {#if ready}
    <div class="body">
      <Sidebar {rail} />
      <main class="stage" class:both bind:clientWidth={stageW} style:--ratio={ratio} style:--a="{ratio}fr" style:--b="{1 - ratio}fr">
        {#each workspace.panes as pane, at (pane)}
          {#if shown(at)}
            <section class="pane" class:focused={workspace.split && workspace.focused === at} style:grid-column={both && at ? 3 : 1} data-morph data-pane={at} aria-label={workspace.split ? `Khung ${at + 1}` : undefined}>
              <PaneHead {pane} {at} ontabmenu={tabMenu} onclose={close} ondrop={(p) => (dropAt = p)} />
            </section>
          {/if}
        {/each}
        {#if both}<Divider width={stageW} />{/if}
        <!-- Every tab in one flat list, placed over its pane: moving one between panes keeps its page as it is. -->
        {#each workspace.tabs as tab (tab.id)}
          {@const at = workspace.paneOf(tab)}
          {#if tab.mounted}
            <TabView {tab} {at} column={both && at ? 3 : 1} front={shown(at) && workspace.panes[at].active === tab} />
          {/if}
        {/each}
        {#if dropAt !== null}<div class="drop" class:right={dropAt === 1}><span>Thả để mở ở khung này</span></div>{/if}
      </main>
    </div>
    <HoverPinyin />
    {#if menu}{#key menu}<Menu {...menu} onclose={() => (menu = null)} />{/key}{/if}
  {/if}
</div>

<style>
  .shell { height: 100%; display: flex; flex-direction: column; background: var(--bg-2); }
  .body { flex: 1; display: flex; min-height: 0; }
  /* One 8 px gutter everywhere: between the panes, and from them to the window's edge. */
  .stage { position: relative; flex: 1; min-width: 0; margin: 0 var(--s2) var(--s2) 0; display: grid; grid-template: 48px minmax(0, 1fr) / minmax(0, 1fr); }
  .stage.both { grid-template-columns: minmax(0, var(--a)) var(--s2) minmax(0, var(--b)); }
  .pane { grid-row: 1 / -1; min-width: 0; border-radius: var(--radius); background: var(--bg); box-shadow: inset 0 0 0 1px var(--border); transition: box-shadow var(--quick) var(--ease-out, var(--ease-in)); }
  .pane.focused { box-shadow: inset 0 0 0 1.5px color-mix(in srgb, var(--primary-fill, var(--primary)) 65%, var(--border)), 0 0 0 1px color-mix(in srgb, var(--primary) 14%, transparent); }
  .drop { position: absolute; inset: 0 calc((1 - var(--ratio)) * (100% - var(--s2)) + var(--s2)) 0 0; z-index: 5; display: grid; place-items: center; border-radius: var(--radius); pointer-events: none;
    background: color-mix(in srgb, var(--primary-soft) 88%, transparent); box-shadow: inset 0 0 0 2px var(--primary); color: var(--primary-ink); font-size: 14px; font-weight: 700; animation: fade var(--fade) var(--ease-out, var(--ease-in)); }
  .drop.right { inset: 0 0 0 calc(var(--ratio) * (100% - var(--s2)) + var(--s2)); }
  @keyframes fade { from { opacity: 0; transform: scale(.985); } }
</style>
