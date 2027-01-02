<script lang="ts">
  import { studyPool, words } from '../../lib/data.ts';
  import { progress, streak, today } from '../../lib/progress.svelte.ts';
  import { masteryBreakdown, nextSuggestion, recentActivityDays } from '../../lib/recommend.ts';
  import { TARGET_EXPOSURES } from '../../lib/scheduler.ts';
  import { isOpen, openWord, openWordAnyEdition, settings, updateSettings } from '../../lib/settings.svelte.ts';
  import { speechAvailable } from '../../lib/speech/index.ts';
  import { HUE_OF, hueVar, type Hue } from '../../lib/theme/themes.ts';
  import Icon from '../../lib/ui/Icon.svelte';
  import type { IconName } from '../../lib/ui/icon-names.ts';
  import Pinyin from '../../lib/ui/Pinyin.svelte';
  import ProgressSummary from '../components/ProgressSummary.svelte';
  import { clock, reviewQueueIds } from '../review-queue.svelte.ts';

  const hour = new Date().getHours();
  const greet = hour < 11 ? { vi: 'Chào buổi sáng', zh: '早上好' } : hour < 18 ? { vi: 'Chào buổi chiều', zh: '下午好' } : { vi: 'Chào buổi tối', zh: '晚上好' };

  const nowDate = $derived(new Date(clock.now));
  const todayKey = $derived(today(nowDate));
  const seenToday = $derived(progress.seenDays[todayKey] ?? 0);
  const reviewToday = $derived(progress.reviewDays[todayKey] ?? 0);
  const due = $derived(reviewQueueIds().length);
  const familiar = $derived(Object.entries(progress.exposure).filter(([id, e]) => (e.k || e.n >= TARGET_EXPOSURES) && openWord(id)).length);
  const seenTotal = $derived(Object.entries(progress.exposure).filter(([id, e]) => e.n > 0 && openWord(id)).length);
  const starredCount = $derived(Object.entries(progress.exposure).filter(([id, e]) => e.s === 1 && openWordAnyEdition(id)).length);
  const srsCount = $derived(Object.entries(progress.srs).filter(([id]) => !!openWordAnyEdition(id)).length);
  const days = $derived(streak());
  const canSpeak = $derived(speechAvailable());
  const clozeReadyCount = $derived.by(() => {
    void settings.hskOpen;
    void settings.hskEdition;
    return words.filter((w) => isOpen(w) && !!w.ex).length;
  });

  const suggestion = $derived(
    nextSuggestion({
      dueCount: due,
      starredCount,
      seenToday,
      reviewToday,
      seenTotal,
      familiarCount: familiar,
      srsCount,
      canSpeak,
      clozeReadyCount,
    }),
  );

  // Preserve the exact 4-stat order [seenToday, days, familiar, due] for e2e tests.
  const stats = $derived<{ n: number; label: string; icon: IconName; hue: Hue; href?: string }[]>([
    { n: seenToday, label: 'lượt gặp hôm nay', icon: 'pet-open', hue: 'blue' },
    { n: days, label: 'ngày liên tiếp', icon: 'streak', hue: 'orange' },
    { n: familiar, label: 'từ đã quen', icon: 'done', hue: 'teal' },
    { n: due, label: 'thẻ cần ôn', icon: 'nav-review', hue: HUE_OF.review, href: '#/review' },
  ]);

  const activityDays = $derived(recentActivityDays(progress.seenDays, progress.reviewDays, 7, nowDate));
  const poolIds = $derived.by(() => {
    void settings.hskOpen;
    const active = studyPool(settings.topics, settings.hsk, settings.hskEdition);
    return active.length ? active : words.filter(isOpen).map((w) => w.id);
  });
  const mastery = $derived(masteryBreakdown(poolIds, progress.exposure, progress.srs));

  const QUICK: { href: string; title: string; desc: string; icon: IconName; hue: Hue }[] = [
    { href: '#/quiz/meaning', title: 'Đoán nghĩa', desc: 'Nhìn chữ\u00A0Hán, chọn nghĩa đúng', icon: 'quiz-meaning', hue: HUE_OF.meaning },
    { href: '#/quiz/type', title: 'Gõ Pinyin', desc: 'Tự gõ âm và thanh điệu cho từng từ', icon: 'quiz-type', hue: HUE_OF.type },
    { href: '#/sprint', title: 'Ghép nhanh', desc: 'Nối nhanh chữ\u00A0Hán với nghĩa tiếng\u00A0Việt', icon: 'sprint', hue: HUE_OF.sprint },
    { href: '#/review', title: 'Ôn tập', desc: 'Lật thẻ ôn hai chiều theo lịch FSRS', icon: 'nav-review', hue: HUE_OF.review },
  ];

  const recent = $derived(
    Object.entries(progress.exposure)
      .filter(([, e]) => e.n > 0)
      .sort((a, b) => b[1].t - a[1].t)
      .slice(0, 12)
      .map(([id]) => openWord(id))
      .filter((w) => !!w),
  );
