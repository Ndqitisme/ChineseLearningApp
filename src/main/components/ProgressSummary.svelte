<script lang="ts">
  import type { DayActivity, MasteryStats } from '../../lib/recommend.ts';

  let { days, mastery }: { days: DayActivity[]; mastery: MasteryStats } = $props();

  const CHART_H = 100;
  const PLOT_TOP = 12;
  const PLOT_H = CHART_H - PLOT_TOP;

  const totalSeen = $derived(days.reduce((sum, d) => sum + d.seen, 0));
  const totalReviewed = $derived(days.reduce((sum, d) => sum + d.reviewed, 0));
  const totalActivity = $derived(totalSeen + totalReviewed);

  /** Ceiling rounded to a multiple of 4 so the mid gridline is always a clean integer. */
  const scaleMax = $derived.by(() => {
    const peak = Math.max(0, ...days.map((d) => d.total));
    if (peak <= 4) return 4;
    return Math.ceil(peak / 4) * 4;
  });

  const bars = $derived(
    days.map((d, index) => {
      const isToday = index === days.length - 1;
      if (d.total === 0) {
        return { day: d, isToday, revH: 0, revY: CHART_H, seenH: 0, seenY: CHART_H };
      }
      const totalH = Math.max(6, Math.round((d.total / scaleMax) * PLOT_H));
      if (d.reviewed > 0 && d.seen > 0) {
        const gap = 2;
        const avail = Math.max(8, totalH - gap);
        const revH = Math.max(4, Math.min(avail - 4, Math.round((d.reviewed / d.total) * avail)));
        const seenH = Math.max(4, avail - revH);
        const revY = CHART_H - revH;
        const seenY = Math.max(PLOT_TOP, revY - gap - seenH);
        return { day: d, isToday, revH, revY, seenH, seenY };
      }
      if (d.reviewed > 0) {
        return { day: d, isToday, revH: totalH, revY: CHART_H - totalH, seenH: 0, seenY: CHART_H };
      }
      return { day: d, isToday, revH: 0, revY: CHART_H, seenH: totalH, seenY: CHART_H - totalH };
    }),
  );

  const chartAria = $derived(
    totalActivity > 0
      ? `Biểu đồ hoạt động 7 ngày: ${totalReviewed} lượt luyện tập và ${totalSeen} lượt gặp từ bảng gợi ý`
      : 'Biểu đồ hoạt động 7 ngày: chưa có hoạt động nào',
  );

  const knownCount = $derived(mastery.mastered + mastery.familiar);
  const knownPct = $derived(mastery.total > 0 ? Math.round((knownCount / mastery.total) * 100) : 0);

  const tiers = $derived([
    { id: 'mastered', label: 'Vững', count: mastery.mastered, color: 'var(--good)' },
    { id: 'familiar', label: 'Đã quen', count: mastery.familiar, color: 'var(--hue-blue)' },
    { id: 'learning', label: 'Đang học', count: mastery.learning, color: 'var(--tone2)' },
    { id: 'unseen', label: 'Chưa gặp', count: mastery.unseen, color: 'color-mix(in srgb, var(--text) 16%, var(--surface-2))' },
  ] as const);

  const masteryAria = $derived(
    `Phân tầng kho từ đang học gồm ${mastery.total} từ: ${mastery.mastered} từ vững, ${mastery.familiar} từ đã quen, ${mastery.learning} từ đang học, ${mastery.unseen} từ chưa gặp`,
  );
</script>

