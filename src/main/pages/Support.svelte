<script lang="ts">
  import { onDestroy } from 'svelte';
  import Icon from '../../lib/ui/Icon.svelte';
  import { HUE_OF } from '../../lib/theme/themes.ts';
  const ACCOUNT = '106875866606';
  let copyState = $state<'' | 'done' | 'failed'>('');
  let numEl = $state<HTMLElement>();
  let resetTimer: ReturnType<typeof setTimeout> | undefined;

  onDestroy(() => clearTimeout(resetTimer));

  async function copy() {
    clearTimeout(resetTimer);
    try {
      await navigator.clipboard.writeText(ACCOUNT);
      copyState = 'done';
      resetTimer = setTimeout(() => (copyState = ''), 1600);
    } catch {
      // Clipboard refused: select the number so Ctrl+C still works.
      copyState = 'failed';
      if (numEl) getSelection()?.selectAllChildren(numEl);
    }
  }
</script>

<div class="page">
  <h1><Icon name="nav-support" hue={HUE_OF.support} /> Ủng hộ tác giả</h1>
  <p class="lead">Nếu bạn muốn ủng hộ tác giả để có kinh phí làm thêm những dự án phi lợi nhuận có ích cho cộng đồng trong tương lai.</p>

  <figure class="card qr">
    <img src="/support/bank-qr.jpg" alt="Mã VietQR tài khoản VietinBank 106875866606" width="1096" height="1237" />
    <figcaption>
      <div class="section-title">Số tài khoản ngân hàng</div>
      <div class="row acct">
        <span class="muted">VietinBank</span>
        <b class="num" bind:this={numEl}>{ACCOUNT}</b>
        <!-- The longer label is laid out unseen in the same cell (::after, from data-wide), so the button keeps its width. -->
        <button type="button" class="btn copy" onclick={copy}><span class="labels" data-wide="Đã chép"><span>{copyState === 'done' ? 'Đã chép' : 'Chép'}</span></span></button>
      </div>
      {#if copyState === 'failed'}<p class="muted small">Không chép được. Số tài khoản đã được chọn, hãy bấm Ctrl+C.</p>{/if}
    </figcaption>
  </figure>
</div>

<style>
  .page .qr { width: fit-content; max-width: 100%; margin: 0 auto; padding: 1px 1px var(--s5); overflow: hidden; box-shadow: var(--elev-2); }
  /* The bitmap holds its white plate inside a pastel frame. The clip drops the frame and 6 px of the plate on each side,
     past its round corners, and gives it the card's corners; the negative margins give back the clipped space. */
  .qr img { display: block; width: 400px; height: 452px; clip-path: inset(21px 29px 34px 32px round calc(var(--radius) - 1px)); margin: -21px -29px -34px -32px; }
  .page .section-title { justify-content: center; margin: var(--s4) 0 var(--s2); }
  .acct { justify-content: center; gap: var(--s3); }
  .copy:active:not(:disabled) { transform: scale(.96); transition-duration: var(--press); }
  .num { font-size: 18px; line-height: 24px; letter-spacing: .04em; user-select: text; }
  .page .small { text-align: center; margin-top: var(--s2); }
</style>
