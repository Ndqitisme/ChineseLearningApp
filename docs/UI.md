# Giao diện: số đo, màu, chiều sâu và chuyển động

Mọi thay đổi giao diện theo trang này; lý do chọn hướng ghi ở `DESIGN.md`. `tools/ui/audit.js` đo lại các luật đo được, kịch bản e2e `layout-audit` chạy nó trên mọi trang.

## 1. Cửa sổ chính

- Cửa sổ mặc định `1232 × 760` (tỷ lệ $\approx 1,621 \approx \varphi$), tối thiểu `860 × 600`.
- Khung cửa sổ gồm thanh tiêu đề 40 px, thanh bên 208 px (thu gọn: 56 px) và vùng làm việc.
- Vùng làm việc có một hoặc hai khung. Mỗi khung có hàng thẻ 48 px và một trang.
- Chia hai khung mặc định theo tỷ lệ vàng `0,618 / 0,382`; thanh chia hít nam châm vào 3 mốc `0,618`, `0,5`, `0,382`.
- Tối đa 8 thẻ. Thẻ nằm sau vẫn giữ nguyên trang: bài đang làm dở, ô tìm, vị trí cuộn.
- Khung hẹp nhất 360 px. Cửa sổ không đủ chỗ cho hai khung thì chỉ hiện khung đang dùng.
- Cửa sổ dưới 1160 px mà có hai khung thì thanh bên tự thu gọn.
- Phím tắt một phím (1–4, Enter, Space) chỉ tới trang ở khung đang dùng: trang kiểm `getPage().keys`.
- Các khung, thẻ và độ rộng lưu ở `localStorage`, khoá `workspace`.

Logic thuần nằm ở `src/main/workspace.svelte.ts` và `src/main/routes.ts`; phần ghép với cửa sổ ở `src/main/App.svelte`.

## 2. Khoảng cách và tỷ lệ vàng

Biến ở `src/lib/ui/tokens.css`.

| Chỗ | Số đo |
|---|---|
| Lưới | bội của 4 px (`--s1: 4` … `--s8: 32`, `--s10: 40`, `--s12: 48`) |
| Bề rộng trang tối đa | `--page-max: 1120 px`; đọc/danh sách `.page.reading`: `760 px`; luyện tập tập trung `.page.focus`: `692 px` |
| Chia hai cột tỷ lệ vàng (`.phi-split`) | `--phi-major: 1.618fr` / `--phi-minor: 1fr`, khe `20 px` (`--s5`); biến thể `.stretch`, `.flip`; xếp 1 cột dưới `760 px` |
| Giữa hai khung, từ khung tới mép cửa sổ | 8 px |
| Lề trang | trên 24 px, phải 12 px (trừ thanh cuộn 12 px), đáy 40 px, trái 24 px; khung dưới 600 px: 16 / 4 / 24 / 16 px |
| Trong thẻ nội dung | 20 px; khung dưới 600 px: 16 px |
| Giữa các thẻ nội dung | 12 px |
| Giữa các nút | 8 px |
| Giữa hai mục | 40 px trên tiêu đề (`--s10`), 12 px dưới (`--s3`); khung dưới 600 px: 24 px trên |
| Nút, ô nhập, ô chọn | cao 36 px (`--control`); nút hành động chính `.btn.lg`: cao 44 px (`--control-lg`); phần bên trong cao 28 px (`--part`) |
| Icon | 20 px; trong câu 16 px; cạnh tiêu đề trang 28 px |

- Viền là bóng chìm 1 px (`box-shadow: inset`), không phải `border`, nên lề đo được đúng bằng lề đặt.
- Thanh cuộn luôn chiếm 12 px, lề phải của trang trừ đi đúng 12 px đó: trang ngắn và trang dài có cùng lề.
- Lưới đặt theo số cột, không dùng `auto-fill`: hàng cuối luôn đầy, hoặc còn một thẻ thì thẻ đó chiếm cả hàng.
- Nội dung hiện ra sau (đáp án, nút Tiếp) có chỗ sẵn từ đầu, nên không gì bị đẩy đi; nút đổi nhãn khi đang chạy dùng `.labels` + `data-wide` để giữ nguyên bề rộng.
- Cài đặt: tên ở trái, điều khiển ở mép phải (`src/main/components/SettingRow.svelte`).
- Bố cục đổi theo bề rộng của khung (`@container page`), không theo bề rộng cửa sổ.

