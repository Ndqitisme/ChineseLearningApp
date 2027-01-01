<script lang="ts">
  import CanvasFrame from './CanvasFrame.svelte';
  import type { FrameProps } from './meadow.ts';
  import { BOOKS, createBooks } from './books.ts';
  import { byScale } from './stage.ts';

  const urls = byScale(import.meta.glob<string>('./books@*x.webp', { eager: true, query: '?url', import: 'default' }));
  const scene = createBooks();
  let props: FrameProps = $props();
</script>

<CanvasFrame atlas={BOOKS} {urls} {scene} {...props} />
