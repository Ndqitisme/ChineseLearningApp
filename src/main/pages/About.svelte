<script lang="ts">
  import Icon from '../../lib/ui/Icon.svelte';
  import { openUrl } from '@tauri-apps/plugin-opener';
  import { dataset, words } from '../../lib/data.ts';
  import { isOpen, settings } from '../../lib/settings.svelte.ts';
  import { HUE_OF } from '../../lib/theme/themes.ts';

  const LICENSES = [
    ['Mã nguồn', 'MIT'], ['Dữ liệu từ vựng', 'CC BY-SA 4.0'], ['Dữ liệu nét chữ', 'Arphic Public License'],
    ['Font', 'SIL OFL 1.1'], ['Icon', 'CC0 1.0'], ['Nhân vật', 'CC0 1.0'],
  ] as const;
  const SOURCES = [
    { name: 'Nhân vật Tiểu Mai', what: 'Bản vẽ nhân vật do AI tạo riêng cho app', license: 'CC0 1.0', url: 'https://creativecommons.org/publicdomain/zero/1.0/' },
    { name: 'CVDICT', what: 'Nghĩa tiếng Việt', license: 'CC BY-SA 4.0', url: 'https://github.com/ph0ngp/CVDICT' },
    { name: 'CC-CEDICT', what: 'Nền của CVDICT, đối chiếu pinyin', license: 'CC BY-SA 4.0', url: 'https://cc-cedict.org/wiki/' },
    { name: 'complete-hsk-vocabulary', what: 'Danh sách từ HSK 3.0 (bản 2021, cấp new-1…new-6; bản 2025, cấp newest-1…newest-6)', license: 'MIT', url: 'https://github.com/drkameleon/complete-hsk-vocabulary' },
    { name: 'hanviet-pinyin-wordlist', what: 'Âm Hán Việt cho chữ HSK 4–6 (theo cặp chữ và pinyin)', license: 'MIT', url: 'https://github.com/ph0ngp/hanviet-pinyin-wordlist' },
    { name: 'Make Me a Hanzi / hanzi-writer-data', what: 'Dữ liệu thứ tự nét', license: 'Arphic Public License', url: 'https://github.com/chanind/hanzi-writer-data' },
    { name: 'Hanzi Writer', what: 'Hoạt hình và quiz viết chữ', license: 'MIT', url: 'https://github.com/chanind/hanzi-writer' },
    { name: 'pinyin-pro', what: 'Pinyin theo ngữ cảnh khi rê chuột', license: 'MIT', url: 'https://github.com/zh-lx/pinyin-pro' },
    { name: 'ts-fsrs', what: 'Lịch ôn tập FSRS', license: 'MIT', url: 'https://github.com/open-spaced-repetition/ts-fsrs' },
    { name: 'pitchy', what: 'Đo cao độ giọng nói', license: 'MIT', url: 'https://github.com/ianprime0509/pitchy' },
    { name: 'LXGW WenKai Lite (bản cắt: “TieuMai Kai”)', what: 'Font chữ Hán kiểu Khải', license: 'SIL OFL 1.1', url: 'https://github.com/lxgw/LxgwWenKai-Lite' },
    { name: 'Nunito', what: 'Font giao diện', license: 'SIL OFL 1.1', url: 'https://github.com/googlefonts/nunito' },
    { name: 'Tauri, Svelte', what: 'Nền tảng ứng dụng', license: 'MIT / Apache-2.0', url: 'https://tauri.app' },
  ];
</script>

<div class="page reading">
  <h1><Icon name="nav-about" hue={HUE_OF.about} /> Giới thiệu</h1>
  <p class="lead">Tiểu Mai (小梅) là ứng dụng mã nguồn mở giúp người Việt học từ vựng tiếng Trung hằng ngày qua một trợ lý trên&nbsp;màn&nbsp;hình.</p>

  <div class="card intro">
    <img class="logo" src="/logo/logo.webp" alt="Tiểu Mai — học tiếng Trung" width="160" height="160" />
    <div class="facts">
      <ul class="counts num">
        <li><b>{words.filter(isOpen).length}</b> từ</li>
        <li><b>{dataset.topics.length}</b> chủ đề</li>
        <li>HSK 3.0 cấp 1–{settings.hskOpen}, bộ từ bản {settings.hskEdition}</li>
      </ul>
      <p class="muted">Nghĩa ngắn, câu ví dụ, âm Hán Việt và các chủ đề được biên soạn riêng cho app, một phần do AI viết, chưa có người bản ngữ duyệt.</p>
    </div>
  </div>

  <h2 class="section-title">Giấy phép</h2>
  <dl class="card licenses num">
    {#each LICENSES as [what, license] (what)}<div><dt>{what}</dt><dd class="muted">{license}</dd></div>{/each}
  </dl>

  <h2 class="section-title">Nguồn dữ liệu và thư viện</h2>
  <div class="card list">
    {#each SOURCES as s (s.name)}
      <button type="button" class="line source" onclick={() => openUrl(s.url)}>
        <b>{s.name}</b><span class="muted">{s.what}</span><span class="muted small num license">{s.license}</span>
      </button>
    {/each}
  </div>
</div>

<style>
  .intro { display: flex; gap: var(--s5); align-items: center; }
  .logo { flex: none; display: block; width: 160px; height: 160px; }
  .facts { min-width: 0; }
  .counts { list-style: none; margin: 0 0 var(--s3); padding: 0; }
  .licenses { display: grid; grid-template-columns: repeat(3, minmax(0, 1fr)); gap: var(--s4) var(--s5); margin: 0; }
  .licenses dt { font-weight: var(--fw-strong); }
  .licenses dd { margin: 0; }
  .source {
    display: grid; grid-template-columns: minmax(0, 1fr) minmax(0, 1.618fr) 128px; gap: var(--s5); align-items: center;
    width: 100%; min-height: 48px; padding: var(--s1) var(--s3); border: 0; border-radius: var(--r-control);
    background: transparent; color: var(--text); text-align: left; transition: background var(--fade) var(--ease-out);
  }
  .source:hover { background: color-mix(in srgb, var(--primary) 8%, transparent); }
  .source:hover b { text-decoration: underline; text-underline-offset: 4px; }
  @container page (width < 600px) {
    .intro { flex-direction: column; align-items: flex-start; }
    .licenses { grid-template-columns: repeat(2, minmax(0, 1fr)); }
    .source { grid-template-columns: minmax(0, 1fr); gap: var(--s1); padding-block: var(--s2); }
  }
</style>