## 3. Góc bo

- Góc trong = góc ngoài − khoảng cách giữa hai mép, để hai cung chung một tâm: 20 → 12 (cách 8) → 8 (cách thêm 4).
- Khoảng cách lớn tới mức góc trong còn dưới 8 px thì hai góc không còn đi thành cặp; phần tử trong dùng góc của chính nó (12 px).
- Người dùng đổi `--radius` trong CSS riêng thì các góc còn lại đổi theo.

## 4. Chữ

Sáu bậc cỡ chữ và chiều cao dòng (mọi chiều cao dòng là bội của 4 px, tỉ lệ từ 1,375 ở cỡ tiêu đề để chữ hoa tiếng Việt có dấu không chạm dòng):

| Biến | Cỡ / chiều cao dòng | Dùng cho |
|---|---|---|
| `--fs-xs` / `--lh-xs` | 12 / 16 px | Nhãn nhỏ, chip, chú thích phụ |
| `--fs-sm` / `--lh-sm` | 14 / 20 px | Chữ giao diện mặc định, nút, ô nhập |
| `--fs-md` / `--lh-md` | 16 / 24 px | Câu dẫn `.lead`, tiêu đề thẻ `.title`, nút `.btn.lg` |
| `--fs-lg` / `--lh-lg` | 20 / 28 px | `h2`, `.section-title`, `h1` trên khung dưới 600 px |
| `--fs-xl` / `--lh-xl` | 28 / 40 px | Tiêu đề trang `h1` |
| `--fs-2xl` / `--lh-2xl` | 32 / 44 px | Tiêu đề chính `h1.hero-title` ở khung từ 760 px |

Ba độ đậm: `--fw-body: 500` (nội dung mặc định), `--fw-strong: 700` (nhấn, nút, nhãn), `--fw-display: 800` (tiêu đề). Chữ Hán (`.han`) dùng `font-weight: normal`, chiều cao dòng vẫn là bội của 4.

## 5. Màu và chiều sâu

- Theme là bộ token (`src/lib/theme/themes.ts`). Theme thứ sáu dựng cả bảng màu từ một màu người dùng chọn (`paletteFrom` trong `palette.ts`, trộn trong OKLCH).
- Ở cả 5 theme tối và theme tuỳ chọn, lớp càng nổi càng sáng: `--bg-2 < --bg < --surface < --surface-2`.
- `resolveLook` (`roles.ts`) tính các màu còn lại từ theme và màu người dùng chỉnh:
  - `--primary-ink`: màu chính khi làm chữ, 4,5:1.
  - `--primary-fill`: màu chính khi làm mảng (công tắc, thanh tiến độ), 3:1.
  - `--primary-soft`: nền nhạt của màu chính.
  - `--field`: viền ô nhập và công tắc đang tắt, 3:1.
- Chữ được kéo về 4,5:1 trên mọi mặt nền của theme, kể cả khi người dùng chọn nền khác. `palette.test.ts` kiểm với nhiều màu gốc.
- Component chỉ dùng token, không viết màu cứng.
- Trạng thái không chỉ dựa vào màu: đúng, sai có dấu; đang bật có vòng viền.

Bốn bậc chiều sâu, tách riêng cho nền sáng và nền tối (`:root[data-theme='dark']`), luôn giữ `inset 0 0 0 1px var(--border)` để không đổi số đo lề:

| Bậc | Token | Dùng cho | Nền sáng | Nền tối |
|---|---|---|---|---|
| 0 | `--bg-2` → `--bg` | Khung cửa sổ, thanh bên → sân khấu trang | Khác sắc nền, không bóng | Khác độ sáng (`bg-2 < bg`), không bóng |
| 1 | `--elev-1` | Thẻ tĩnh (`.card`, `.empty`) | Viền 1 px + vệt sáng đỉnh + bóng hai lớp sát và rộng | Viền 1 px + vệt sáng đỉnh 6 %, không bóng đen mờ |
| 2 | `--elev-2` | Thẻ trọng tâm (`.card.hero-surface`), thẻ đang rê | Viền 1 px + vệt sáng đỉnh + bóng hai lớp rõ hơn | Viền 1 px + vệt sáng đỉnh 9 % + bóng gọn |
| 3 | `--lift` | Menu nổi, danh sách `Select`, tooltip `HoverPinyin`, thẻ kéo | Bóng sâu tách khỏi mặt trang (ghép với viền 1 px) | Bóng đậm tách khỏi mặt trang (ghép với viền 1 px) |

