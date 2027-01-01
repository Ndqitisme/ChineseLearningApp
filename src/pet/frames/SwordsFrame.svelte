<script lang="ts">
  import CanvasFrame from './CanvasFrame.svelte';
  import type { FrameProps } from './meadow.ts';
  import { SWORDS, createSwords } from './swords.ts';
  import { byScale } from './stage.ts';

  const urls = byScale(import.meta.glob<string>('./swords@*x.webp', { eager: true, query: '?url', import: 'default' }));
  const scene = createSwords();
  let props: FrameProps = $props();
</script>

<CanvasFrame atlas={SWORDS} {urls} {scene} {...props} />
