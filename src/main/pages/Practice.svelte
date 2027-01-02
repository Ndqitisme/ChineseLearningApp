<script lang="ts">
  import { speechAvailable } from '../../lib/speech/index.ts';
  import { HUE_OF, hueVar, type Hue } from '../../lib/theme/themes.ts';
  import Icon from '../../lib/ui/Icon.svelte';
  import type { IconName } from '../../lib/ui/icon-names.ts';
  import { reviewQueueIds } from '../review-queue.svelte.ts';

  interface ModeCard {
    href: string;
    icon: IconName;
    hue: Hue;
    title: string;
    desc: string;
    off?: boolean;
  }

  const due = $derived(reviewQueueIds().length);
  const canSpeak = $derived(speechAvailable());

  const coreModes: ModeCard[] = [
    { href: '#/quiz/meaning', icon: 'quiz-meaning', hue: HUE_OF.meaning, title: 'Đoán nghĩa', desc: 'Nhìn chữ\u00A0Hán, chọn nghĩa tiếng\u00A0Việt đúng' },
    { href: '#/quiz/hanzi', icon: 'quiz-hanzi', hue: HUE_OF.hanzi, title: 'Chọn mặt chữ', desc: 'Đọc nghĩa tiếng\u00A0Việt, tìm đúng chữ\u00A0Hán' },
    { href: '#/quiz/type', icon: 'quiz-type', hue: HUE_OF.type, title: 'Gõ Pinyin', desc: 'Tự gõ âm và thanh điệu cho từng từ' },
    { href: '#/quiz/cloze', icon: 'quiz-cloze', hue: HUE_OF.cloze, title: 'Điền vào câu', desc: 'Chọn từ khớp ngữ cảnh trong câu ví\u00A0dụ' },
    { href: '#/sprint', icon: 'sprint', hue: HUE_OF.sprint, title: 'Ghép nhanh', desc: 'Nối nhanh cặp chữ\u00A0Hán và nghĩa tiếng\u00A0Việt' },
    { href: '#/build/order', icon: 'build', hue: HUE_OF.build, title: 'Ghép câu', desc: 'Sắp xếp từ thành câu hoặc câu trả\u00A0lời' },
  ];

  const skillModes = $derived<ModeCard[]>([
    {
      href: '#/quiz/listen',
      icon: 'quiz-listen',
      hue: HUE_OF.listen,
      title: 'Nghe chọn chữ',
      desc: canSpeak ? 'Nghe phát âm, chọn đúng chữ\u00A0Hán' : 'Cần cài giọng đọc trong Cài\u00A0đặt',
      off: !canSpeak,
    },
    {
      href: '#/tones/pairs',
      icon: 'tone-pairs',
      hue: HUE_OF.pairs,
      title: 'Phân biệt cặp thanh',
      desc: canSpeak ? 'Nghe phân biệt các cặp từ dễ lẫn thanh điệu' : 'Cần cài giọng đọc trong Cài\u00A0đặt',
      off: !canSpeak,
    },
    {
      href: '#/tones',
      icon: 'tones',
      hue: HUE_OF.tones,
      title: 'Thanh điệu & Cao độ',
      desc: 'Chọn thanh cho từng âm, ghi\u00A0âm và so cao\u00A0độ',
    },
    {
      href: '#/write',
      icon: 'write',
      hue: HUE_OF.write,
      title: 'Viết theo nét',
      desc: 'Vẽ từng nét đúng thứ\u00A0tự, có gợi ý khi sai',
    },
  ]);
</script>