## 6. Chuyển động

| Biến | Giá trị | Dùng cho |
|---|---|---|
| `--press` | 90 ms | Phản hồi nhấn nút, thẻ, công tắc |
| `--fade` | 150 ms | Đổi màu, hiện mờ, tooltip `HoverPinyin` |
| `--quick` | 220 ms | Mở/đóng menu và `Select`, dấu tích bật vào, rung ngang khi sai |
| `--move` | 320 ms | Đổi chỗ, trượt pill, trượt núm công tắc, mở trang |
| `--ease-out` | `cubic-bezier(0.16, 1, 0.3, 1)` | Phần tử vào và đổi trạng thái mượt (`--ease-in` là bí danh trỏ tới đây) |
| `--ease-move` | `cubic-bezier(0.32, 0.72, 0, 1)` | Phần tử trượt từ chỗ này sang chỗ kia |
| `--ease-spring` | `linear(...)` qua `@supports` (dự phòng `cubic-bezier(0.34, 1.32, 0.64, 1)`) | Núm `Switch`, thanh trượt `Segmented`, dấu tích `pop-in` |

- Chỉ chạy `transform` và `opacity` (cùng màu nền), để không khung hình nào phải tính lại bố cục.
- Nhịp dùng chung ở `src/main/app.css`: `.enter` (vào trang), `.stagger` (danh sách vào lần lượt tối đa 6 bước × 36 ms = 216 ms), `.skeleton` (khung chờ sau 300 ms), `@keyframes pop-in`, `nudge`, `pulse-dot`.
- Đổi bố cục (chia khung, thu gọn thanh bên) qua `morph` trong `src/main/motion.ts`: đặt bố cục mới một lần, rồi trượt từng khung từ chỗ cũ sang.
- Không dùng View Transitions: trên WebKitGTK 2.52 vẽ bằng phần mềm, cửa sổ đen sau khi chuyển (đã đo, kể cả với trang không đổi gì).
- Giảm chuyển động của hệ điều hành (`prefers-reduced-motion: reduce`) đặt thời lượng về `0.01ms !important` và lặp 1 lần để tắt hiệu ứng mà không làm treo sự kiện `animationend`.

## 7. Cửa sổ trợ lý

- Bong bóng là mặt phẳng màu `--bubble-bg`, vòng viền 2 px `--bubble-border`, rộng 264 px, lề 16 px. Đuôi cùng màu, đáy đuôi che vòng viền.
- Đuôi bắt đầu dưới cung góc trên ít nhất `--radius` + 12 px.
- Bong bóng có lớp riêng từ lúc nghỉ (`will-change: transform`), để chữ không đổi kiểu khử răng cưa. Lúc bật lên không phóng quá 1.
- Viền hoa lá (id `leaf`):
  - Một luống hoa lá thấp dọc đáy bong bóng: celandine, bồ công anh, empodium, sorrel.
  - Dừa cạn và cành lá mọc men lên hai góc dưới.
  - Lớp hoa lá nằm sau bong bóng: phần chạm mép bong bóng bị bong bóng che.
  - Mỗi cây nhận chuột trên phần nhìn thấy của nó (khung bao đường bao trong `meadow.json`); các khung này được báo thêm vào vùng nhận chuột, ngoài đó chuột vẫn xuyên qua cửa sổ.
  - Bấm vào hoa lá: sang từ tiếp theo, như bấm vào nhân vật Trợ lý; nhấn rồi kéo: kéo bảng; chuột phải: menu.
  - Rê chuột qua: cây dưới chuột bị gạt theo hướng chuột đi, mạnh theo tốc độ ngang của chuột, rồi về chậm.
