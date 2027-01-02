<script lang="ts" generics="V extends string | number">
  /** A listbox in the app's own look, in place of the browser's native select list.
   *  Keyboard: arrows, Home/End, Enter or Space to pick, Esc to close, letters jump to the first matching option. */
  let { value, options, onchange, label, disabled = false }: {
    value: V;
    options: { value: V; label: string }[];
    onchange: (value: V) => void;
    label?: string;
    disabled?: boolean;
  } = $props();

  const id = `select-${Math.random().toString(36).slice(2, 9)}`;
  let open = $state(false);
  let up = $state(false);
  let active = $state(0);
  let root: HTMLDivElement;
  let trigger: HTMLButtonElement;
  let panel = $state<HTMLDivElement>();
  let typed = '';
  let typedAt = 0;

  const selectedIndex = $derived(Math.max(0, options.findIndex((o) => o.value === value)));
  const current = $derived(options[selectedIndex]?.label ?? '');

  function show() {
    const r = trigger.getBoundingClientRect();
    const below = innerHeight - r.bottom;
    const above = r.top;
    up = below < 240 && above > below;
    active = selectedIndex;
    open = true;
    queueMicrotask(() => { panel?.focus(); scrollActive(); });
  }
  function close(refocus = true) {
    open = false;
    if (refocus) trigger?.focus();
  }
  function pick(i: number) {
    const o = options[i];
    close();
    if (o && o.value !== value) onchange(o.value);
  }
  function scrollActive() {
    panel?.querySelector(`#${id}-${active}`)?.scrollIntoView({ block: 'nearest' });
  }
  function move(to: number) {
    active = Math.min(options.length - 1, Math.max(0, to));
    queueMicrotask(scrollActive);
  }

  function onTriggerKey(e: KeyboardEvent) {
    if (['ArrowDown', 'ArrowUp', 'Enter', ' '].includes(e.key)) { e.preventDefault(); show(); }
  }
  function onPanelKey(e: KeyboardEvent) {
    const keys: Record<string, () => void> = {
      ArrowDown: () => move(active + 1),
      ArrowUp: () => move(active - 1),
      Home: () => move(0),
      End: () => move(options.length - 1),
      Enter: () => pick(active),
      ' ': () => pick(active),
      Escape: () => close(),
      Tab: () => close(false),
    };
    const k = keys[e.key];
    if (k) { if (e.key !== 'Tab') e.preventDefault(); k(); return; }
    // Type-ahead: letters typed within half a second build one prefix.
    if (e.key.length === 1 && !e.ctrlKey && !e.metaKey && !e.altKey) {
      const now = performance.now();
      typed = (now - typedAt < 500 ? typed : '') + e.key.toLowerCase();
      typedAt = now;
      const i = options.findIndex((o) => o.label.toLowerCase().startsWith(typed));
      if (i >= 0) move(i);
    }
  }
  // Closes when focus leaves the whole control (Tab away, click elsewhere).
  function onFocusOut(e: FocusEvent) {
    if (open && !root.contains(e.relatedTarget as Node | null)) close(false);
  }
  function onWindowPointer(e: PointerEvent) {
    if (open && !root.contains(e.target as Node)) close(false);
  }
</script>

<svelte:window onpointerdown={onWindowPointer} />

<div class="select" class:open bind:this={root} onfocusout={onFocusOut}>
  <button
    type="button"
    class="select-trigger"
    bind:this={trigger}
    aria-haspopup="listbox"
    aria-expanded={open}
    aria-controls={id}
    aria-label={label}
    {disabled}
    onclick={() => (open ? close() : show())}
    onkeydown={onTriggerKey}
  ><span class="sizer" aria-hidden="true">{#each options as o (o.value)}<span>{o.label}</span>{/each}</span><span class="current">{current}</span></button>
  {#if open}
    <div
      class="panel"
      class:up
      role="listbox"
      {id}
      tabindex="-1"
      aria-label={label}
      aria-activedescendant="{id}-{active}"
      bind:this={panel}
      onkeydown={onPanelKey}
    >
      {#each options as o, i (o.value)}
        <!-- svelte-ignore a11y_click_events_have_key_events (the listbox handles the keys for its options) -->
        <div
          role="option"
          id="{id}-{i}"
          class="option"
          class:active={i === active}
          class:selected={i === selectedIndex}
          aria-selected={i === selectedIndex}
          tabindex="-1"
          onclick={() => pick(i)}
          onpointermove={() => (active = i)}
        >{o.label}</div>
      {/each}
    </div>
  {/if}
</div>

<style>
  .select { position: relative; display: inline-flex; }
  /* Every label is stacked in one grid cell: the trigger takes the longest one's width, and the list fits it exactly. */
  .select-trigger { display: inline-grid; align-items: center; padding-right: 36px; text-align: left; white-space: nowrap; cursor: pointer; }
  .select-trigger::after { content: ''; position: absolute; right: 8px; top: calc(50% - 10px); width: 20px; height: 20px; background: var(--text-2); pointer-events: none; -webkit-mask: url(/icons/ui-down.png) center / contain no-repeat; mask: url(/icons/ui-down.png) center / contain no-repeat; transition: transform var(--move) var(--ease-move); }
  .open .select-trigger::after { transform: scaleY(-1); }
  .sizer, .current { grid-area: 1 / 1; }
  .sizer { display: grid; visibility: hidden; height: 0; overflow: hidden; }
  .sizer > span { grid-area: 1 / 1; }
  .select-trigger:disabled { color: var(--text-2); cursor: default; box-shadow: inset 0 0 0 1px var(--border); }
  .panel { position: absolute; z-index: 30; top: calc(100% + 4px); left: 0; width: 100%; max-height: 228px; overflow-y: auto; padding: var(--s1); border-radius: var(--r-control); background: var(--surface); box-shadow: inset 0 1px 0 rgb(255 255 255 / .09), inset 0 0 0 1px var(--border), var(--lift); outline: none; transform-origin: top center; --slide: -4px; animation: open var(--quick) var(--ease-out); }
  .panel.up { top: auto; bottom: calc(100% + 4px); transform-origin: bottom center; --slide: 4px; }
  @keyframes open { from { opacity: 0; transform: translateY(var(--slide)) scale(.97); } }
  /* 4 + 8 = the trigger's 12: a label in the list stands right under the chosen one. */
  .option { padding: 6px var(--s2); border-radius: var(--r-part); font-size: var(--fs-sm); line-height: var(--lh-sm); white-space: nowrap; cursor: pointer; transition: background var(--fade) var(--ease-out); }
  .option.active { background: color-mix(in srgb, var(--primary) 12%, transparent); }
  .option.selected { background: var(--primary); color: var(--on-primary); font-weight: var(--fw-strong); }
  .panel:focus-visible .option.active { outline: 2px solid var(--primary-ink); outline-offset: -2px; }
</style>