<div class="page">
  <h1><Icon name="nav-practice" hue={HUE_OF.practice} /> Luyện tập</h1>
  <p class="lead">Chọn chế độ ôn thẻ, rèn phản xạ, nghe thanh điệu hoặc viết theo nét.</p>

  <a class="card tap hero-surface featured-review phi-split stretch" href="#/review" style:--h={hueVar(HUE_OF.review)}>
    <span class="review-main">
      <span class="disc review-disc"><Icon name="nav-review" /></span>
      <span class="text">
        <span class="review-title-row">
          <b class="title num">Ôn tập ({due})</b>
          <span class="chip hued"><Icon name="direction-swap" /> Chữ - Nghĩa</span>
        </span>
        <span class="muted">Thẻ ghi nhớ hai chiều Chữ - Nghĩa, xếp lịch tự động theo FSRS</span>
      </span>
    </span>

    <span class="review-side">
      <span class="due-block">
        <b class="due-count num">{due}</b>
        <span class="due-label">thẻ đến hạn</span>
      </span>
      <span class="review-cta">
        <span>Bắt đầu ôn</span>
        <Icon name="ui-next" />
      </span>
    </span>
  </a>

  <h2 class="section-title"><Icon name="quiz-meaning" hue={HUE_OF.meaning} /> Nhớ từ, ngữ cảnh &amp; phản xạ</h2>
  <div class="modes stagger">
    {#each coreModes as m, i (m.href)}
      <a class="card tap mode" href={m.href} style:--h={hueVar(m.hue)} style:--i={i}>
        <span class="disc"><Icon name={m.icon} /></span>
        <span class="text">
          <b class="title">{m.title}</b>
          <span class="muted">{m.desc}</span>
        </span>
      </a>
    {/each}
  </div>

  <h2 class="section-title"><Icon name="tones" hue={HUE_OF.tones} /> Nghe, thanh điệu &amp; viết</h2>
  <div class="modes two stagger">
    {#each skillModes as m, i (m.href)}
      <a class="card tap mode" class:off={m.off} href={m.off ? '#/settings/voice' : m.href} style:--h={m.off ? 'var(--text-2)' : hueVar(m.hue)} style:--i={i}>
        <span class="disc"><Icon name={m.icon} /></span>
        <span class="text">
          <b class="title">{m.title}</b>
          <span class="muted">{m.desc}</span>
        </span>
      </a>
    {/each}
  </div>
</div>

<style>
  .featured-review { display: grid; text-decoration: none; }
  .review-main { display: flex; align-items: center; gap: var(--s4); min-width: 0; }
  .review-disc { width: 44px; height: 44px; --icon: 24px; }
  .review-title-row { display: flex; flex-wrap: wrap; align-items: center; gap: var(--s2); }
  .review-side {
    display: flex;
    align-items: center;
    justify-content: space-between;
    gap: var(--s3);
    min-width: 0;
    padding-left: var(--s5);
    box-shadow: inset 1px 0 0 color-mix(in srgb, var(--border) 80%, transparent);
  }
  .due-block { display: flex; flex-direction: column; min-width: 0; }
  .due-count { font-size: var(--fs-xl); line-height: 36px; font-weight: var(--fw-display); color: color-mix(in srgb, var(--h) 75%, var(--text)); }
  .due-label { font-size: var(--fs-xs); line-height: var(--lh-xs); font-weight: var(--fw-strong); color: var(--text-2); white-space: nowrap; }
  .review-cta {
    display: inline-flex;
    align-items: center;
    gap: var(--s1);
    flex: none;
    height: var(--control);
    padding: 0 var(--s3) 0 var(--s4);
    border-radius: var(--r-control);
    font-size: var(--fs-sm);
    line-height: var(--lh-sm);
    font-weight: var(--fw-strong);
    color: var(--on-primary);
    background: var(--primary);
    white-space: nowrap;
  }
  @container page (width < 760px) {
    .review-side {
      padding-top: var(--s4);
      padding-left: 0;
      box-shadow: inset 0 1px 0 color-mix(in srgb, var(--border) 80%, transparent);
    }
  }

  /* Six core modes: 3x2 on wide, 2x3 on medium, 1x6 on narrow — always full rows. */
  .modes { display: grid; grid-template-columns: repeat(3, minmax(0, 1fr)); gap: var(--s3); }
  @container page (width < 800px) { .modes { grid-template-columns: repeat(2, minmax(0, 1fr)); } }
  @container page (width < 480px) { .modes { grid-template-columns: minmax(0, 1fr); } }

  /* Four audio/tone/writing modes: 2x2 on wide and medium, 1x4 on narrow — always full rows. */
  .modes.two { grid-template-columns: repeat(2, minmax(0, 1fr)); }
  @container page (width < 480px) { .modes.two { grid-template-columns: minmax(0, 1fr); } }

  .mode { display: flex; align-items: flex-start; gap: var(--s3); }
  .text { display: flex; flex-direction: column; gap: var(--s1); min-width: 0; text-wrap: pretty; }
  .mode.off { background: transparent; box-shadow: inset 0 0 0 1px var(--border); }
  .mode.off .title { color: var(--text-2); }
</style>
