<script lang="ts">
  import Icon from '../../lib/ui/Icon.svelte';
  import type { IconName } from '../../lib/ui/icon-names.ts';
  import { speechAvailable } from '../../lib/speech/index.ts';
  import { HUE_OF, hueVar, type Hue } from '../../lib/theme/themes.ts';
  import { reviewQueueIds } from '../review-queue.svelte.ts';

  const due = $derived(reviewQueueIds().length);
  const modes = $derived<{ href: string; icon: IconName; hue: Hue; title: string; desc: string; off?: boolean }[]>([
    { href: '#/quiz/meaning', icon: 'quiz-meaning', hue: HUE_OF.meaning, title: 'Đoán nghĩa', desc: 'Nhìn chữ Hán, chọn nghĩa tiếng Việt đúng.' },
    { href: '#/quiz/hanzi', icon: 'quiz-hanzi', hue: HUE_OF.hanzi, title: 'Chọn mặt chữ', desc: 'Đọc nghĩa tiếng Việt, tìm đúng chữ Hán.' },
    { href: '#/quiz/listen', icon: 'quiz-listen', hue: HUE_OF.listen, title: 'Nghe chọn chữ', desc: speechAvailable() ? 'Nghe phát âm, chọn chữ đúng.' : 'Cần cài giọng đọc trong Cài đặt.', off: !speechAvailable() },
    { href: '#/write', icon: 'write', hue: HUE_OF.write, title: 'Viết theo nét', desc: 'Vẽ từng nét đúng thứ tự, có gợi ý khi sai.' },
    { href: '#/build/order', icon: 'build', hue: HUE_OF.build, title: 'Ghép câu', desc: 'Sắp xếp từ thành câu, hoặc ghép câu trả lời cho câu hỏi.' },
    { href: '#/tones', icon: 'tones', hue: HUE_OF.tones, title: 'Thanh điệu', desc: 'Chọn thanh cho từng âm, ghi âm và so đường cao độ.' },
    { href: '#/review', icon: 'nav-review', hue: HUE_OF.review, title: `Ôn tập (${due})`, desc: 'Thẻ ghi nhớ, lịch ôn tự động theo FSRS.' },
  ]);
</script>

<div class="page">
  <h1><Icon name="nav-practice" hue={HUE_OF.practice} /> Luyện tập</h1>
  <p class="lead">Luyện nghĩa, mặt chữ, nghe, cách viết, thanh điệu và ghép câu.</p>
  <div class="modes">
    {#each modes as m (m.href)}
      <a class="card tap mode" class:off={m.off} href={m.off ? '#/settings/voice' : m.href} style:--h={m.off ? 'var(--text-2)' : hueVar(m.hue)}>
        <span class="disc"><Icon name={m.icon} /></span>
        <span class="text"><b class="title">{m.title}</b><span class="muted">{m.desc}</span></span>
      </a>
    {/each}
  </div>
</div>

<style>
  /* Seven modes: six fill the columns and the last takes a whole row, so no card is left alone. */
  .modes { display: grid; grid-template-columns: repeat(3, minmax(0, 1fr)); gap: var(--s3); }
  @container page (width < 800px) { .modes { grid-template-columns: repeat(2, minmax(0, 1fr)); } }
  @container page (width < 480px) { .modes { grid-template-columns: minmax(0, 1fr); } }
  .mode { display: flex; gap: var(--s3); }
  .mode:last-child { grid-column: 1 / -1; }
  .text { display: flex; flex-direction: column; min-width: 0; text-wrap: pretty; }
  .mode.off { background: transparent; }
  .mode.off .title { color: var(--text-2); }
</style>