<section class="phi-split stretch" aria-label="Tiến độ học tập">
  <div class="card panel activity">
    <div class="panel-head">
      <h3 class="panel-title">Hoạt động 7 ngày</h3>
      <span class="panel-meta num">{totalActivity} lượt</span>
    </div>

    <div class="chart-wrap">
      <svg class="chart-svg" width="100%" height={CHART_H} role="img" aria-label={chartAria}>
        <line class="grid-line" x1="0" y1={PLOT_TOP} x2="100%" y2={PLOT_TOP} />
        <line class="grid-line" x1="0" y1={PLOT_TOP + PLOT_H / 2} x2="100%" y2={PLOT_TOP + PLOT_H / 2} />
        <line class="grid-line base" x1="0" y1={CHART_H - 1} x2="100%" y2={CHART_H - 1} />

        {#each bars as b, i (b.day.day)}
          <svg
            x="{(i * 100) / Math.max(1, bars.length)}%"
            y="0"
            width="{100 / Math.max(1, bars.length)}%"
            height={CHART_H}
            viewBox="0 0 36 {CHART_H}"
            preserveAspectRatio="xMidYMax meet"
          >
            <title>{b.day.label}: {b.day.reviewed} lượt luyện, {b.day.seen} lượt gặp</title>
            {#if b.day.total === 0}
              <rect class="bar-empty" x="9" y={CHART_H - 4} width="18" height="4" rx="2" />
            {:else}
              {#if b.seenH > 0}
                <rect class="bar-seen" x="9" y={b.seenY} width="18" height={b.seenH} rx="3" />
              {/if}
              {#if b.revH > 0}
                <rect class="bar-review" x="9" y={b.revY} width="18" height={b.revH} rx="3" />
              {/if}
            {/if}
          </svg>
        {/each}
      </svg>

      <div class="axis" style:--cols={Math.max(1, bars.length)} aria-hidden="true">
        {#each bars as b (b.day.day)}
          <div class="tick" class:today={b.isToday}>
            <span class="tick-day">{b.day.label}</span>
            <span class="tick-val num">{b.day.total}</span>
          </div>
        {/each}
      </div>
    </div>

    <div class="legend">
      <span class="legend-item">
        <i class="swatch review" aria-hidden="true"></i>
        <span>Luyện chủ động</span>
        <b class="num">{totalReviewed}</b>
      </span>
      <span class="legend-item">
        <i class="swatch seen" aria-hidden="true"></i>
        <span>Gặp thụ động</span>
        <b class="num">{totalSeen}</b>
      </span>
    </div>
  </div>

  <div class="card panel mastery">
    <div class="panel-head">
      <h3 class="panel-title">Kho từ đang học</h3>
      <span class="panel-meta num">{knownPct}%</span>
    </div>

    <p class="small muted mastery-sub">
      <b class="num mastery-known">{knownCount}</b> / <span class="num">{mastery.total}</span> từ đã quen hoặc vững
    </p>

    <div class="mastery-bar" role="img" aria-label={masteryAria}>
      {#each tiers as t (t.id)}
        {#if t.count > 0}
          <span class="segment" style:flex-grow={t.count} style:background={t.color}></span>
        {/if}
      {/each}
    </div>

    <dl class="tier-grid">
      {#each tiers as t (t.id)}
        <div class="tier">
          <dt>
            <i class="swatch" style:background={t.color} aria-hidden="true"></i>
            <span>{t.label}</span>
          </dt>
          <dd class="num">{t.count}</dd>
        </div>
      {/each}
    </dl>
  </div>
</section>

<style>
  .panel { display: flex; flex-direction: column; gap: var(--s3); }
  .panel-head { display: flex; align-items: baseline; justify-content: space-between; gap: var(--s2); }
  .panel-title { margin: 0; font-size: var(--fs-md); line-height: var(--lh-md); font-weight: var(--fw-strong); color: var(--text); }
  .panel-meta { font-size: var(--fs-sm); line-height: var(--lh-sm); font-weight: var(--fw-strong); color: var(--text-2); white-space: nowrap; }

  .chart-wrap { display: flex; flex-direction: column; gap: var(--s2); }
  .chart-svg { display: block; width: 100%; height: 100px; overflow: visible; }
  .grid-line { stroke: color-mix(in srgb, var(--border) 75%, transparent); stroke-width: 1; }
  .grid-line.base { stroke: var(--border); }
  .bar-empty { fill: color-mix(in srgb, var(--text) 12%, var(--surface)); }
  .bar-seen { fill: color-mix(in srgb, var(--hue-blue) 48%, var(--surface)); }
  .bar-review { fill: var(--primary-fill); }

  .axis { display: grid; grid-template-columns: repeat(var(--cols), minmax(0, 1fr)); align-items: start; }
  .tick { display: flex; flex-direction: column; align-items: center; text-align: center; }
  .tick-day { font-size: var(--fs-xs); line-height: var(--lh-xs); color: var(--text-2); font-weight: var(--fw-body); }
  .tick.today .tick-day { color: var(--text); font-weight: var(--fw-strong); }
  .tick-val { font-size: var(--fs-xs); line-height: var(--lh-xs); color: var(--text-2); }
  .tick.today .tick-val { color: var(--primary-ink); font-weight: var(--fw-strong); }

  .legend { display: flex; flex-wrap: wrap; align-items: center; gap: var(--s2) var(--s4); margin-top: auto; padding-top: var(--s2); box-shadow: inset 0 1px 0 color-mix(in srgb, var(--border) 70%, transparent); }
  .legend-item { display: inline-flex; align-items: center; gap: var(--s2); font-size: var(--fs-xs); line-height: var(--lh-xs); color: var(--text-2); }
  .legend-item b { color: var(--text); font-weight: var(--fw-strong); }

  .swatch { display: inline-block; flex: none; width: 8px; height: 8px; border-radius: 2px; }
  .swatch.review { background: var(--primary-fill); }
  .swatch.seen { background: color-mix(in srgb, var(--hue-blue) 48%, var(--surface)); }

  .mastery-sub { margin: 0; }
  .mastery-known { color: var(--text); font-weight: var(--fw-strong); }
  .mastery-bar { display: flex; gap: 2px; height: 12px; border-radius: 6px; overflow: hidden; background: var(--surface-2); }
  .segment { min-width: 4px; height: 100%; border-radius: 2px; transition: flex-grow var(--move) var(--ease-move); }

  .tier-grid { display: grid; grid-template-columns: repeat(2, minmax(0, 1fr)); gap: var(--s2) var(--s3); margin: auto 0 0; padding-top: var(--s2); box-shadow: inset 0 1px 0 color-mix(in srgb, var(--border) 70%, transparent); }
  .tier { display: flex; align-items: center; justify-content: space-between; gap: var(--s1); min-width: 0; }
  .tier dt { display: inline-flex; align-items: center; gap: var(--s1); min-width: 0; font-size: var(--fs-xs); line-height: var(--lh-xs); color: var(--text-2); font-weight: var(--fw-body); }
  .tier dd { margin: 0; font-size: var(--fs-sm); line-height: var(--lh-sm); font-weight: var(--fw-strong); color: var(--text); }
</style>