- Hình của Viền hoa lá:
  - Render bằng Blender từ mô hình CC0 của Poly Haven (`tools/skins/meadow/`), ghim sha256, thành atlas `src/pet/frames/meadow@1x.png`, `@2x`, `@3x`.
  - Render ở 6 lần cỡ hiển thị rồi lọc xuống từng cỡ, để nét ở mọi tỉ lệ màn hình.
  - Giữ màu tự nhiên của cây, không pha theo theme.
  - App chọn atlas theo `devicePixelRatio` (làm tròn lên, từ 1 đến 3) và chọn lại khi cửa sổ sang màn hình khác.
  - `meadow.json` ghi lề cửa sổ (trên, hai bên, dưới) và từng hình: góc neo, vị trí, cỡ, điểm gốc, ô trong atlas, mức lay, đường bao phần nhìn thấy.
  - Cửa sổ rộng 264 px cộng hai lề bên, cao bằng bong bóng cộng lề trên và dưới.
  - Bộ dựng đẩy cây sát mép cửa sổ vào trong và giới hạn mức lay của từng hình, để không hình nào bị mép cửa sổ cắt kể cả khi ngả hết mức; `meadow.test.ts` kiểm điều đó trên đường bao.
- Hoa lá lay (`src/pet/frames/sway.ts`):
  - Chậm và mượt: mỗi hình là một lò xo khoảng 0,45 Hz, tắt dần 0,7; ngả một nhịp rồi về, không lắc qua lại.
  - Gió đến theo đợt khi đổi từ và khi rê chuột vào bảng, lên xuống mượt (sin²), trôi từ trái sang phải; hình đứng yên sau vài giây.
  - Hình nghiêng bằng phép xô (skew) quanh điểm gốc, không xoay: gốc đứng yên, ngọn ngả.
  - Mức lay của từng hình nhân với góc của lò xo (tối đa ±25°, `SWAY_MAX`): hoa lay nhiều, lá thấp ít.
  - Kéo bảng: hoa lá ngả ngược hướng kéo suốt lúc cửa sổ di chuyển (lực cản gió theo vận tốc: kéo đều 600 px/s nghiêng khoảng 20°), cộng thêm cú hích quán tính lúc bắt đầu và dừng; lực bão hoà mềm ở 22°.
  - Vị trí cửa sổ lúc kéo đọc từ `window.screenX/screenY` mỗi khung hình: Windows ngừng chuyển sự kiện Moved vào trang sau khoảng 0,3 giây kéo.
  - Bảng coi là đã thả khi vị trí và sự kiện Moved cùng đứng yên (300 ms nếu đã thấy chuột nhả, 1,5 giây nếu chưa); chỉ khi đó mới hít mép.
  - Vòng vẽ chỉ chạy khi có hình đang động, có đồng hồ dự phòng khi Windows giữ lại khung hình lúc kéo cửa sổ; không chạy liên tục vì cửa sổ trợ lý đang vượt ngân sách CPU (`docs/PLAN.md` mục 6).
  - `prefers-reduced-motion` tắt chuyển động.
  - Còn phải đo `pnpm perf` với skin Viền hoa lá trên máy yếu.
- Ba skin dựng hình bằng code: Gấu trúc (`panda`), Tu tiên (`swords`), Sách vở (`books`).
  - Gấu trúc ngồi trên mép bong bóng giữa hai cụm trúc. Đổi từ: nhìn xuống từ mới, ăn vài miếng trúc, chớp mắt. Đầu quay theo chuột; vuốt đầu thì nhắm mắt.
  - Bảy thanh kiếm xoè sau bong bóng, trên biển mây. Đổi từ: cả hàng bay một vòng quanh bong bóng rồi về chỗ. Chuột lướt qua thì kiếm né và xoay quanh trục.
  - Năm cuốn sách lơ lửng trên bộ bàn học. Đổi từ: cuốn đang gấp mở ra và lật trang, cuốn đang mở gấp lại. Rê chuột vào một cuốn thì nó mở hoặc gấp.
