# Hệ thống thiết kế

Giá trị số đo, khoảng cách, cỡ chữ, bo góc, chiều sâu và chuyển động nằm ở [src/lib/ui/tokens.css](src/lib/ui/tokens.css), bảng màu ở [src/lib/theme/themes.ts](src/lib/theme/themes.ts) và đặc tả chi tiết ở [docs/UI.md](docs/UI.md). File này ghi lý do chọn hướng.

- **Ứng dụng để làm gì, cho ai:** Ứng dụng desktop học từ vựng tiếng Trung (giản thể, HSK 3.0 và chủ đề đời sống, công việc) cho người Việt. Người dùng vừa học thụ động qua bảng gợi ý trên màn hình, vừa mở cửa sổ chính để ôn thẻ FSRS, đoán nghĩa, viết theo nét, luyện thanh điệu, ghép câu và tra cứu nhanh.
- **Cảm giác cần có, ba từ:** Tĩnh tại (tập trung vào chữ Hán và thanh điệu, không phô trương), Sắc nét (đường nét Khải thư rõ, lưới 4 px nguyên pixel ở 100–150 % DPI), Nhạy tay (phản hồi dưới 100 ms, chuyển động có trọng lượng tự nhiên).
- **Mẫu thật đã mở để so:**
  1. *Apple Dictionary / macOS Settings:* thanh bên nền trầm hơn vùng trang (`bg-2 < bg` ở chế độ tối), hàng cài đặt cách nhau bằng đường mảnh 1 px, nhãn trái — điều khiển phải trong cột rộng vừa mắt (~620 px) để không phải quét ngang xa.
  2. *Things 3 (macOS):* cửa sổ chia vùng chính/phụ theo tỷ lệ lệch có chủ ý (~62/38), mỗi màn một hành động chính, khoảng thở giữa nhóm lớn ít nhất gấp đôi khoảng trong nhóm (`24–40 px` so với `8–12 px`).
  3. *Linear (Desktop):* bảng trung tính pha rất nhẹ sắc nhấn (chroma OKLCH `0,006–0,018`), đổ bóng hai lớp (sát và rộng) trên nền sáng, nâng độ sáng bề mặt kèm vệt sáng đỉnh 1 px trên nền tối, mọi thao tác lặp đều có phím tắt hiển thị bằng `<kbd>`.
  4. *Pleco / Anki:* vùng chữ Hán chiếm ưu thế tuyệt đối trong khung gần tỷ lệ vàng (`~1,62:1`), phần pinyin phân biệt 5 thanh điệu đạt tương phản tối thiểu 4,5:1 trên mọi mặt nền.
  5. *Fluent 2 / Windows 11:* lưới 4 px giữ nguyên pixel ở 125 % và 150 % DPI, góc bo đồng tâm (`r_trong = r_ngoài − khoảng cách`), dùng FLIP thay View Transitions để tránh lỗi đen cửa sổ trên WebKitGTK 2.52.
- **Hướng đã chọn, và hướng đã bỏ:**
  - *Chọn:* Ứng dụng Mac kết hợp bố cục tỷ lệ vàng ($\varphi \approx 1,618$) — nền xám pha nhẹ màu chủ đề, thanh bên gọn có pill trượt, một màu nhấn cho hành động chính, bảng màu phân loại cố định (`--hue-*`) và bảng 5 thanh điệu (`--tone1..5`).
  - *Bỏ:* Kính mờ toàn màn hình (giảm tương phản khi đọc chữ Hán dài giờ), bố cục thẻ đều 50/50 thiếu tâm điểm, dải màu chuyển sắc và khối trang trí 3D, emoji thay biểu tượng.
- **Một khoảnh khắc làm thật kỹ:** Nhịp lật thẻ và phản hồi đáp án trên Ôn tập, Trắc nghiệm, Ghép câu và Bong bóng gợi ý. Nhấn phản hồi trong 90 ms; đáp án đúng bật dấu tích nảy nhẹ, đáp án sai rung ngang ngắn ±4 px; lật flashcard mở mặt sau kèm 4 nút chấm điểm FSRS vào lần lượt cách nhau 36 ms mà không xê dịch bố cục xung quanh. Phần còn lại của ứng dụng giữ yên tĩnh.
- **Giọng chữ:** Tiếng Việt ngắn gọn, mỗi dòng một ý, không nối ý bằng `". "` hay `" · "`, không từ đệm, không giọng quảng cáo. Nút gọi đúng việc sẽ xảy ra. Trạng thái tách khỏi mô tả. Màn trống chỉ rõ làm gì để có nội dung; màn lỗi nêu chuyện gì xảy ra và bước kế tiếp.

## Thành phần đã chọn

| Hạng mục | Chọn | Nguồn, phiên bản | Giấy phép | Vì sao |
|---|---|---|---|---|
| Khung giao diện | Svelte 5 | `svelte` `^5.57.3` | MIT | Biên dịch trực tiếp, không virtual DOM, nhẹ RAM cho cửa sổ trợ lý chạy nền |
| Điều khiển cơ bản | `Switch`, `Range`, `Segmented`, `Select`, `Icon`, `Pinyin`, `Phrases`, `HoverPinyin` | Nội bộ `src/lib/ui/` | MIT | Khớp lưới 4 px, góc bo đồng tâm, biến theme động và không kéo thêm UI framework ngoài |
| Luyện viết chữ Hán | Hanzi Writer + bộ dữ liệu nét | `hanzi-writer` `^3.7.3`, `hanzi-writer-data` `^2.0.1` | MIT / Arphic Public License | Hoạt hình thứ tự nét và chấm nét theo toạ độ thực của chữ giản thể |
| Pinyin theo ngữ cảnh | pinyin-pro | `pinyin-pro` `^3.29.5` | MIT | Tra phiên âm theo ngữ cảnh khi rê chuột ở cửa sổ chính, nạp chậm khi cần |
| Đo cao độ giọng nói | Pitchy | `pitchy` `^4.1.0` | MIT | Phát hiện cao độ thời gian thực thuần JS cho bài luyện thanh điệu, không cần máy chủ |
| Lịch ôn tập | ts-fsrs | `ts-fsrs` `5.4.2` (ghim cứng) | MIT | Lịch lặp lại ngắt quãng FSRS ổn định, giữ API đồng bộ |
| Phông chữ | Nunito + TieuMai Kai | Tự lưu `public/fonts/` (Nunito, LXGW WenKai Lite bản cắt) | SIL OFL 1.1 | Nunito đủ dấu tiếng Việt; TieuMai Kai nét Khải rõ và đủ mọi ký tự thanh điệu (`ǐ ǒ ǖ ǘ ǚ ǜ`) |
| Biểu tượng | Bộ mask đơn sắc nội bộ | `public/icons/*.png` + `src/lib/ui/Icon.svelte` | CC0 1.0 | Tô bằng `currentColor`, đồng nhất độ dày nét ở 16/20/24/28 px, không dùng emoji |
