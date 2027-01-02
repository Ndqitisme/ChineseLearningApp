// Measures the page on screen against the layout rules of docs/UI.md and returns one line per break.
// Runs inside the page (page.evaluate), so it uses nothing from outside the function.
export default function audit() {
  const found = [];
  const say = (el, what) => {
    const name = `${el.tagName.toLowerCase()}${[...el.classList].filter((c) => !c.startsWith('svelte-')).map((c) => `.${c}`).join('')}`;
    const text = (el.innerText ?? '').trim().replace(/\s+/g, ' ').slice(0, 24);
    found.push(`${what}: ${name}${text ? ` “${text}”` : ''}`);
  };
  const box = (el) => el.getBoundingClientRect();
  const css = (el) => getComputedStyle(el);
  const seen = (el) => el.checkVisibility({ checkOpacity: true, checkVisibilityCSS: true }) && box(el).width > 0 && box(el).height > 0 && !el.closest('[hidden], [inert]');
  const all = (selector, root = document) => [...root.querySelectorAll(selector)].filter(seen);
  const same = (values, slack = 0.5) => Math.max(...values) - Math.min(...values) <= slack;
  const whole = (v) => Math.abs(v - Math.round(v)) < 0.02;

  // 1. One left edge and one right edge for everything that spans the page.
  for (const page of all('.page')) {
    const blocks = [...page.children].filter((el) => seen(el) && css(el).position === 'static' && !el.matches('figure, .seg'));
    if (!same(blocks.map((el) => box(el).left))) blocks.filter((el) => box(el).left - box(blocks[0]).left > 0.5).forEach((el) => say(el, 'left edge off'));
    const right = box(page).right - parseFloat(css(page).paddingRight);
    for (const el of blocks) if (Math.abs(box(el).right - right) > 0.5) say(el, `right edge off by ${(box(el).right - right).toFixed(1)}`);
  }

  // 2. Whole pixels down the page, and one height for every control.
  for (const el of all('.card, .btn, .seg, .select-trigger, .page h1, .page h2, .page input')) {
    const r = box(el), top = el.closest('.content') ? r.top + el.closest('.content').scrollTop : r.top;
    if (!whole(top) || !whole(r.height)) say(el, `off the pixel grid (${top.toFixed(2)}, ${r.height.toFixed(2)})`);
  }
  const rootCss = css(document.documentElement);
  const ctrlH = parseFloat(rootCss.getPropertyValue('--control')) || 36;
  const ctrlLgH = parseFloat(rootCss.getPropertyValue('--control-lg')) || 44;
  for (const el of all('.btn:not(.card, .say, .lg), .seg, .select-trigger, .page input:is([type=text], [type=url], [type=password], [type=time], [type=search]:not(.search))')) {
    if (box(el).height !== ctrlH) say(el, `height ${box(el).height} is not ${ctrlH}`);
  }
  for (const el of all('.btn.lg:not(.card, .say)')) {
    if (box(el).height !== ctrlLgH) say(el, `height ${box(el).height} is not ${ctrlLgH}`);
  }

  // 3. What stands side by side shares its middle line.
  for (const row of all('.row, .control, .round, .head, .tabs, .status, .meta, .actions, .marks')) {
    const kids = [...row.children].filter((el) => seen(el) && css(el).position !== 'absolute');
    const lines = new Map();
    for (const el of kids) {
      const r = box(el), key = [...lines.keys()].find((k) => r.top < k.bottom && r.bottom > k.top);
      if (key) lines.get(key).push(el); else lines.set(r, [el]);
    }
    for (const line of lines.values()) {
      const middles = line.map((el) => (box(el).top + box(el).bottom) / 2);
      if (css(row).alignItems === 'center' && !same(middles, 1)) say(row, `middles ${middles.map((m) => m.toFixed(1)).join(' / ')}`);
    }
  }

  // 4. Grids: even gaps, equal heights in a row, and a full last row.
  for (const grid of all('.grid, .modes, .recent, .options, .themes, .colors')) {
    const cells = [...grid.children].filter(seen);
    if (css(grid).display !== 'grid' || cells.length < 2) continue;
    const rows = new Map();
    for (const el of cells) { const t = Math.round(box(el).top); rows.set(t, [...(rows.get(t) ?? []), el]); }
    const list = [...rows.values()], widest = Math.max(...list.map((r) => r.length));
    for (const r of list) {
      if (!same(r.map((el) => box(el).height))) say(grid, 'heights differ in a row');
      const gaps = r.slice(1).map((el, i) => box(el).left - box(r[i]).right);
      if (gaps.length && !same(gaps)) say(grid, `gaps ${gaps.map((g) => g.toFixed(1)).join(' / ')}`);
    }
    const last = list.at(-1);
    if (last.length < widest && !(last.length === 1 && Math.abs(box(last[0]).width - box(grid).width) < 1)) say(grid, `last row holds ${last.length} of ${widest}`);
  }
  for (const split of all('.phi-split')) {
    const cells = [...split.children].filter(seen);
    if (css(split).display !== 'grid' || cells.length < 2) continue;
    const rows = [];
    for (const el of cells) {
      const r = box(el), row = rows.find((g) => r.top < g.bottom - 1 && r.bottom > g.top + 1);
      if (row) { row.top = Math.min(row.top, r.top); row.bottom = Math.max(row.bottom, r.bottom); row.els.push(el); }
      else rows.push({ top: r.top, bottom: r.bottom, els: [el] });
    }
    for (const { els } of rows) {
      if (els.length !== 2) continue;
      const [a, b] = els.map(box).sort((x, y) => x.left - y.left);
      const gap = b.left - a.right;
      if (gap < 4 || Math.abs(gap - Math.round(gap / 4) * 4) > 0.5) say(split, `phi-split gap ${gap.toFixed(1)} is not a multiple of 4`);
      const ratio = Math.max(a.width, b.width) / Math.min(a.width, b.width);
      if (ratio < 1.45 || ratio > 1.78) say(split, `phi-split ratio ${ratio.toFixed(2)} outside 1.45-1.78`);
    }
  }

  // 5. Nested corners share a centre: inner radius = outer radius - the gap between them. Where that leaves less than
  //    8 px, the gap is wide enough that the two corners no longer read as a pair, and the inner one keeps its own.
  const radius = (el) => parseFloat(css(el).borderTopLeftRadius) || 0;
  const drawn = (el) => css(el).boxShadow !== 'none' || css(el).backgroundColor !== 'rgba(0, 0, 0, 0)';
  for (const el of all('.shell *, .bubble *, .menu *')) {
    const r = radius(el), b = box(el);
    if (!r || css(el).borderTopLeftRadius.includes('%') || b.width < 24 || b.height < 20 || !drawn(el)) continue;
    let up = el.parentElement;
    while (up && !(radius(up) && drawn(up))) up = up.parentElement;
    if (!up) continue;
    const a = box(up), gx = b.left - a.left, gy = b.top - a.top, outer = Math.min(radius(up), a.height / 2);
    if (Math.abs(gx - gy) > 1 || gx <= 0 || outer - gx < 8) continue;
    const want = outer - gx, got = Math.min(r, b.height / 2);
    if (Math.abs(got - want) > 1.5) say(el, `corner ${got} inside ${outer} at ${gx.toFixed(0)}, want ${want}`);
  }

  // 6. Text at 4.5:1 (3:1 when large), measured against what lies behind it; WCAG 1.4.3. Disabled controls are exempt.
  const rgba = (c) => {
    const n = c.match(/-?[\d.]+(e-?\d+)?/g)?.map(Number) ?? [0, 0, 0, 0];
    return c.startsWith('color(') ? [n[0] * 255, n[1] * 255, n[2] * 255, n[3] ?? 1] : [n[0], n[1], n[2], n[3] ?? 1];
  };
  const over = (top, under) => [0, 1, 2].map((i) => top[i] * top[3] + under[i] * (1 - top[3])).concat(1);
  const behind = (el) => {
    const layers = [];
    for (let n = el; n; n = n.parentElement) {
      const c = rgba(css(n).backgroundColor);
      if (c[3]) layers.push(c);
      // The chosen part of a segmented control, the tab in front and the active sidebar link lie on a sliding sibling.
      const thumb = n.matches('.seg > .on') ? n.parentElement?.querySelector('.thumb')
        : n.matches('.tab.on') ? n.parentElement?.querySelector('.pill')
        : n.matches('.line.on') ? n.parentElement?.querySelector('.nav-pill')
        : null;
      if (thumb) layers.push(rgba(css(thumb).backgroundColor));
      if (layers.at(-1)?.[3] === 1) break;
    }
    return layers.reduceRight((under, top) => over(top, under), [255, 255, 255, 1]);
  };
  const light = (c) => { const [r, g, b] = c.map((v) => ((v /= 255) <= 0.04045 ? v / 12.92 : ((v + 0.055) / 1.055) ** 2.4)); return 0.2126 * r + 0.7152 * g + 0.0722 * b; };
  const texts = document.createTreeWalker(document.body, NodeFilter.SHOW_TEXT);
  const done = new Set();
  while (texts.nextNode()) {
    const el = texts.currentNode.parentElement;
    if (!texts.currentNode.data.trim() || done.has(el) || !seen(el) || el.closest(':disabled, svg, style, .off, .icon, option, .used')) continue;
    done.add(el);
    const s = css(el), size = parseFloat(s.fontSize), bg = behind(el), fg = over(rgba(s.color), bg);
    const [a, b] = [light(fg), light(bg)].sort((x, y) => y - x), ratio = (a + 0.05) / (b + 0.05);
    const need = size >= 24 || (size >= 18.66 && Number(s.fontWeight) >= 700) ? 3 : 4.5;
    if (ratio < need) say(el, `contrast ${ratio.toFixed(2)} under ${need}`);
  }

  // 7. Every control is at least 24 × 24 (WCAG 2.5.8) unless it is a link inside a line of text.
  for (const el of all('a[href], button, input, summary, [role=button]')) {
    const r = el.closest('.switch') ? box(el.closest('.switch')) : box(el);
    if ((r.width < 24 || r.height < 24) && css(el).display !== 'inline' && !el.matches('.grip, .avatar *')) say(el, `target ${r.width.toFixed(0)} × ${r.height.toFixed(0)}`);
  }

  // 8. No text cut off without an ellipsis, and nothing wider than its page.
  for (const el of all('.page *, .side *, .bubble *')) {
    if (el.scrollWidth > el.clientWidth + 1 && css(el).overflowX !== 'visible' && css(el).textOverflow !== 'ellipsis' && !el.matches('input, textarea, .progress, .avatar, .plot, .qr') && !el.closest('svg, .avatar')) say(el, `cut off by ${el.scrollWidth - el.clientWidth}`);
  }
  for (const page of all('.content')) if (page.scrollWidth > page.clientWidth) say(page, `scrolls sideways by ${page.scrollWidth - page.clientWidth}`);

  // 9. No emoji or pictographic icon-substitute symbols in visible UI text: icons come from <Icon>.
  const forbidden = /\p{Extended_Pictographic}|[\u2605\u2606\u2713\u2717\u2715]/u;
  const flagged = new Set();
  const uiTexts = document.createTreeWalker(document.body, NodeFilter.SHOW_TEXT);
  while (uiTexts.nextNode()) {
    const el = uiTexts.currentNode.parentElement;
    if (!el || flagged.has(el) || !seen(el) || el.closest('svg, style, script, option')) continue;
    const m = uiTexts.currentNode.data.match(forbidden);
    if (m) { flagged.add(el); say(el, `emoji or symbol “${m[0]}”`); }
  }
  return found;
}
