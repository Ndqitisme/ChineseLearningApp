<script lang="ts">
  import Icon from '../../lib/ui/Icon.svelte';
  import Pinyin from '../../lib/ui/Pinyin.svelte';
  import Range from '../../lib/ui/Range.svelte';
  import Switch from '../../lib/ui/Switch.svelte';
  import Segmented from '../../lib/ui/Segmented.svelte';
  import Select from '../../lib/ui/Select.svelte';
  import SettingRow from '../components/SettingRow.svelte';
  import { onDestroy, onMount } from 'svelte';
  import { disable as disableAutostart, enable as enableAutostart, isEnabled as autostartEnabled } from '@tauri-apps/plugin-autostart';
  import { open as openDialog } from '@tauri-apps/plugin-dialog';
  import { REVEAL_SEC, setHskOpen, settings, updateSettings, type Settings, type SpeechSettings, type VoiceSlot } from '../../lib/settings.svelte.ts';
  import { autoVoice, chineseSystemVoices, speak, whenVoicesReady, type VoiceInfo } from '../../lib/speech/index.ts';
  import { packInfo } from '../../lib/speech/native.ts';
  import { theme } from '../../lib/theme/apply.svelte.ts';
  import { HSK_HUE } from '../../lib/data.ts';
  import { customTheme, HUE_OF, THEMES, type Hue } from '../../lib/theme/themes.ts';
  import type { IconName } from '../../lib/ui/icon-names.ts';
  import type { Syllable } from '../../lib/pinyin.ts';
  import { PET_SKINS } from '../../pet/skins.ts';
  import { BUBBLE_ZOOM, clampZoom } from '../../pet/geometry.ts';

  const SECTIONS: readonly { id: string; label: string; icon: IconName; hue: Hue }[] = [
    { id: 'colors', label: 'Màu sắc', icon: 'brush', hue: 'orange' },
    { id: 'panel', label: 'Bảng gợi ý', icon: 'pet-show-character', hue: 'teal' },
    { id: 'hsk', label: 'Khoá học HSK', icon: 'course', hue: HSK_HUE },
    { id: 'voice', label: 'Giọng đọc', icon: 'speaker', hue: HUE_OF.listen },
    { id: 'startup', label: 'Khởi động', icon: 'play', hue: 'green' },
    { id: 'shortcuts', label: 'Phím tắt', icon: 'ui-split', hue: 'blue' },
  ];
  const SPECIMEN_WORD_SYL: Syllable[] = [{ py: 'nǐ', tone: 3 }, { py: 'hǎo', tone: 3 }];
  const SPECIMEN_TONES: Syllable[] = [
    { py: 'mā', tone: 1 },
    { py: 'má', tone: 2 },
    { py: 'mǎ', tone: 3 },
    { py: 'mà', tone: 4 },
    { py: 'ma', tone: 5 },
  ];

  /** Section to scroll to, e.g. "voice" when opened from the bubble's speaker button. */
  let { section }: { section?: string } = $props();
  let pageEl = $state<HTMLElement>();
  let activeSection = $state('colors');
  let autostart = $state(false);
  let autostartErr = $state(false);
  let voices = $state<VoiceInfo[]>([]);
  let speechMsg = $state('');
  let testingSlot = $state<VoiceSlot | null>(null);
  let packMsg = $state('');
  /** Level whose pack is loading; 0 when idle. */
  let hskLoading = $state(0);
  let hskFailed = $state(false);
  let lastOverrides = $state<Record<string, string> | null>(null);
  let lastOverridesLook = $state<'light' | 'dark' | null>(null);
  let undoTimer: ReturnType<typeof setTimeout> | undefined;

  onMount(() => {
    if (section) {
      activeSection = section;
      (pageEl?.querySelector(`#${section}`) ?? document.getElementById(section))?.scrollIntoView({ block: 'start' });
    }
    autostartEnabled().then((v) => (autostart = v)).catch(() => (autostart = false));
    whenVoicesReady().then(() => (voices = chineseSystemVoices()));

    const root = pageEl?.closest('.content') ?? null;
    const headings = SECTIONS.map((s) => pageEl?.querySelector(`#${s.id}`)).filter((el): el is Element => !!el);
    if (!headings.length || typeof IntersectionObserver === 'undefined') return;
    const observer = new IntersectionObserver(
      (entries) => {
        const hit = entries.filter((e) => e.isIntersecting).sort((a, b) => a.boundingClientRect.top - b.boundingClientRect.top)[0];
        if (hit?.target.id) activeSection = hit.target.id;
      },
      { root, rootMargin: '-12% 0px -68% 0px', threshold: 0 },
    );
    for (const h of headings) observer.observe(h);
    return () => observer.disconnect();
  });

  onDestroy(() => clearTimeout(undoTimer));

  const set = (patch: Partial<Settings>) => updateSettings(patch);
  const skinOn = $derived(settings.petEnabled && settings.petSkinOn);
  const setSpeech = (patch: Partial<SpeechSettings>) => updateSettings({ speech: { ...settings.speech, ...patch } });
  const setVoice = (slot: VoiceSlot, id: string) => setSpeech({ voices: { ...settings.speech.voices, [slot]: id } });

  function scrollToSection(id: string) {
    activeSection = id;
    const reduced = matchMedia('(prefers-reduced-motion: reduce)').matches;
    pageEl?.querySelector(`#${id}`)?.scrollIntoView({ behavior: reduced ? 'auto' : 'smooth', block: 'start' });
  }
  async function openHsk(level: number) {
    hskLoading = level;
    hskFailed = false;
    try { await setHskOpen(level); } catch (e) { console.error(e); hskFailed = true; } finally { hskLoading = 0; }
  }
  async function toggleAutostart(on: boolean) {
    autostartErr = false;
    try {
      await (on ? enableAutostart() : disableAutostart());
      autostart = await autostartEnabled();
    } catch (e) {
      console.error(e);
      autostart = await autostartEnabled().catch(() => !on);
      autostartErr = true;
    }
  }
  async function test(slot: VoiceSlot) {
    if (testingSlot) return;
    speechMsg = '';
    testingSlot = slot;
    try {
      await speak('你好，我是小梅。', slot);
    } catch (e) {
      speechMsg = String((e as Error).message ?? e);
    } finally {
      testingSlot = null;
    }
  }
  async function pickPack() {
    const dir = await openDialog({ directory: true, title: 'Chọn thư mục gói giọng' });
    if (typeof dir !== 'string') return;
    try {
      const info = await packInfo(dir);
      setSpeech({ packDir: dir, provider: 'pack' });
      packMsg = `Đã chọn ${info.name} (${info.license}).`;
    } catch (e) { packMsg = String(e); }
  }

  const setHttp = (patch: Partial<SpeechSettings['http']>) => setSpeech({ http: { ...settings.speech.http, ...patch } });

  const choices = $derived([...THEMES, customTheme(settings.customSeed)]);
  const SEEDS = ['#e5484d', '#d9730d', '#b88600', '#30a46c', '#12a594', '#3e8bff', '#7c55d6', '#d6409f'];
  const MODES = [{ value: 'system', label: 'Theo hệ thống' }, { value: 'light', label: 'Sáng' }, { value: 'dark', label: 'Tối' }] as const;
  const OPEN_LEVELS = [3, 4, 5, 6].map((n) => ({ value: n, label: `HSK 1–${n}` }));
  const EDITIONS = [{ value: 2025, label: 'Bản 2025' }, { value: 2021, label: 'Bản 2021' }] as const;
  const PROVIDERS = [{ value: 'none', label: 'Tắt' }, { value: 'system', label: 'Hệ thống' }, { value: 'http', label: 'API' }, { value: 'pack', label: 'Gói giọng' }] as const;
  const PRESETS = [{ value: 'openai', label: 'OpenAI' }, { value: 'azure', label: 'Azure' }, { value: 'custom', label: 'URL riêng' }] as const;
  const SLOTS = [
    { slot: 'female', label: 'Giọng nữ', gender: 'nữ', azure: 'zh-CN-XiaoyiNeural', kokoro: 'zf_xiaoyi' },
    { slot: 'male', label: 'Giọng nam', gender: 'nam', azure: 'zh-CN-YunjianNeural', kokoro: 'zm_yunjian' },
  ] as const;
  const DEFAULT_VOICE = [{ value: 'female', label: 'Giọng nữ', icon: 'voice-female' }, { value: 'male', label: 'Giọng nam', icon: 'voice-male' }] as const;
  const SHORTCUTS = [
    ['Mở thẻ mới', 'Ctrl + T'],
    ['Đóng thẻ', 'Ctrl + W'],
    ['Chuyển thẻ', 'Ctrl + Tab'],
    ['Chuyển tới thẻ số 1–9', 'Ctrl + 1–9'],
    ['Chia hai khung', 'Ctrl + \\'],
    ['Sang khung bên cạnh', 'F6'],
    ['Mở liên kết ở thẻ mới', 'Ctrl + Bấm chuột'],
    ['Mở liên kết ở khung bên cạnh', 'Shift + Bấm chuột'],
    ['Quay lại', 'Alt + ←'],
    ['Đi tiếp', 'Alt + →'],
    ['Đóng trang con / xoá tìm kiếm', 'Esc'],
    ['Thu gọn thanh bên', 'Ctrl + B'],
  ] as const;
  const STUDY_SHORTCUTS = [
    ['Chọn đáp án / chấm mức nhớ', '1–4'],
    ['Lật thẻ ôn tập', 'Space'],
    ['Xác nhận / sang câu tiếp', 'Enter'],
    ['Gỡ từ vừa chọn (Ghép câu / Thanh điệu)', 'Backspace'],
    ['Nghe lại phát âm', 'R'],
  ] as const;

  const TOKEN_EDITS = [
    { name: 'primary', label: 'Màu chính' },
    { name: 'accent', label: 'Màu nhấn' },
    { name: 'bg', label: 'Nền' },
    { name: 'bubble-border', label: 'Viền bong bóng' },
  ];
  /** Colour edits apply to the look on screen now: light and dark keep their own. */
  const look = $derived(theme.dark ? 'dark' : 'light');
  const currentToken = (name: string) =>
    settings.tokenOverrides[look][name] ?? (theme.dark ? theme.current.dark : theme.current.light)[name as 'bg'];
  function setToken(name: string, value: string | null) {
    clearTimeout(undoTimer);
    lastOverrides = null;
    lastOverridesLook = null;
    const next = { ...settings.tokenOverrides[look] };
    if (value === null) delete next[name]; else next[name] = value;
    set({ tokenOverrides: { ...settings.tokenOverrides, [look]: next } });
  }
  function resetTokens() {
    const current = { ...settings.tokenOverrides[look] };
    if (!Object.keys(current).length) return;
    clearTimeout(undoTimer);
    lastOverrides = current;
    lastOverridesLook = look;
    set({ tokenOverrides: { ...settings.tokenOverrides, [look]: {} } });
    undoTimer = setTimeout(() => { lastOverrides = null; lastOverridesLook = null; }, 5000);
  }
  function undoResetTokens() {
    if (!lastOverrides || !lastOverridesLook) return;
    clearTimeout(undoTimer);
    set({ tokenOverrides: { ...settings.tokenOverrides, [lastOverridesLook]: lastOverrides } });
    lastOverrides = null;
    lastOverridesLook = null;
  }
  const COLOR_VARS = ['--primary', '--accent', '--bg', '--surface', '--text', '--bubble-bg', '--tone1…--tone5'];
  const HUE_VARS = ['red', 'orange', 'amber', 'green', 'teal', 'blue', 'violet', 'pink'].map((h) => `--hue-${h}`);
