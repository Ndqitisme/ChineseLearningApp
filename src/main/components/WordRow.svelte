<script lang="ts">
  import Icon from '../../lib/ui/Icon.svelte';
  import { topicById, topicHue } from '../../lib/data.ts';
  import { progress } from '../../lib/progress.svelte.ts';
  import { TARGET_EXPOSURES } from '../../lib/scheduler.ts';
  import type { Word } from '../../lib/types.ts';
  import Pinyin from '../../lib/ui/Pinyin.svelte';

  /** showTopic: lists that mix topics (search results) mark each word's topic in its group colour. */
  let { word, showTopic = false }: { word: Word; showTopic?: boolean } = $props();
  const topic = $derived(showTopic && word.topics[0] ? topicById.get(word.topics[0]) : undefined);
  const e = $derived(progress.exposure[word.id]);
  const status = $derived(e?.k ? 'known' : (e?.n ?? 0) >= TARGET_EXPOSURES ? 'familiar' : (e?.n ?? 0) > 0 ? 'learning' : 'new');
  const LABEL = { known: 'Đã biết', familiar: 'Đã quen', learning: 'Đang học', new: 'Mới' };
</script>

<a class="row line" href="#/word/{encodeURIComponent(word.id)}" data-has-pinyin>
  <span class="hz han">{word.hanzi}</span>
  <span class="mid">
    <span class="py"><Pinyin text={word.pinyin} syllables={word.syllables} /></span>
    <span class="vi">{word.vi}</span>
  </span>
  <span class="hv">{word.hanviet}</span>
  {#if topic}<span class="tp" title={topic.title}><Icon name={topic.icon} hue={topicHue(topic)} label={topic.title} /></span>{/if}
  {#if e?.s}<span class="star" title="Trong sổ tay"><Icon name="nav-notebook" /></span>{/if}
  <span class="st {status}" title={LABEL[status]}></span>
</a>

<style>
  /* Fixed columns, so headwords, readings and marks line up down the whole list. */
  .row { display: grid; grid-template-columns: 112px minmax(0, 1fr) 128px 20px 20px 12px; align-items: center; gap: var(--s3); min-height: 56px; padding: var(--s1) var(--s3); border-radius: var(--r-control); color: var(--text); text-decoration: none; scroll-margin: var(--s4);
    transition: background var(--fade) var(--ease-out, var(--ease-in)), transform var(--press, 90ms) var(--ease-out, var(--ease-in)); }
  .row:hover { background: color-mix(in srgb, var(--primary) 8%, transparent); }
  .row:active { background: color-mix(in srgb, var(--primary) 14%, transparent); transform: scale(.995); }
  .hz { grid-column: 1; font-size: 28px; line-height: 36px; white-space: nowrap; transition: transform var(--fade) var(--ease-out, var(--ease-in)); }
  .row:hover .hz { transform: translateX(2px); }
  .mid { grid-column: 2; display: flex; flex-direction: column; min-width: 0; }
  .py { font-size: 16px; line-height: 20px; }
  .vi { font-size: 14px; line-height: 20px; font-weight: 700; white-space: nowrap; overflow: hidden; text-overflow: ellipsis; }
  .hv { grid-column: 3; color: var(--text-2); font-size: 14px; line-height: 20px; white-space: nowrap; overflow: hidden; text-overflow: ellipsis; }
  .tp { grid-column: 4; display: grid; }
  .star { grid-column: 5; display: grid; color: var(--hue-amber); }
  /* New: an empty ring; the filled states differ in colour and carry their name as a title. */
  .st { grid-column: 6; width: 12px; height: 12px; border-radius: 50%; box-shadow: inset 0 0 0 2px var(--field); transition: transform var(--quick) var(--ease-spring, cubic-bezier(0.34, 1.32, 0.64, 1)); }
  .st.learning { background: var(--tone2); box-shadow: inset 0 0 0 1px color-mix(in srgb, var(--text) 12%, transparent); }
  .st.familiar { background: var(--tone4); box-shadow: inset 0 0 0 1px color-mix(in srgb, var(--text) 12%, transparent); }
  .st.known { background: var(--good); box-shadow: inset 0 0 0 1px color-mix(in srgb, var(--text) 12%, transparent); }
  .row:hover .st { transform: scale(1.15); }
  @container page (width < 600px) {
    .row { grid-template-columns: 96px minmax(0, 1fr) 20px 12px; gap: var(--s2); padding-inline: var(--s2); }
    .hz { font-size: 24px; line-height: 32px; }
    .hv, .tp { display: none; }
    .star { grid-column: 3; }
    .st { grid-column: 4; }
  }
</style>