- Cấu trúc của ba skin này:
  - `CanvasFrame.svelte` lo canvas, chuột, kéo cửa sổ và vòng vẽ; mỗi skin là một cảnh (`Scene` trong `stage.ts`) không đụng DOM, nên test chạy được cả cảnh.
  - Vẽ một canvas mỗi khung hình: không phần tử nào đổi style hay bố cục. Khung hình cách nhau ít nhất 15 ms.
  - Gấu trúc ngồi đè lên mép bong bóng nên có canvas thứ hai nằm trên bong bóng; chân không che chữ.
  - Mọi chuyển động tắt dần rồi dừng hẳn: dưới 10 giây sau khi đổi từ, dưới 6 giây sau khi rê chuột. Đứng yên thì không vẽ.
  - Hình dựng trong Blender bằng `tools/skins/<skin>/build.py`, chung ánh sáng và cách xuất ở `tools/skins/studio/studio.py`: 1 đơn vị là 1 px CSS, render 6 lần cỡ hiển thị rồi lọc xuống @1x, @2x, @3x.
  - `scenes.test.ts` chạy từng cảnh ở 60 khung/giây với năm cỡ cửa sổ: không hình nào ra ngoài cửa sổ (kể cả khi kéo mạnh), không hình nào nhảy giữa hai khung, cảnh phải dừng.
  - Thêm skin: viết `build.py`, một cảnh, một component bọc `CanvasFrame`, một mục trong `src/pet/skins.ts` và một dòng trong `scenes.test.ts`.

## 8. Nguồn

| Quyết định | Nguồn |
|---|---|
| Lưới 4 px, dải khoảng cách | [Fluent 2, Layout](https://fluent2.microsoft.design/layout) |
| 8 giữa nút, 12 giữa vùng nội dung, 16 từ mép tới chữ, điều khiển ở bên phải | [Windows, Spacing](https://learn.microsoft.com/windows/apps/design/style/spacing) |
| Bội của 4 giữ nguyên pixel ở tỉ lệ 125 % và 150 % | [Windows, Responsive](https://learn.microsoft.com/windows/apps/design/layout/screen-sizes-and-breakpoints-for-responsive-design) |
| Góc lồng nhau, rãnh đều | [Windows 11, Geometry](https://learn.microsoft.com/windows/apps/design/signature-experiences/geometry), [CSSWG 7707](https://github.com/w3c/csswg-drafts/issues/7707), [Apple ConcentricRectangle](https://developer.apple.com/documentation/swiftui/concentricrectangle) |
| Cỡ chữ | [Windows, Typography](https://learn.microsoft.com/windows/apps/design/signature-experiences/typography) |
| Thời lượng và đường cong | [Windows, Motion](https://learn.microsoft.com/windows/apps/design/signature-experiences/motion) |
| Chỉ chạy transform và opacity | [web.dev, Animations guide](https://web.dev/articles/animations-guide) |
| Chia khung, nhiều cách mở và đóng | [Apple HIG, Split views](https://developer.apple.com/design/human-interface-guidelines/split-views) |
| Thẻ, thanh chia, bàn phím | [W3C APG, Tabs](https://www.w3.org/WAI/ARIA/apg/patterns/tabs/), [Window splitter](https://www.w3.org/WAI/ARIA/apg/patterns/windowsplitter/) |
| 4,5:1, 3:1, đích bấm 24 px | [WCAG 2.2](https://www.w3.org/TR/WCAG22/) |
| Bảng màu từ một màu gốc | [web.dev, Color themes](https://web.dev/articles/baseline-in-action-color-theme) |
| Skin vẽ trên ít lớp, không đẩy từng hình lên lớp riêng | [web.dev, Manage layer count](https://web.dev/articles/stick-to-compositor-only-properties-and-manage-layer-count) |
| Trang sách uốn mà không giãn: mặt cắt dài cố định, kéo dọc gáy | [Eurographics 2021, cgf.142646](https://diglib7.eg.org/bitstream/handle/10.1111/cgf142646/v40i2pp449-460.pdf) |
| Dáng kiếm: lưỡi thuôn có sống giữa, chắn tay hai cánh, tua ở chuôi | [Wikipedia, Jian](https://en.wikipedia.org/wiki/Jian) |
| Bố cục theo khung | [MDN, Container queries](https://developer.mozilla.org/en-US/docs/Web/CSS/Guides/Containment/Container_queries) |

Số đo riêng của app, không lấy từ nguồn: bán kính 20 px, chiều cao nút 36 / 44 px, tối đa 8 thẻ, cỡ chữ 12/16 đến 32/44, khung tỷ lệ vàng 1232 × 760 / 1120 / 760 / 692 px.