</script>

<div class="page" bind:this={pageEl}>
  <h1><Icon name="nav-settings" /> Cài đặt</h1>

  <div class="phi-split settings-split">
    <div class="settings-main">
      <h2 class="section-title first" id="colors"><Icon name="brush" hue="orange" /> Màu sắc</h2>
      <div class="card rows">
        <div class="block">
          <div class="themes">
            {#each choices as t (t.id)}
              {@const c = theme.dark ? t.dark : t.light}
              <button type="button" class="theme" class:on={settings.theme === t.id} aria-pressed={settings.theme === t.id} onclick={() => set({ theme: t.id })}>
                <!-- The window in small: canvas, a page on it, a button and two lines of text. -->
                <span class="pv" style:background={c['bg-2']}><span class="sheet" style:background={c.surface} style:border-color={c.border}><i style:background={c.primary}></i><i style:background={c.text}></i><i style:background={c['text-2']}></i></span></span>
                <span class="tn">{t.name}</span>
              </button>
            {/each}
          </div>
        </div>
        <SettingRow title="Màu của bạn" desc="Cả bảng màu được dựng từ một màu gốc." group>
          <span class="seeds">
            {#each SEEDS as s (s)}
              <button type="button" class="seed" class:on={settings.theme === 'custom' && settings.customSeed === s} style:--c={s} aria-pressed={settings.theme === 'custom' && settings.customSeed === s} aria-label="Màu {s}" title={s} onclick={() => set({ theme: 'custom', customSeed: s })}></button>
            {/each}
            <input type="color" title="Chọn màu khác" aria-label="Chọn màu khác" value={settings.customSeed} oninput={(e) => set({ theme: 'custom', customSeed: e.currentTarget.value })} />
          </span>
        </SettingRow>
        <SettingRow title="Chế độ" group>
          <Segmented label="Chế độ" value={settings.mode} options={MODES} onchange={(mode) => set({ mode })} />
        </SettingRow>
        <div class="block">
          <div class="head">
            <span><span class="name">Chỉnh từng màu</span><p class="muted small">Màu tự chỉnh chỉ áp dụng cho chế độ {look === 'dark' ? 'tối' : 'sáng'}.</p></span>
            {#if lastOverrides && lastOverridesLook === look}
              <button type="button" class="btn primary" onclick={undoResetTokens}>Hoàn tác</button>
            {:else}
              <button type="button" class="btn" disabled={!Object.keys(settings.tokenOverrides[look]).length} onclick={resetTokens}>Về mặc định</button>
            {/if}
          </div>
          <div class="colors">
            {#each TOKEN_EDITS as tk (tk.name)}
              <label class="color"><input type="color" value={currentToken(tk.name)} oninput={(e) => setToken(tk.name, e.currentTarget.value)} />{tk.label}</label>
            {/each}
          </div>
        </div>
        <details>
          <summary><span class="name">CSS riêng</span><Icon name="ui-down" /></summary>
          <div class="css">
            <textarea rows="6" spellcheck="false" aria-label="CSS riêng" placeholder={':root { --radius: 12px; }\n.bubble { font-size: 18px; }'} value={settings.customCss}
              onchange={(e) => set({ customCss: e.currentTarget.value })}></textarea>
            <p class="muted small">Áp dụng cho cả app chính và bong bóng của Tiểu Mai.<br />Độ bo góc: <span class="var">--radius</span>.<br />Biến màu: {#each COLOR_VARS as v, i (v)}<span class="var">{v}</span>{i < COLOR_VARS.length - 1 ? ', ' : '.'}{/each}<br />Màu phân loại: {#each HUE_VARS as v, i (v)}<span class="var">{v}</span>{i < HUE_VARS.length - 1 ? ', ' : '.'}{/each}</p>
          </div>
        </details>
      </div>

      <h2 class="section-title" id="panel"><Icon name="pet-show-character" hue="teal" /> Bảng gợi ý</h2>
      <div class="card rows">
        <SettingRow title="Hiện bảng gợi ý trên màn hình">
          <Switch checked={settings.petEnabled} onchange={(on) => set({ petEnabled: on })} /></SettingRow>
        <!-- The skin lives on the panel: without the panel the switch is disabled and keeps its value. -->
        <SettingRow title="Skin" desc="Tắt thì bảng gợi ý chỉ còn khung chữ trơn." off={!settings.petEnabled}>
          <Switch checked={settings.petSkinOn} disabled={!settings.petEnabled} onchange={(on) => set({ petSkinOn: on })} /></SettingRow>
        <SettingRow title="Kiểu skin" desc="Trang trí quanh khung chữ." off={!skinOn} group>
          <Select label="Kiểu skin" value={settings.petSkin} disabled={!skinOn} options={PET_SKINS.map((k) => ({ value: k.id, label: k.label }))} onchange={(v) => set({ petSkin: v })} /></SettingRow>
        <SettingRow title="Cỡ khung chữ" desc="Cũng chỉnh được bằng cách kéo góc dưới của khung chữ.">
          <b class="value">{Math.round(settings.bubbleScale * 100)}%</b>
          <Range min={BUBBLE_ZOOM.min} max={BUBBLE_ZOOM.max} step={BUBBLE_ZOOM.step} value={settings.bubbleScale} oninput={(v) => set({ bubbleScale: clampZoom(v) })} /></SettingRow>
        <SettingRow title="Mỗi từ hiện trong">
          <b class="value">{settings.wordSec} giây</b>
          <Range min={8} max={60} value={settings.wordSec} oninput={(v) => set({ wordSec: v })} /></SettingRow>
        <SettingRow title="Hiện chữ trước, nghĩa sau" desc="Với từ đã gặp, để tự đoán nghĩa.">
          <Switch checked={settings.guessFirst} onchange={(on) => set({ guessFirst: on })} /></SettingRow>
        <SettingRow title="Chờ trước khi hiện nghĩa" off={!settings.guessFirst}>
          <b class="value">{settings.revealSec.toLocaleString('vi-VN')} giây</b>
          <Range min={REVEAL_SEC.min} max={REVEAL_SEC.max} step={REVEAL_SEC.step} value={settings.revealSec} disabled={!settings.guessFirst} oninput={(v) => set({ revealSec: v })} /></SettingRow>
        <SettingRow title="Hiện âm Hán Việt">
          <Switch checked={settings.showHanviet} onchange={(on) => set({ showHanviet: on })} /></SettingRow>
        <SettingRow title="Hiện câu ví dụ trong bong bóng">
          <Switch checked={settings.showExample} onchange={(on) => set({ showExample: on })} /></SettingRow>
        <SettingRow title="Ẩn khi có ứng dụng toàn màn hình" desc="Xem phim, chơi game, trình chiếu.">
          <Switch checked={settings.hideOnFullscreen} onchange={(on) => set({ hideOnFullscreen: on })} /></SettingRow>
        <SettingRow title="Ngủ khi máy rảnh" group>
          <Select label="Ngủ khi máy rảnh" value={settings.idlePauseMin} options={[0, 1, 3, 5, 10, 30].map((m) => ({ value: m, label: m ? `${m} phút` : 'Không bao giờ' }))} onchange={(v) => set({ idlePauseMin: v })} /></SettingRow>
        <SettingRow title="Giờ yên lặng">
          <Switch checked={settings.quietEnabled} onchange={(on) => set({ quietEnabled: on })} /></SettingRow>
        <SettingRow title="Từ giờ nào đến giờ nào" off={!settings.quietEnabled} group>
          <input type="time" aria-label="Yên lặng từ" disabled={!settings.quietEnabled} value={settings.quietFrom} onchange={(e) => set({ quietFrom: e.currentTarget.value })} /><span>đến</span>
          <input type="time" aria-label="Yên lặng đến" disabled={!settings.quietEnabled} value={settings.quietTo} onchange={(e) => set({ quietTo: e.currentTarget.value })} /></SettingRow>
        <p class="note muted small">Chọn chủ đề và cấp HSK để Tiểu Mai nhắc ở trang <a href="#/topics">Chủ đề</a> (nút <Icon name="bell" label="chuông" />).</p>
      </div>

      <h2 class="section-title" id="hsk"><Icon name="course" hue={HSK_HUE} /> Khoá học HSK</h2>
      <div class="card rows">
        <SettingRow title="Đang mở" desc={hskLoading ? `Đang tải HSK ${hskLoading}…` : 'Từ của các cấp cao hơn tạm ẩn ở mọi trang.'} group>
          <Segmented label="Đang mở" value={settings.hskOpen} busy={!!hskLoading} options={OPEN_LEVELS} onchange={openHsk} /></SettingRow>
        <SettingRow title="Bộ từ" desc="Bảng gợi ý và các khoá HSK dùng bản đang chọn." group>
          <Segmented label="Bộ từ" value={settings.hskEdition} options={EDITIONS} onchange={(e) => set({ hskEdition: e })} /></SettingRow>
        {#if hskFailed}<p class="note small bad">Không mở khoá được.<br />Thử lại sau.</p>{/if}
        <p class="note muted small">
          Bản 2025: danh sách chính, theo đề cương của kỳ thi HSK mới.<br />
          Bản 2021: dành cho người học theo giáo trình cũ.<br />
          Ôn tập, sổ tay và tra cứu giữ từ của cả hai bản.<br />
          Từ trong chủ đề vẫn hiện đủ, kể cả từ thuộc cấp đang khoá.<br />
          Tiến độ ôn tập vẫn được giữ khi khoá một cấp.
        </p>
      </div>

      <h2 class="section-title" id="voice"><Icon name="speaker" hue={HUE_OF.listen} /> Giọng đọc</h2>
      <div class="card rows">
        <SettingRow title="Nguồn" desc="App không kèm sẵn giọng đọc." group>
          <Segmented label="Nguồn" value={settings.speech.provider} options={PROVIDERS} onchange={(provider) => setSpeech({ provider })} /></SettingRow>

        {#snippet installHint(missing: string)}
          <p class="note small">
            {missing}<br />
            Windows: <b>Cài đặt → Thời gian & ngôn ngữ → Giọng nói → Thêm giọng nói</b>, chọn “Chinese (Simplified, China)” (giọng nữ Huihui, giọng nam Kangkang).<br />
            macOS: <b>Cài đặt hệ thống → Trợ năng → Nội dung được đọc</b>.<br />
            Cài xong thì mở lại trang này.
          </p>
        {/snippet}
        {#snippet testButton(slot: VoiceSlot, label: string)}
          <button type="button" class="btn" disabled={!!testingSlot} aria-label="Thử {label.toLowerCase()}" onclick={() => test(slot)}>
            <Icon name="play" />
            <span class="labels" data-wide="Đang phát…"><span>{testingSlot === slot ? 'Đang phát…' : 'Thử'}</span></span>
          </button>
        {/snippet}
        {#if settings.speech.provider === 'system'}
          {#if voices.length}
            {#each SLOTS as { slot, label, gender } (slot)}
              <SettingRow title={label} group>
                <Select {label} value={settings.speech.voices[slot] ?? ''} options={[{ value: '', label: 'Tự chọn' }, ...voices.map((v) => ({ value: v.id, label: v.label }))]} onchange={(v) => setVoice(slot, v)} />
                {@render testButton(slot, label)}</SettingRow>
              {#if !settings.speech.voices[slot] && !autoVoice(voices, slot)}
                {@render installHint(`Máy chưa có giọng ${gender} tiếng Trung, đang đọc bằng ${voices[0].name}.`)}
              {/if}
            {/each}
          {:else}
            {@render installHint('Máy chưa có giọng tiếng Trung.')}
          {/if}
        {:else if settings.speech.provider === 'http'}
          <SettingRow title="Kiểu API" group>
            <Segmented label="Kiểu API" value={settings.speech.http.preset} options={PRESETS} onchange={(preset) => setHttp({ preset })} /></SettingRow>
          {#if settings.speech.http.preset !== 'azure'}
            <SettingRow title="URL"><input class="wide" type="url" value={settings.speech.http.url} onchange={(e) => setHttp({ url: e.currentTarget.value })} /></SettingRow>
          {:else}
            <SettingRow title="Region"><input class="wide" type="text" placeholder="eastasia" value={settings.speech.http.region} onchange={(e) => setHttp({ region: e.currentTarget.value })} /></SettingRow>
          {/if}
          {#if settings.speech.http.preset === 'openai'}
            <SettingRow title="Model"><input class="wide" type="text" value={settings.speech.http.model} onchange={(e) => setHttp({ model: e.currentTarget.value })} /></SettingRow>
          {/if}
          {#if settings.speech.http.preset !== 'custom'}
            <SettingRow title="API key" desc="Chỉ lưu trên máy này."><input class="wide" type="password" value={settings.speech.http.apiKey} onchange={(e) => setHttp({ apiKey: e.currentTarget.value })} /></SettingRow>
          {/if}
          {#each SLOTS as { slot, label, azure, kokoro } (slot)}
            <SettingRow title={label} group>
              <input type="text" aria-label={label} placeholder={settings.speech.http.preset === 'azure' ? azure : kokoro} value={settings.speech.voices[slot]} onchange={(e) => setVoice(slot, e.currentTarget.value)} />
              {@render testButton(slot, label)}</SettingRow>
          {/each}
          <p class="note muted small">
            {#if settings.speech.http.preset === 'custom'}URL dạng GET trả về file âm thanh; dùng {'{text}'} và {'{voice}'} làm chỗ điền.
            {:else if settings.speech.http.preset === 'openai'}Chạy giọng offline trên máy: ví dụ server Kokoro-FastAPI ở http://localhost:8880/v1/audio/speech (giọng zf_xiaoyi, zm_yunjian…).
            {:else}Dùng key của dịch vụ Azure AI Speech của bạn.{/if}
          </p>
        {:else if settings.speech.provider === 'pack'}
          <SettingRow title="Thư mục gói giọng" desc={settings.speech.packDir || 'Chưa chọn'} group>
            <button type="button" class="btn" onclick={pickPack}><Icon name="folder" /> Chọn thư mục…</button></SettingRow>
          {#if packMsg}<p class="note small">{packMsg}</p>{/if}
          {#each SLOTS as { slot, label } (slot)}
            <SettingRow title={label} group>{@render testButton(slot, label)}</SettingRow>
          {/each}
          <p class="note muted small">Gói giọng là thư mục có manifest.json và các file MP3 đặt tên theo chữ Hán.<br />Có thể tự tạo bằng tools/voicepack (sherpa-onnx + Kokoro, giấy phép Apache-2.0).</p>
        {/if}

        {#if settings.speech.provider !== 'none'}
          <SettingRow title="Giọng mặc định" group>
            <Segmented label="Giọng mặc định" value={settings.speech.slot} options={DEFAULT_VOICE} onchange={(slot) => setSpeech({ slot })} /></SettingRow>
          <SettingRow title="Tốc độ">
            <b class="value">{settings.speech.rate.toFixed(2)}×</b>
            <Range min={0.6} max={1.3} step={0.05} value={settings.speech.rate} oninput={(v) => setSpeech({ rate: v })} /></SettingRow>
          <SettingRow title="Tiểu Mai tự đọc mỗi từ mới">
            <Switch checked={settings.speech.autoplayInPet} onchange={(on) => setSpeech({ autoplayInPet: on })} /></SettingRow>
          {#if speechMsg}<p class="note small">{speechMsg}</p>{/if}
        {/if}
      </div>

      <h2 class="section-title" id="startup"><Icon name="play" hue="green" /> Khởi động</h2>
      <div class="card rows">
        <SettingRow title="Mở Tiểu Mai cùng máy tính" desc="Chỉ hiện bảng gợi ý, không mở cửa sổ chính.">
          <Switch checked={autostart} onchange={(on) => toggleAutostart(on)} /></SettingRow>
        {#if autostartErr}<p class="note small bad">Không đổi được cài đặt khởi động cùng hệ thống.<br />Kiểm tra quyền ứng dụng rồi thử lại.</p>{/if}
        <p class="note muted small">Đóng cửa sổ này thì Tiểu Mai vẫn chạy ngầm ở khay hệ thống.<br />Muốn thoát hẳn: chuột phải icon ở khay → Thoát.</p>
      </div>

      <h2 class="section-title" id="shortcuts"><Icon name="ui-split" hue="blue" /> Phím tắt</h2>
      <dl class="card rows keys">
        {#each SHORTCUTS as [what, key] (what)}<div><dt>{what}</dt><dd>{#each key.split(' + ') as k, i (i)}<kbd>{k}</kbd>{/each}</dd></div>{/each}
      </dl>
      <h3 class="keys-sub">Trong bài luyện</h3>
      <dl class="card rows keys">
        {#each STUDY_SHORTCUTS as [what, key] (what)}<div><dt>{what}</dt><dd>{#each key.split(' + ') as k, i (i)}<kbd>{k}</kbd>{/each}</dd></div>{/each}
      </dl>
    </div>

    <aside class="settings-aside">
      <nav class="card list toc" aria-label="Mục lục cài đặt">
        {#each SECTIONS as s (s.id)}
          <button type="button" class="line toc-item" class:active={activeSection === s.id} aria-current={activeSection === s.id ? 'location' : undefined} onclick={() => scrollToSection(s.id)}>
            <Icon name={s.icon} hue={s.hue} />
            <span>{s.label}</span>
          </button>
        {/each}
      </nav>

      <div class="card specimen">
        <div class="sp-head">
          <span class="name">Xem trước chủ đề</span>
          <span class="small muted">{theme.current.name}</span>
        </div>
        <div class="specimen-box" data-has-pinyin>
          <div class="sp-word">
            <span class="han sp-hz">你好</span>
            <span class="sp-py"><Pinyin text="nǐ hǎo" syllables={SPECIMEN_WORD_SYL} /></span>
          </div>
          <div class="sp-vi">xin chào</div>
          <div class="sp-tones"><Pinyin text="mā má mǎ mà ma" syllables={SPECIMEN_TONES} /></div>
          <div class="sp-foot">
            <span class="sp-pill primary">Ôn tập</span>
            <span class="sp-pill soft">{look === 'dark' ? 'Nền tối' : 'Nền sáng'}</span>
            <span class="sp-accent" aria-hidden="true"></span>
          </div>
        </div>
      </div>
    </aside>
  </div>
</div>

<style>
  .settings-split { margin-top: var(--s6); }
  .settings-main { min-width: 0; }
  .settings-main > .first { margin-top: 0; }
  .settings-aside { position: sticky; top: var(--s6); display: flex; flex-direction: column; gap: var(--s4); min-width: 0; }
  @container page (width < 880px) {
    .settings-split.phi-split { grid-template-columns: minmax(0, 1fr); gap: 0; }
    .settings-aside { display: none; }
  }

  .toc { display: flex; flex-direction: column; gap: var(--s1); }
  .toc-item {
    display: flex; align-items: center; gap: var(--s2); width: 100%; height: var(--control);
    padding: 0 var(--s3); border: 0; border-radius: var(--r-control);
    background: transparent; color: var(--text-2); font-size: var(--fs-sm); line-height: var(--lh-sm); font-weight: var(--fw-strong); text-align: left;
    transition: background var(--fade) var(--ease-out), color var(--fade) var(--ease-out);
  }
  .toc-item:hover { background: color-mix(in srgb, var(--primary) 8%, transparent); color: var(--text); }
  .toc-item.active { background: var(--primary-soft); color: var(--primary-ink); }

  .specimen { display: flex; flex-direction: column; gap: var(--s3); }
  .sp-head { display: flex; align-items: center; justify-content: space-between; gap: var(--s2); min-height: var(--lh-sm); }
  .specimen-box {
    display: flex; flex-direction: column; gap: var(--s2); padding: var(--s4);
    border-radius: var(--r-control); background: var(--bubble-bg); color: var(--bubble-text);
    box-shadow: inset 0 0 0 2px var(--bubble-border);
  }
  .sp-word { display: flex; align-items: center; gap: var(--s2); flex-wrap: wrap; }
  .sp-hz { font-size: var(--fs-xl); line-height: var(--lh-xl); }
  .sp-py { font-size: var(--fs-md); line-height: var(--lh-md); }
  .sp-vi { font-size: var(--fs-sm); line-height: var(--lh-sm); font-weight: var(--fw-strong); color: var(--bubble-text); }
  .sp-tones { font-size: var(--fs-sm); line-height: var(--lh-sm); letter-spacing: .04em; }
  .sp-foot { display: flex; align-items: center; gap: var(--s2); margin-top: var(--s1); }
  .sp-pill { display: inline-flex; align-items: center; height: var(--part); padding: 0 var(--s3); border-radius: var(--r-part); font-size: var(--fs-xs); line-height: var(--lh-xs); font-weight: var(--fw-strong); }
  .sp-pill.primary { background: var(--primary); color: var(--on-primary); }
  .sp-pill.soft { background: var(--primary-soft); color: var(--primary-ink); }
  .sp-accent { margin-left: auto; width: 20px; height: 20px; border-radius: 50%; background: var(--accent); box-shadow: inset 0 0 0 1px var(--border); }

  /* A card of rows: the rows bring the padding, and a hairline runs between them. */
  .rows { padding: var(--s2) 0; margin: 0; }
  .rows > :global(* + *) { box-shadow: inset 0 1px 0 var(--border); }
  .block { padding: var(--s3) var(--s5); }
  .page .note { padding: var(--s3) var(--s5); text-wrap: pretty; }
  .name { font-weight: var(--fw-strong); }
  .value { min-width: 64px; text-align: right; font-variant-numeric: tabular-nums; }
  input[type='text'], input[type='time'] { width: 160px; }
  input.wide { width: 320px; max-width: 100%; }
  @container page (width < 480px) {
    input[type='time'] { width: 120px; }
  }

  /* Each swatch brings 4 px of its own: out by 4, so the previews, not their rings, line up with the rows below. */
  .themes { display: grid; grid-template-columns: repeat(3, minmax(0, 1fr)); gap: var(--s1); margin: calc(-1 * var(--s1)); }
  @container page (width < 460px) { .themes { grid-template-columns: repeat(2, minmax(0, 1fr)); } }
  /* Selected: a ring of its own in the page's ink, 4 px clear of the preview all round. */
  .theme { display: flex; flex-direction: column; padding: var(--s1); border: 0; border-radius: var(--r-control); background: transparent; transition: background var(--fade) var(--ease-out); }
  .theme:hover { background: color-mix(in srgb, var(--primary) 8%, transparent); }
  .theme.on { box-shadow: inset 0 0 0 2px var(--primary-fill); }
  .pv { display: block; height: 64px; padding: 12px 12px 0; border-radius: var(--r-part); box-shadow: inset 0 0 0 1px var(--border); overflow: hidden; }
  .sheet { display: flex; flex-direction: column; gap: 4px; height: 100%; padding: 8px; border: 1px solid; border-bottom: 0; border-radius: 8px 8px 0 0; }
  .sheet i { display: block; height: 4px; border-radius: 2px; }
  .sheet i:first-child { width: 24px; height: 12px; border-radius: 4px; }
  .sheet i:nth-child(2) { width: 80%; }
  .sheet i:last-child { width: 50%; }
  .tn { padding: var(--s2) 0 var(--s1); font-size: var(--fs-sm); line-height: var(--lh-sm); font-weight: var(--fw-strong); text-align: center; white-space: nowrap; }

  .seeds { display: flex; flex-wrap: wrap; align-items: center; gap: var(--s2); }
  .seed { width: var(--part); height: var(--part); padding: 0; border: 0; border-radius: 50%; background: var(--c); box-shadow: inset 0 0 0 1px color-mix(in srgb, var(--text) 16%, transparent); transition: transform var(--quick) var(--ease-spring); }
  .seed:hover { transform: scale(1.08); }
  .seed.on { box-shadow: 0 0 0 2px var(--surface), 0 0 0 4px var(--c); }
  input[type='color'] { appearance: none; flex: none; width: var(--part); height: var(--part); padding: 0; border: 0; border-radius: 50%; background: none; cursor: pointer; overflow: hidden; }
  input[type='color']::-webkit-color-swatch-wrapper { padding: 0; }
  input[type='color']::-webkit-color-swatch { border: 0; border-radius: 50%; box-shadow: inset 0 0 0 1px color-mix(in srgb, var(--text) 24%, transparent); }
  /* The free picker among the ready colours: a ring of all hues round the current one. */
  .seeds input[type='color'] { padding: 4px; background: conic-gradient(from 0deg, #e5484d, #f5a524, #46a758, #12a594, #3e8bff, #8e4ec6, #e93d82, #e5484d); }
  .head { display: flex; align-items: center; justify-content: space-between; gap: var(--s4); min-height: var(--control); }
  .head > span { min-width: 0; }
  .colors { display: grid; grid-template-columns: repeat(2, minmax(0, 1fr)); gap: var(--s3); margin-top: var(--s3); }
  @container page (width < 440px) { .colors { grid-template-columns: minmax(0, 1fr); } }
  .color { display: flex; align-items: center; gap: var(--s3); cursor: pointer; }

  summary { display: flex; align-items: center; justify-content: space-between; min-height: 52px; padding: 0 var(--s5); list-style: none; cursor: pointer; color: var(--text); }
  summary::-webkit-details-marker { display: none; }
  summary:focus-visible { outline-offset: -4px; border-radius: var(--r-control); }
  summary :global(.icon) { color: var(--text-2); transition: transform var(--move) var(--ease-move); }
  details[open] summary :global(.icon) { transform: scaleY(-1); }
  .css { padding: 0 var(--s5) var(--s3); }
  textarea { font-family: Consolas, 'DejaVu Sans Mono', monospace; font-size: var(--fs-sm); margin-bottom: var(--s2); }
  /* A variable name never breaks at its hyphens. */
  .var { white-space: nowrap; }

  .keys-sub { margin: var(--s5) 0 var(--s2); font-size: var(--fs-sm); line-height: var(--lh-sm); font-weight: var(--fw-strong); color: var(--text-2); }
  .keys > div { display: flex; flex-wrap: wrap; align-items: center; justify-content: space-between; gap: var(--s2) var(--s4); min-height: 44px; padding: var(--s1) var(--s5); }
  .keys dt { min-width: 0; }
  .keys dd { display: flex; flex-wrap: wrap; gap: var(--s1); margin: 0; }
  kbd { display: inline-grid; place-items: center; min-width: 24px; height: 24px; padding: 0 var(--s2); border-radius: 8px; background: var(--surface-2); box-shadow: inset 0 0 0 1px var(--border); font: inherit; font-size: var(--fs-xs); line-height: var(--lh-xs); font-weight: var(--fw-strong); color: var(--text-2); }
</style>
