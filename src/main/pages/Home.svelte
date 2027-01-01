<script lang="ts">
  import Icon from '../../lib/ui/Icon.svelte';
  import { progress, streak, today } from '../../lib/progress.svelte.ts';
  import { TARGET_EXPOSURES } from '../../lib/scheduler.ts';
  import { openWord, settings } from '../../lib/settings.svelte.ts';
  import { HUE_OF, hueVar, type Hue } from '../../lib/theme/themes.ts';
  import type { IconName } from '../../lib/ui/icon-names.ts';
  import Pinyin from '../../lib/ui/Pinyin.svelte';
  import { reviewQueueIds } from '../review-queue.svelte.ts';

  const hour = new Date().getHours();
  const greet = hour < 11 ? { vi: 'Chào buổi sáng', zh: '早上好' } : hour < 18 ? { vi: 'Chào buổi chiều', zh: '下午好' } : { vi: 'Chào buổi tối', zh: '晚上好' };

  const seenToday = $derived(progress.seenDays[today()] ?? 0);
  const due = $derived(reviewQueueIds().length);
  const familiar = $derived(Object.entries(progress.exposure).filter(([id, e]) => (e.k || e.n >= TARGET_EXPOSURES) && openWord(id)).length);
  const days = $derived(streak());
  const stats = $derived<{ n: number; label: string; icon: IconName; hue: Hue; href?: string }[]>([
    { n: seenToday, label: 'lượt gặp từ hôm nay', icon: 'pet-open', hue: 'blue' },
    { n: days, label: 'ngày học liên tiếp', icon: 'streak', hue: 'orange' },
    { n: familiar, label: 'từ đã quen', icon: 'done', hue: 'teal' },
    { n: due, label: 'thẻ cần ôn', icon: 'nav-review', hue: HUE_OF.review, href: '#/review' },
  ]);
  const QUICK: { href: string; title: string; desc: string; icon: IconName; hue: Hue }[] = [
    { href: '#/quiz/meaning', title: 'Đoán nghĩa', desc: 'Nhìn chữ, chọn nghĩa đúng', icon: 'quiz-meaning', hue: HUE_OF.meaning },
    { href: '#/write', title: 'Viết theo nét', desc: 'Tập viết đúng thứ tự nét', icon: 'write', hue: HUE_OF.write },
    { href: '#/tones', title: 'Thanh điệu', desc: 'Chọn thanh, ghi âm và so cao độ', icon: 'tones', hue: HUE_OF.tones },
    { href: '#/review', title: 'Ôn tập', desc: 'Lật thẻ ghi nhớ đến hạn', icon: 'nav-review', hue: HUE_OF.review },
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
  <h1>{greet.vi} <span class="han zh">{greet.zh}</span></h1>
  <p class="lead" aria-live="polite">{settings.petEnabled ? 'Tiến độ học hôm nay, lối vào nhanh các bài luyện và những từ vừa gặp.' : 'Bảng gợi ý đang tắt. Bật lại ở mục “Bảng gợi ý” trên thanh bên.'}</p>

  <div class="grid four stats">
    {#each stats as s (s.label)}
      <svelte:element this={s.href ? 'a' : 'div'} class={['card stat', s.href && 'tap link']} href={s.href} style:--h={hueVar(s.hue)}>
        <b class="num">{s.n}</b><span class="mark"><Icon name={s.icon} /></span><span class="label">{s.label}</span>
      </svelte:element>
    {/each}
  </div>

  <h2 class="section-title"><Icon name="nav-practice" hue={HUE_OF.practice} /> Bắt đầu nhanh</h2>
  <div class="grid four">
    {#each QUICK as q (q.href)}
      <a class="card tap action" href={q.href} style:--h={hueVar(q.hue)}><span class="disc"><Icon name={q.icon} /></span><b class="title">{q.title}</b><span class="muted">{q.desc}</span></a>
    {/each}
  </div>

  <h2 class="section-title"><Icon name="pet-open" hue={HUE_OF.home} /> Từ vừa gặp</h2>
  {#if recent.length}
    <div class="recent" data-has-pinyin>
      {#each recent as w (w.id)}
        <a class="card tap mini" href="#/word/{encodeURIComponent(w.id)}">
          <span class="han hz">{w.hanzi}</span>
          <span class="py"><Pinyin text={w.pinyin} syllables={w.syllables} /></span>
          <span class="vi">{w.vi}</span>
        </a>
      {/each}
    </div>
  {:else}
    <p class="empty">Chưa có từ nào.<br />Từ đầu tiên sẽ hiện trên bảng gợi ý.</p>
  {/if}
</div>

<style>
  .zh { color: var(--primary-ink); font-size: 24px; }
  /* Number and icon share a line; the label runs under both. */
  .stat { display: grid; grid-template-columns: 1fr 20px; align-items: center; }
  .stat b { font-size: 28px; line-height: 36px; font-weight: 800; color: color-mix(in srgb, var(--h) 75%, var(--text)); }
  .mark { display: grid; color: var(--h); }
  .label { grid-column: 1 / -1; color: var(--text-2); font-weight: 600; }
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
  .mini .hz { font-size: 28px; line-height: 36px; white-space: nowrap; }
  .mini .py { font-size: 14px; line-height: 20px; max-width: 100%; white-space: nowrap; overflow: hidden; text-overflow: ellipsis; }
  /* Two lines are kept for every meaning, so a row of cards shares its baselines. */
  .mini .vi { display: -webkit-box; -webkit-box-orient: vertical; -webkit-line-clamp: 2; line-clamp: 2; overflow: hidden; width: 100%; min-height: 40px; font-weight: 700; text-wrap: balance; }
</style>