</script>

<div class="page">
  <h1 class="hero-title">{greet.vi} <span class="han zh">{greet.zh}</span></h1>
  <p class="lead">Gợi ý bài học tiếp theo, tiến độ học và lối vào nhanh các bài luyện.</p>

  {#if !settings.petEnabled}
    <div class="card notice" role="status">
      <span class="notice-icon"><Icon name="pet-sleep" hue="amber" /></span>
      <span class="notice-text">Bảng gợi ý trên màn hình đang tắt</span>
      <button class="btn" type="button" onclick={() => updateSettings({ petEnabled: true })}>Bật bảng gợi ý</button>
    </div>
  {/if}

  <div class="phi-split stretch hero-band">
    <section class="card hero-surface focus-card" style:--h={hueVar(suggestion.primary.hue)} aria-label="Học gì tiếp theo">
      <div class="focus-head">
        <span class="eyebrow">Học gì tiếp theo</span>
        <span class="chip hued">{suggestion.primary.duration}</span>
      </div>

      <div class="focus-body">
        <span class="disc focus-disc"><Icon name={suggestion.primary.icon} /></span>
        <div class="focus-copy">
          <h2 class="focus-title">{suggestion.primary.title}</h2>
          <p class="muted focus-reason">{suggestion.primary.reason}</p>
        </div>
      </div>

      <div class="focus-cta">
        <a class="btn primary lg" href={suggestion.primary.href}>
          <span>{suggestion.primary.cta}</span>
          <Icon name="ui-next" />
        </a>
      </div>

      <div class="alts" aria-label="Gợi ý thay thế nhanh">
        {#each suggestion.alts as alt (alt.id)}
          <a class="btn alt-btn" href={alt.href}>
            <Icon name={alt.icon} hue={alt.hue} />
            <span class="alt-label">{alt.title}</span>
          </a>
        {/each}
      </div>
    </section>

    <div class="stats">
      {#each stats as s (s.label)}
        <svelte:element this={s.href ? 'a' : 'div'} class={['card stat', s.href && 'tap link']} href={s.href} style:--h={hueVar(s.hue)}>
          <b class="num">{s.n}</b><span class="mark"><Icon name={s.icon} /></span><span class="label">{s.label}</span>
        </svelte:element>
      {/each}
    </div>
  </div>

  <h2 class="section-title"><Icon name="done" hue="teal" /> Tiến độ học tập</h2>
  <ProgressSummary days={activityDays} {mastery} />

  <h2 class="section-title"><Icon name="nav-practice" hue={HUE_OF.practice} /> Bắt đầu nhanh</h2>
  <div class="grid four stagger">
    {#each QUICK as q, i (q.href)}
      <a class="card tap action" href={q.href} style:--h={hueVar(q.hue)} style:--i={i}>
        <span class="disc"><Icon name={q.icon} /></span>
        <b class="title">{q.title}</b>
        <span class="muted">{q.desc}</span>
      </a>
    {/each}
  </div>

  <h2 class="section-title"><Icon name="pet-open" hue={HUE_OF.home} /> Từ vừa gặp</h2>
  {#if recent.length}
    <div class="recent stagger" data-has-pinyin>
      {#each recent as w, i (w.id)}
        <a class="card tap mini" href="#/word/{encodeURIComponent(w.id)}" style:--i={i}>
          <span class="han hz">{w.hanzi}</span>
          <span class="py"><Pinyin text={w.pinyin} syllables={w.syllables} /></span>
          <span class="vi">{w.vi}</span>
        </a>
      {/each}
    </div>
  {:else}
    <div class="empty">
      <p>Chưa có từ nào gần đây.</p>
      <p class="small"><a href="#/topics">Khám phá chủ đề</a> để gặp từ đầu tiên.</p>
    </div>
  {/if}
</div>

<style>
  .zh { color: var(--primary-ink); font-size: 24px; line-height: 32px; }

  .notice { display: flex; align-items: center; gap: var(--s3); margin-bottom: var(--s5); padding: var(--s3) var(--s4); }
  .notice-icon { display: inline-grid; place-items: center; flex: none; }
  .notice-text { flex: 1; min-width: 0; font-weight: var(--fw-strong); color: var(--text); }

  .focus-card { display: flex; flex-direction: column; gap: var(--s4); }
  .focus-head { display: flex; align-items: center; justify-content: space-between; gap: var(--s2); }
  .eyebrow { font-size: var(--fs-xs); line-height: var(--lh-xs); font-weight: var(--fw-strong); color: var(--text-2); }
  .focus-body { display: flex; align-items: flex-start; gap: var(--s4); }
  .focus-disc { width: 44px; height: 44px; --icon: 24px; }
  .focus-copy { display: flex; flex-direction: column; gap: var(--s1); min-width: 0; }
  .focus-title { font-size: var(--fs-lg); line-height: var(--lh-lg); font-weight: var(--fw-display); color: var(--text); }
  .focus-reason { font-size: var(--fs-sm); line-height: var(--lh-sm); }
  .focus-cta { display: flex; align-items: center; }

  .alts { display: flex; flex-wrap: wrap; gap: var(--s2); margin-top: auto; padding-top: var(--s3); box-shadow: inset 0 1px 0 color-mix(in srgb, var(--border) 70%, transparent); }
  .alt-btn { max-width: 100%; }
  .alt-label { min-width: 0; overflow: hidden; text-overflow: ellipsis; }

  .stats { display: grid; grid-template-columns: repeat(2, minmax(0, 1fr)); grid-auto-rows: 1fr; gap: var(--s3); }
  /* Number and icon share a line; the label runs under both. */
  .stat { display: grid; grid-template-columns: 1fr 20px; align-content: space-between; align-items: center; row-gap: var(--s2); padding: var(--s4); }
  .stat b { font-size: var(--fs-xl); line-height: 36px; font-weight: var(--fw-display); color: color-mix(in srgb, var(--h) 75%, var(--text)); }
  .mark { display: grid; color: var(--h); }
  .label { grid-column: 1 / -1; font-size: var(--fs-sm); line-height: var(--lh-sm); color: var(--text-2); font-weight: var(--fw-strong); }

  .action { display: flex; flex-direction: column; }
  .action .title { margin-top: var(--s3); }
  .action .muted { text-wrap: balance; }

  /* Twelve words divide evenly into 6, 4, 3 and 2 columns, so the last row is always full. */
  .recent { display: grid; grid-template-columns: repeat(6, minmax(0, 1fr)); gap: var(--s3); }
  @container page (width < 860px) { .recent { grid-template-columns: repeat(4, minmax(0, 1fr)); } }
  @container page (width < 600px) { .recent { grid-template-columns: repeat(3, minmax(0, 1fr)); } }
  @container page (width < 400px) { .recent { grid-template-columns: repeat(2, minmax(0, 1fr)); } }
  .mini { display: flex; flex-direction: column; align-items: center; padding: var(--s3); }
  .card.mini { text-align: center; }
  .mini .hz { font-size: var(--fs-xl); line-height: 36px; white-space: nowrap; }
  .mini .py { font-size: var(--fs-sm); line-height: var(--lh-sm); max-width: 100%; white-space: nowrap; overflow: hidden; text-overflow: ellipsis; }
  /* Two lines are kept for every meaning, so a row of cards shares its baselines. */
  .mini .vi { display: -webkit-box; -webkit-box-orient: vertical; -webkit-line-clamp: 2; line-clamp: 2; overflow: hidden; width: 100%; min-height: 40px; font-weight: var(--fw-strong); text-wrap: balance; }

  .empty { display: flex; flex-direction: column; gap: var(--s1); }
</style>
