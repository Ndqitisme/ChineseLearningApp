# Giao diện: số đo, màu, chuyển động

Mọi thay đổi giao diện theo trang này. `tools/ui/audit.js` đo lại các luật đo được, kịch bản e2e `layout-audit` chạy nó trên mọi trang.

## 1. Cửa sổ chính

- Khung cửa sổ gồm thanh tiêu đề 40 px, thanh bên 208 px (thu gọn: 56 px) và vùng làm việc.
- Vùng làm việc có một hoặc hai khung. Mỗi khung có hàng thẻ 48 px và một trang.
- Tối đa 8 thẻ. Thẻ nằm sau vẫn giữ nguyên trang: bài đang làm dở, ô tìm, vị trí cuộn.
- Khung hẹp nhất 360 px. Cửa sổ không đủ chỗ cho hai khung thì chỉ hiện khung đang dùng.
- Cửa sổ dưới 1008 px mà có hai khung thì thanh bên tự thu gọn.
- Phím tắt một phím (1–4, Enter, Space) chỉ tới trang ở khung đang dùng: trang kiểm `getPage().keys`.
- Các khung, thẻ và độ rộng lưu ở `localStorage`, khoá `workspace`.

Logic thuần nằm ở `src/main/workspace.svelte.ts` và `src/main/routes.ts`; phần ghép với cửa sổ ở `src/main/App.svelte`.

## 2. Khoảng cách

Biến ở `src/lib/ui/tokens.css`.

| Chỗ | Số đo |
|---|---|
| Lưới | bội của 4 px |
| Giữa hai khung, từ khung tới mép cửa sổ | 8 px |
| Lề trang | 24 px; khung dưới 600 px: 16 px |
| Trong thẻ nội dung | 20 px; khung dưới 600 px: 16 px |
| Giữa các thẻ nội dung | 12 px |
| Giữa các nút | 8 px |
| Giữa hai mục | 32 px trên tiêu đề, 12 px dưới |
| Nút, ô nhập, ô chọn | cao 36 px; phần bên trong cao 28 px |
| Icon | 20 px; trong câu 16 px; cạnh tiêu đề trang 28 px |

- Viền là bóng chìm 1 px (`box-shadow: inset`), không phải `border`, nên lề đo được đúng bằng lề đặt.
- Thanh cuộn luôn chiếm 12 px, lề phải của trang trừ đi đúng 12 px đó: trang ngắn và trang dài có cùng lề.
- Lưới đặt theo số cột, không dùng `auto-fill`: hàng cuối luôn đầy, hoặc còn một thẻ thì thẻ đó chiếm cả hàng.
- Nội dung hiện ra sau (đáp án, nút Tiếp) có chỗ sẵn từ đầu, nên không gì bị đẩy đi.
- Cài đặt: tên ở trái, điều khiển ở mép phải (`src/main/components/SettingRow.svelte`).
- Bố cục đổi theo bề rộng của khung (`@container page`), không theo bề rộng cửa sổ.

## 3. Góc bo

- Góc trong = góc ngoài − khoảng cách giữa hai mép, để hai cung chung một tâm: 20 → 12 (cách 8) → 8 (cách thêm 4).
- Khoảng cách lớn tới mức góc trong còn dưới 8 px thì hai góc không còn đi thành cặp; phần tử trong dùng góc của chính nó (12 px).
- Người dùng đổi `--radius` trong CSS riêng thì các góc còn lại đổi theo.

## 4. Chữ

Cỡ và chiều cao dòng: 12/16, 14/20, 16/24, 18/24, 20/28, 28/36. Chữ Hán có cỡ riêng, chiều cao dòng vẫn là bội của 4.

## 5. Màu

- Theme là bộ token (`src/lib/theme/themes.ts`). Theme thứ sáu dựng cả bảng màu từ một màu người dùng chọn (`paletteFrom` trong `palette.ts`, trộn trong OKLCH).
- `resolveLook` (`roles.ts`) tính các màu còn lại từ theme và màu người dùng chỉnh:
  - `--primary-ink`: màu chính khi làm chữ, 4,5:1.
  - `--primary-fill`: màu chính khi làm mảng (công tắc, thanh tiến độ), 3:1.
  - `--primary-soft`: nền nhạt của màu chính.
  - `--field`: viền ô nhập và công tắc đang tắt, 3:1.
- Chữ được kéo về 4,5:1 trên mọi mặt nền của theme, kể cả khi người dùng chọn nền khác. `palette.test.ts` kiểm với nhiều màu gốc.
- Component chỉ dùng token, không viết màu cứng.
- Trạng thái không chỉ dựa vào màu: đúng, sai có dấu; đang bật có vòng viền.

## 6. Chuyển động

| Biến | Dùng cho |
|---|---|
| `--fade` 83 ms, tuyến tính | đổi màu, hiện mờ |
| `--quick` 167 ms | nhấn, menu, bong bóng nhỏ |
| `--move` 250 ms | đi từ chỗ này sang chỗ kia |
| `--ease-in` | phần tử mới vào: nhanh rồi dừng êm |
| `--ease-move` | phần tử đổi chỗ |

- Chỉ chạy `transform` và `opacity` (cùng màu nền), để không khung hình nào phải tính lại bố cục.
- Đổi bố cục (chia khung, thu gọn thanh bên) qua `morph` trong `src/main/motion.ts`: đặt bố cục mới một lần, rồi trượt từng khung từ chỗ cũ sang.
- Không dùng View Transitions: trên WebKitGTK 2.52 vẽ bằng phần mềm, cửa sổ đen sau khi chuyển (đã đo, kể cả với trang không đổi gì).
- Giảm chuyển động của hệ điều hành tắt hết.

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

Số đo riêng của app, không lấy từ nguồn: bán kính 20 px, chiều cao nút 36 px, tối đa 8 thẻ, dòng chữ 16/24.
