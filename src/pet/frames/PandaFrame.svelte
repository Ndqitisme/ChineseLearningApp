<script lang="ts">
  import CanvasFrame from './CanvasFrame.svelte';
  import type { FrameProps } from './meadow.ts';
  import { PANDA, PANDA_FRONT, createPanda } from './panda.ts';
  import { byScale } from './stage.ts';

  const urls = byScale(import.meta.glob<string>('./panda@*x.webp', { eager: true, query: '?url', import: 'default' }));
  const scene = createPanda();
  let props: FrameProps = $props();
</script>

<CanvasFrame atlas={PANDA} {urls} {scene} front={PANDA_FRONT} {...props} />
