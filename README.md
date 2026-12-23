# Bowl Over (Bóng Lăn)

**Chơi ngay: https://ltd-2005.github.io/cache-lan-plus/**

Game 3D chơi trên điện thoại. Bạn là một quả **bóng bowling** bé xíu, có **60 giây** để lăn quanh thành phố và nuốt mọi thứ nhỏ hơn mình để lớn dần: ly trà sữa, xe máy, ô tô, rồi cả toà nhà Trung Tâm. Vượt mốc thì chọn boost, phá kỷ lục thì mở khoá bóng mới. Lối chơi lấy cảm hứng từ thể loại Katamari, phát triển từ minigame Cache Lăn.

![Bowl Over trên điện thoại: màn chính, đối thủ, chọn boost, kho bóng, kết quả](docs/media/hero.jpg)

- Một file HTML duy nhất, dùng three.js r128. Chơi một mình không cần server; chơi cùng bạn bè cần server nhỏ trong `server/`.
- Làm cho điện thoại trước: chạm và kéo để lái, có chế độ đồ hoạ nhẹ cho máy yếu. Trên máy tính chơi bằng bàn phím.
- **7 ngôn ngữ:** tiếng Anh (mặc định), Việt, Pháp, Trung giản thể, Nhật, Tây Ban Nha, Bồ Đào Nha. Chọn ở đầu màn chính.
- Thành phố được dựng ngẫu nhiên mỗi lần chơi, có xe cộ và người đi lại.

## Mục lục

- [Cách chơi](#cách-chơi)
- [Boost](#boost)
- [Kho bóng](#kho-bóng)
- [Ngôn ngữ](#ngôn-ngữ)
- [Lăn vô tận](#lăn-vô-tận)
- [Sinh tồn](#sinh-tồn)
- [Chơi cùng bạn bè](#chơi-cùng-bạn-bè)
- [Bảng xếp hạng](#bảng-xếp-hạng)
- [Các bóng đối thủ](#các-bóng-đối-thủ)
- [Hạng và danh hiệu](#hạng-và-danh-hiệu)
- [Thế giới trong game](#thế-giới-trong-game)
- [Danh mục model](#danh-mục-model)
- [Kỹ thuật](#kỹ-thuật)
- [Chạy, build và kiểm thử](#chạy-build-và-kiểm-thử)
- [App Android (APK)](#app-android-apk)
- [Giả lập kết quả người chơi](#giả-lập-kết-quả-người-chơi)
- [Cấu trúc thư mục](#cấu-trúc-thư-mục)
- [Ghi công và giấy phép](#ghi-công-và-giấy-phép)

## Cách chơi

| | Điện thoại | Máy tính |
|---|---|---|
| Di chuyển | Chạm vào bất kỳ đâu, **cần gạt** hiện ra ngay chỗ đó, kéo để lái; nhấc tay thì cần gạt biến mất | `WASD`, phím mũi tên, hoặc nhấn giữ chuột rồi kéo |
| Lướt (⚡) | Chạm 2 lần hoặc bấm nút ⚡ | `Space` |
| Tạm dừng | Nút ⏸ | `P` hoặc `Esc` |
| Bắt đầu / chơi lại | Nút trên màn hình | `Enter` |

- **Nuốt đồ nhỏ hơn mình.** Món có bán kính không quá 0,8 lần của bạn thì nuốt được. Mỗi món nuốt vào dính lên quả bóng, và bạn lớn theo diện tích của món (`r² += k, s²`).
- **Đâm vào thứ quá to** thì bị nảy ra. Từ 10 m trở lên, đâm mạnh sẽ làm rơi đồ và nhỏ đi một chút. Đang lướt thì không bị rơi đồ.
- **Màn chính** vừa một màn hình, không phải kéo, kể cả máy 320×568: hàng chọn ngôn ngữ, Bắt đầu lăn, Lăn vô tận, Sinh tồn, Chơi cùng bạn bè, rồi các ô nhỏ Kho bóng, Xếp hạng, Khám phá, Cách chơi, Cài đặt, Giới thiệu. Cách chơi và Cài đặt (âm thanh, đồ hoạ nhẹ) có trang riêng.
- **Điện thoại cầm dọc** dùng HUD gọn (các luật `.ph` trong `src/head.html`, biến `PH` trong `src/game.js`): máy quay lùi xa hơn khi bóng lớn, đối thủ ngoài màn hình thành dấu ở mép kèm mũi tên (bát giác đầu lâu: CHẠY, tam giác: NÉ, tròn xanh lá: ĂN, tròn xanh dương: CẮN/LƯỚT, không có dấu: ngang cỡ), mỗi lúc chỉ hiện một thông báo. Máy tính và điện thoại cầm ngang giữ HUD đầy đủ. Ở mọi máy, dưới chân đối thủ có vòng màu theo mức nguy hiểm.
- **Combo:** nuốt liên tục để giữ combo. Đủ 25 món thì vào **Chế độ cuồng** trong 6 giây: lăn nhanh hơn, hút mọi thứ nhỏ xung quanh. Sau đó cứ mỗi 50 món lại vào một lần.
- **Lên cỡ:** thanh trên cùng cho biết cỡ tiếp theo và những món sẽ nuốt được khi đạt cỡ đó.
- **Thành phố mọc lại:** từ 10 m trở lên, những thứ đã bị nuốt (bởi bạn hay đối thủ) lần lượt mọc lại, luôn ở ngoài tầm nhìn và cách xa bạn, ưu tiên những món to nhất mà bạn vẫn nuốt được. Càng to thì mọc càng nhanh (khoảng 1,5 món/giây ở 10 m, khoảng 7 món/giây từ 28 m), nên cuối game vẫn còn thứ để ăn. Công trình đặc biệt không mọc lại.
- **Bộ sưu tập:** mỗi loại đồ vật nuốt được lần đầu sẽ được ghi vào bộ sưu tập (120 món), lưu qua các ván.
- **Hướng dẫn:** lần chơi đầu tiên có hướng dẫn ngắn về cách di chuyển, có thể bỏ qua.
- **Toàn cảnh cuối ván:** hết giờ, camera kéo lên cao theo một đường cong và xoay nhẹ cho tới khi thấy cả thành phố. Trong lúc đó, đường bạn đã lăn được vẽ dần thành một vệt hồng trên mặt đất (càng to thì vệt càng rộng), một cột sáng đánh dấu chỗ bạn dừng. Màn kết quả hiện ra trong khi camera vẫn xoay chậm phía sau. Camera không lùi xa tới mức lộ rìa thế giới. Chạm màn hình để bỏ qua; bị nuốt thì không có cảnh này.

### Boost

Vượt mốc kích thước thì game dừng lại để bạn chọn 1 trong 3 boost ngẫu nhiên (`src/boost.js`). Boost có tác dụng tới hết ván, cộng dồn tới cấp 5.

| Boost | Mỗi cấp |
|---|---|
| Tốc độ | lăn nhanh hơn 12% |
| Nam châm | hút đồ nhỏ từ xa hơn |
| Nạp lướt nhanh | lướt nạp lại nhanh hơn 18% |
| Háu ăn | mỗi món nuốt được lớn thêm 10% |
| Lướt xa | lướt xa hơn 25% |
| Vỏ cứng | bị cắn hay va đập mất ít hơn 25% |
| Cuồng lâu hơn | Chế độ cuồng dài thêm 1,5 giây |
| Giữ combo | thêm 35% thời gian giữ combo |
| Thêm giờ | cộng ngay 5 giây (chỉ ván 60 giây, tối đa 3 lần) |
| Chậm teo | teo chậm hơn 12% (chỉ Sinh tồn) |

- **Mốc:** ván 60 giây ở 3, 8, 15, 24, 35 m; Lăn vô tận ở 5, 12, 25 m rồi cứ gấp 2,5 lần; Sinh tồn ở đợt 3, 5, 7...
- Chọn xong được 1 giây không ai cắn. Chơi cùng bạn bè thì không có boost, để ai cũng như nhau.

### Kho bóng

Mở khoá theo kỷ lục (`src/balls.js`), chỉ khác hình dáng, không khác sức mạnh. Hoạ tiết vẽ bằng code.

- **Kỷ lục 60 giây:** bowling (có sẵn), tennis 5 m, bóng chuyền 8 m, bóng đá 12 m, bóng rổ 16 m, cỏ lăn 20 m, bóng chày 24 m, bóng bãi biển 28 m, bóng disco 35 m.
- **Kỷ lục Lăn vô tận:** bi số 8 ở 60 m, dưa hấu 300 m, hành tinh nhỏ 2 km.

### Ngôn ngữ

Chữ trong code viết bằng tiếng Anh, đi qua hàm `T()` ngay trước khi hiện. Bản dịch nằm trong `src/lang.txt`, mỗi dòng một câu, 7 cột. Thêm chữ mới thì thêm một dòng; `tools/build.py` báo lỗi nếu dòng thiếu cột, `tests/lang.py` báo lỗi nếu có chữ chưa dịch.

### Chế độ khám phá thành phố

Chơi hết một ván 60 giây (không bị nuốt) là mở khoá vĩnh viễn trên máy đó. Ô "Khám phá" (biểu tượng bản đồ) nằm ở màn chính; khi chưa mở khoá thì hiện mờ có ổ khoá.

- Không có quả bóng, đồng hồ hay điểm. Các bóng đối thủ được ẩn; xe, người và thú vẫn đi lại như thường.
- **Điện thoại:** kéo 1 ngón để di chuyển, chụm/mở 2 ngón để phóng to, xoay 2 ngón để xoay, chạm 2 lần để bay tới chỗ đó. **Máy tính:** kéo chuột hoặc `WASD`/mũi tên, lăn chuột để phóng to, chuột phải hoặc `Q`/`E` để xoay, nháy đúp để bay tới, `Esc` để thoát.
- Camera nghiêng thấp khi ở gần (thấy cả người đi bộ) và nhìn từ trên cao khi ở xa; không bao giờ lùi tới mức lộ rìa thế giới.
- Thanh "Đi tới" bay nhanh tới Quảng trường Trung Tâm, Tháp Primary, Heo đất, Ví khổng lồ, Hồ nước, Ruộng bậc thang.
- **Chạm vào một đồ vật** để xem tên và biết nó đã có trong bộ sưu tập (từ các ván chơi thật) hay chưa.
- Thoát ra màn chính thì thành phố được dựng lại, ván chơi tiếp theo y như bình thường.

## Lăn vô tận

Chế độ không đồng hồ, không thua, chơi một mình (`src/ever.js`). Mở sẵn từ đầu, nút màu xanh lá ở màn chính.

- **Thế giới rộng dần:** mỗi khi bóng to quá chỗ đang đứng (22,5 m, 56 m, 140 m...), sân chơi mở rộng ra 2,5 lần và có đồ to hơn để nuốt. Vùng cũ vẫn nằm ở giữa, nhỏ dần, tới lúc nuốt được cả vùng trong một miếng.
- **15 vùng:** Thành phố, Căn cứ không quân, Siêu đô thị, Sân bay vũ trụ, Hạm đội ngoài hành tinh, Đầm lầy, Hệ Mặt Trời, Biển thiên hà, Sa mạc, Công viên giải trí, Bề mặt Mặt Trăng, Rừng thông, Biển đảo, Bắc Cực, Thời khủng long. Thứ tự ngẫu nhiên, ván nào cũng có thể bắt đầu từ bất kỳ vùng nào; đủ cả 15 rồi mới xáo lại và lặp, cỡ vẫn tăng.
- **Nước ở Đầm lầy:** hồ là lòng chảo đào vào nền đất. Mặt nước là một lưới cột nước mô phỏng phương trình sóng: sóng lan, gặp nhau, dội vào bờ. Bóng đẩy đi đúng phần nước nó chiếm chỗ và nổi theo lực đẩy Archimedes, nên lăn xuống thì chìm rồi trồi lên, bơi chậm hơn trên cạn, lăn lên bờ được. Giọt nước bắn lên rơi xuống cũng tạo sóng. Lá súng, khúc gỗ nổi theo sóng; cá sấu, hà mã, rùa bơi trong hồ.
- **Đối thủ** chỉ cắn, không nuốt được bạn. Bị cắn xong có 6 giây an toàn. Cỡ không tụt xuống dưới mức còn ăn được.
- **Dừng:** bấm tạm dừng rồi chọn "Dừng ở đây, xem kết quả". Kỷ lục cỡ lưu trên máy, chưa có bảng xếp hạng.
- **Cách làm:** khi bóng đạt bán kính 4,5 đơn vị thì cả thế giới (bóng, thành phố, camera) thu nhỏ 2,5 lần trong một khung hình nên mắt không thấy gì, còn hệ số mét `UNIT` tăng 2,5 lần. Nhờ vậy vật lý, camera và bóng đổ luôn chạy ở cỡ quen thuộc, chơi bao lâu cũng được. Model của chế độ này không nằm trong bộ sưu tập và không ảnh hưởng ván 60 giây hay phòng nhiều người.

## Sinh tồn

Chế độ sinh tồn nâng cao, chơi một mình (`src/inf.js`). Mở sau khi chơi xong 1 ván thường.

- **Teo dần:** bóng bắt đầu 2,5 m và teo dần, phải ăn liên tục. Teo về 1,5 m (cỡ lúc mới chơi) là biến mất, hết ván. Bị nuốt cũng hết ván. HUD hiện thời gian đã trụ, đợt, và số giây còn lại.
- **Đợt:** mỗi 20 giây một đợt mới: teo nhanh hơn, bot nhanh hơn (tối đa +16 %), thành phố mọc lại chậm hơn. Teo nhanh theo cỡ nên không ăn hết được thành phố.
- **Bot thêm:** Bóng Cam (đợt 2) và Bóng Nâu (đợt 7) săn theo bầy, đón đầu chỗ bạn sắp tới, hai con thì vây hai bên, chỉ cắn. Bóng Ngọc (đợt 3) giành món ngay trước mặt bạn và cắn trộm. Bóng Than (đợt 6) săn và nuốt được bạn. Ở chế độ này Bóng Trời chỉ cắn, không nuốt.
- **Điểm:** số giây trụ được; có bảng xếp hạng riêng (tab "Sinh tồn" ở màn Bảng xếp hạng), chung tên với bảng 60 giây.
- Bot chơi thử (né cẩn thận) trụ trung vị khoảng 2:20; bot không né khoảng 1:50.

## Chơi cùng bạn bè

Nút "Chơi cùng bạn bè" ở màn chính. Tối đa 4 người chung một thành phố, ván 2 phút, ghế trống do máy chơi.

- **Vào phòng:** tạo phòng rồi gửi mã 4 chữ, mã QR hoặc link; hoặc ghép ngẫu nhiên (tự bắt đầu sau 15 giây).
- **Khi chạm nhau** (10 giây đầu không ai bị nuốt):

  | Chênh lệch | Chuyện gì xảy ra |
  |---|---|
  | từ 1,6 lần | Người to nuốt người nhỏ. Lướt không né được. |
  | 1,25 đến 1,6 lần | Người to cắn người nhỏ. Người nhỏ đang lướt thì né được, và **cắn ngược** nếu người to không lướt. |
  | dưới 1,25 lần | Ai đang lướt thì cắn người không lướt. Cùng lướt hoặc cùng không thì dội ra. |

- **Bị cắn:** mất 12% (10% nếu bị cắn ngược), 1,5 giây không bị cắn tiếp và 4 giây không bị nuốt. Người cắn lớn thêm theo miếng cắn, bóng nhỏ cắn bóng to thì lớn nhanh hơn.
- **Bị nuốt:** mất 30% (chênh từ 2,2 lần là 22%, từ 3 lần là 15%), hồi sinh sau 3 giây ở chỗ khác, rồi 3 giây không ai làm gì được. Bị cùng một người nuốt lại trong 30 giây thì chỉ mất một nửa, và người đó được 30% phần thưởng.
- **Đuổi kịp:** ai nhỏ hơn người dẫn đầu quá 1,25 lần thì ăn đồ lớn nhanh hơn, tối đa 60% khi nhỏ hơn 2,5 lần.
- Không có boost và tạm dừng.
- **Rớt mạng** thì tự nối lại trong 20 giây, máy lái bóng thay trong lúc đó.

**Giải đấu** (nút "Mở giải đấu"): mọi người vào bằng một mã hoặc QR chung, người mở giải bấm bắt đầu.

- Mỗi vòng chia phòng 4 người ngẫu nhiên, hai người thật đứng đầu mỗi phòng đi tiếp. Còn 4 người trở xuống là chung kết. 50 người mất 5 vòng, khoảng 13 phút.
- Máy lấp ghế trống nhưng không được xếp hạng. Các phòng bắt đầu và kết thúc cùng lúc, nghỉ 12 giây giữa hai vòng.
- Vắng quá 20 giây trong giải là bỏ cuộc. Ở phòng chờ thì được giữ chỗ 2 phút. Giải đã bắt đầu thì không vào thêm được.
- Tối đa `MAX_ROOMS` × 4 người (trên Render là 56). Giải chỉ nằm trong bộ nhớ: server khởi động lại giữa chừng là mất giải, nên đừng push thay đổi trong `server/` hay `src/sim.js` lúc đang đấu.

**Ai quyết định gì:** máy người chơi tự lăn bóng của mình nên không bị trễ, rồi báo vị trí và món vừa ăn. Server (`server/room.js`) kiểm tra (món còn không, đủ nhỏ không, đủ gần không, bóng có chạy quá nhanh không) và giữ kích thước, cắn, nuốt, máy chơi thay, xe cộ, đồ mọc lại. Người đi bộ thì mỗi máy tự cho đi trong ô của họ.

**Chạy thử trong mạng nội bộ:**

```bash
npm ci --prefix server
ALLOW_ORIGINS=dev node server/index.js     # cổng 8787
python3 -m http.server 8000                # mở http://<IP máy này>:8000 trên các điện thoại
```

**Trên Render:** `render.yaml` có sẵn dịch vụ `cache-lan-mp` (gói miễn phí, Singapore). Gói này ngủ sau 15 phút không có ai, mất khoảng 1 phút để thức. Game gọi server dậy ngay khi mở trang, rồi gọi lại mỗi 10 phút khi còn người chơi. Ngày sự kiện thì vào tab **Actions** trên GitHub → **Giữ server thức** → **Run workflow**, chọn số giờ (tối đa 5 giờ mỗi lần; bấm thêm một lần thì lượt sau chạy nối tiếp). `https://cache-lan-mp.onrender.com/health` cho biết số phòng, số người và `load` (phần thời gian server bận).

Trong bản trên claude.ai không có nút này, vì ở đó không được nối mạng ra ngoài.

## Bảng xếp hạng

Hai bảng global cho chế độ chơi một mình (60 giây, và Sinh tồn tính theo giây trụ được), mỗi người giữ ván tốt nhất. Ván bị nuốt không tính. Bằng điểm thì ai đạt trước đứng trên.

- Game chỉ gửi điểm sau khi người chơi tự nhập tên và bấm "Lên bảng". Từ đó kỷ lục mới tự gửi; mất mạng thì lần mở game sau gửi lại.
- Không trùng tên: tên đã có người dùng thì phải chọn tên khác (không phân biệt hoa thường và dấu cách). Game không có đăng nhập, mỗi trình duyệt tính là một người.
- Người chơi đổi tên hoặc tự xoá mình khỏi bảng được ở màn Bảng xếp hạng.
- Dữ liệu nằm trên Supabase. Cài đặt: dán cả file `db/leaderboard.sql` vào **SQL Editor** rồi bấm **Run**. Địa chỉ và khoá công khai nằm đầu `src/board.js`.
- Xoá tên xấu hoặc điểm gian lận: **Table Editor → scores** (hoặc **endless**) trên Supabase, xoá dòng đó.
- Điểm do máy người chơi gửi lên nên người rành kỹ thuật có thể gửi điểm giả (database chỉ chặn trên 60 m). Đừng trao quà giá trị theo bảng này.
- Project Supabase miễn phí tự tạm dừng nếu khoảng một tuần không ai dùng; vào dashboard bấm **Restore** để mở lại.
- Chỉ chạy trên `cache-lan.onrender.com`. Chạy trên máy mình hay trong bản claude.ai thì không có.

## Các bóng đối thủ

Trong thành phố còn 4 quả bóng khác. Nhãn trên đầu mỗi con cho biết quan hệ với bạn: **ĂN ĐƯỢC** (nó nhỏ hơn bạn), **NÉ!** (nó cắn được bạn), **CHẠY!** (nó nuốt được bạn).

| Bóng | Tính cách | Cách cư xử |
|---|---|---|
| 🔵 Xanh, 🟡 Vàng | Hiền | Chỉ lo ăn, không bao giờ đuổi bạn, thấy bạn lại gần thì né. |
| 🩵 Trời | Thích trêu | Nhìn rất xa và chủ động đi tìm bạn, nhất là trong 30 giây đầu. Đớp 1-3 phát rồi chán, bỏ đi chơi 14-20 giây. Đuổi quá 12 giây không trúng thì cũng bỏ. Đôi khi nuốt luôn bạn (khoảng 22% mỗi lần cắn, khi nó to gấp 1,6 lần bạn trở lên). Lớn ngang bạn tới khoảng 14 m, từ khoảng 20 m thì bạn ăn được nó. |
| 🟢 Lá | Ham ăn | Chủ yếu lo ăn, chỉ thỉnh thoảng đớp nếu bạn đi sát qua. Khi bạn lớn tới khoảng 60% cỡ của nó, nó coi bạn là mối nguy: đuổi cắn 1-2 lần rồi bỏ đi ăn tiếp. To nhất trong các bóng, tối đa 28 m, nên phải đạt hạng S (35 m) mới ăn được nó. |

**Khi chạm nhau** (so sánh kích thước của đối thủ với bạn):

| Đối thủ so với bạn | Chuyện gì xảy ra |
|---|---|
| ≤ 0,8 lần | Bạn nuốt nó (hiệu ứng KO). Nó xuất hiện lại sau 7 giây ở chỗ khác. |
| 0,8 đến 1,25 lần | Nó chỉ giật đồ: vài món rơi ra, nhặt lại được. Riêng Bóng Trời làm bạn nhỏ đi 4-6% từ 5 m trở lên. |
| 1,25 đến 1,6 lần | Bị cắn: rơi đồ, nhỏ đi 8-12% (từ 10 m trở lên là 15-20%). Dưới 5 m chỉ bị giật đồ. |
| ≥ 1,6 lần | Bị nuốt: hết ván, hạng D. Riêng Bóng Trời chỉ nuốt ngẫu nhiên. Trong 10 giây đầu không ai bị nuốt. |

Đang lướt, đang ở Chế độ cuồng hoặc vừa bị cắn xong (miễn nhiễm 1-1,5 giây) thì không bị cắn. Nhưng **tự lăn đâm vào** một quả bóng đủ to để nuốt mình (kể cả Bóng Trời) thì bị nuốt ngay, lướt hay Chế độ cuồng cũng không cứu được.

**Hiệu ứng khi va chạm:**

- **Bị cắn:** hai hàm răng màu của đối thủ đớp lấy quả bóng, viền màn hình loé đỏ, kèm tiếng "rắc" và rung máy. Bị giật đồ thì hàm nhỏ hơn, viền loé cam, tiếng nhẹ hơn.
- **Va chạm** (cụng nhau mà không ai cắn ai, ví dụ khi đang lướt): ngôi sao "BỐP! / BỊCH! / UỲNH!" ở chỗ chạm, kèm tiếng thịch.
- **Bị nuốt:** hai hàm khổng lồ khép kín cả màn hình kèm tiếng "ực" dài, rồi mở ra màn kết quả.
- Âm thanh được tạo trực tiếp bằng Web Audio, không dùng file âm thanh. Nếu máy bật chế độ giảm chuyển động, các hiệu ứng hình được giản lược.

## Hạng và danh hiệu

| Hạng | Kích thước |
|---|---|
| **S** | từ 35 m |
| **A** | từ 25 m |
| **B** | từ 9 m |
| **C** | dưới 9 m |
| **D** | bị nuốt |

- Chơi lại bao nhiêu lần cũng được, máy ghi nhớ kỷ lục.
- Mỗi ván có một **danh hiệu** theo cách chơi. Máy quay danh hiệu chỉ hiện ở ván đầu tiên, từ ván thứ hai danh hiệu hiện thẳng trên màn kết quả.
- Mọi thứ lưu trong `localStorage` của trình duyệt (khoá bắt đầu bằng `cachelan-`). Mở `index.html#reset` để xoá kỷ lục và xem lại máy quay danh hiệu.

## Thế giới trong game

![Toàn cảnh thành phố và vùng thiên nhiên xung quanh](docs/media/map-overview.jpg)

- **Thành phố:** lưới 30 × 30 ô, mỗi ô 4 m. Các vùng xếp theo vòng tròn như một màn Katamari: đồ nhỏ, công viên và chợ ở vòng ngoài (chỗ bắt đầu), nhà ở vòng giữa, cao ốc ở trung tâm quanh quảng trường Trung Tâm. Mỗi lần tải trang, đường sá và nhà cửa được dựng lại ngẫu nhiên.
- **Đường:** vành đai quanh quảng trường, các trục chính và đường nội khu nhiều kiểu (vòng quanh khu nhà, ngã tư có vòng xoay, đường cong trong công viên, ngõ cụt). Có bước nối các đoạn đường bị tách rời để mạng đường luôn liền.
- **Người và thú:** người đi dạo (cả nam lẫn nữ: cô áo dài trắng, bà ngoại đi chợ…), chó mèo, gà, bồ câu, thỏ, heo, dê, trâu, bò đi lang thang trong khu của mình. Lại gần là chúng bỏ chạy và kêu theo kiểu riêng ("Gâu gâu!", "Ò ó o!", "Ụt ịt!"…). Thỉnh thoảng gặp **hội meme**: chú ba lỗ bụng bia, bạn mặc đồ khủng long, bạn mặc đồ quả chuối, thánh sống ảo, anh gym tay to, dân văn phòng chạy deadline, bạn đang dab, cô nàng trà sữa full topping, bạn nhảy TikTok, bạn ngủ gật ôm gối, chị chốt đơn live, và **mèo của Schrödinger** (nửa sống nửa không, ngồi trong hộp có nhãn cảnh báo; nuốt vào là "mở hộp" xem mèo còn sống không), cùng **lọ của Klein** (lọ thuỷ tinh có cổ vòng ngược vào thân, không có bên trong: nuốt vào là tuột ra phía bên kia bóng, phải nuốt đúng lọ đó 3 lần mới giữ được), **con tàu của Theseus** (thuyền gỗ ván cũ ván mới lẫn lộn, chỉ nổi giữa hồ nước, 30% mỗi hồ: nuốt xong thì nó được đóng lại một lần tại chỗ bằng ván mới) và **dải Möbius** (tượng dải băng một mặt, nửa hồng nửa vàng). Mèo, lọ và dải Möbius mỗi thứ có 4,5% ở mỗi ô công viên hay sân vườn. Các trò riêng (lọ tuột ra, tàu đóng lại) chỉ có khi chơi một mình: trong phòng chơi nhiều người, server quyết định ai nuốt gì. Tất cả đều là nhân vật tự nghĩ ra, không dựa trên người thật.
- **Easter egg:** thỉnh thoảng sẽ gặp "Chiến mã xanh rêu", một chiếc SUV mini vuông vức màu xanh rêu có giá nóc đen, chạy ngoài đường hoặc đỗ trước nhà. Đây là xe nhà tác giả.
- **Giao thông:** xe đi theo làn bên phải, giữ khoảng cách với xe trước, dừng khi bóng chắn đường. Tới ngõ cụt thì quay đầu chữ U thật sự. Người đi bộ tránh nhau.
- **Công trình đặc biệt:** Tháp Primary, Toà nhà Trung Tâm, Ví khổng lồ và Heo đất khổng lồ. Các bóng đối thủ không ăn những công trình này, để dành cho người chơi.
- **Thiên nhiên quanh thành phố:** đồi, núi, ruộng bậc thang, hồ nước có thuyền, đồi cỏ mịn.

| Bản đồ nhìn từ trên xuống | Thành phố nhìn nghiêng |
|---|---|
| ![Bản đồ thành phố nhìn từ trên xuống](docs/media/map-top.jpg) | ![Thành phố nhìn nghiêng](docs/media/map-city.jpg) |

![Một góc chợ: chú ba lỗ, bạn khủng long, thánh sống ảo, heo con, gà con](docs/media/city-life.jpg)

## Danh mục model

Tất cả model được dựng bằng code từ các khối cơ bản (hộp bo góc, trụ, cầu, mái), mỗi đỉnh mang màu riêng, không dùng texture. Hiện có 140 model. Các ảnh dưới đây không theo tỉ lệ thật: mỗi model được phóng to vừa ô của nó.

![Đồ ăn, đồ lặt vặt, cây cối](docs/media/models-small.png)
![Người và hội meme](docs/media/models-people.png)
![Thú cưng và động vật](docs/media/models-animals.png)
![Xe máy, xe đạp, xích lô](docs/media/models-bikes.png)
![Ô tô và xe buýt](docs/media/models-cars.png)
![Nhà và quán xá](docs/media/models-houses.png)
![Cao ốc, tháp và công trình đặc biệt](docs/media/models-landmarks.png)

## Kỹ thuật

- **Dựng hình:** three.js r128 (tải từ cdnjs). Mỗi model là một geometry đã gộp sẵn (merged), màu nằm ở từng đỉnh. Mỗi loại model là một `InstancedMesh`.
- **Hai mức chi tiết:** mỗi model dựng từ cùng một công thức ở hai mức. Bản chi tiết (`hiOf` trong `src/game.js`, trung bình gấp khoảng 5 lần số tam giác, bo tròn, mịn) dùng cho vật đủ to trên màn hình; bản nhẹ dùng cho vật ở xa. Tổng số tam giác của các bản chi tiết có giới hạn (`HD_TRIS`), và tự giảm khi máy không theo kịp.
- **Ánh sáng:** quy trình màu sRGB, ánh sáng bán cầu cộng một mặt trời vàng nhẹ có bóng đổ phủ toàn khung nhìn, tô bóng mịn (cạnh sắc vẫn giữ sắc).
- **Mặt đất:** shader tự viết (qua `onBeforeCompile`) tạo độ chuyển màu nhẹ. Lề đường có gờ, thành phố đặt trên một khối đế.
- **Hiệu năng:**
  - Thành phố chia 3 × 3 khối; khối nào ngoài khung nhìn thì không vẽ.
  - Đồ nhỏ ở xa bị ẩn theo khoảng cách (LOD).
  - Phần thiên nhiên chia 8 lát để loại bỏ theo khung nhìn.
- **Chế độ đồ hoạ nhẹ** (công tắc trên màn chính, hoặc `#lite` trên URL):
  - Vật liệu Lambert, không bóng đổ, có sương mù.
  - Khoá 30 khung hình/giây.
  - Tự hạ độ phân giải nếu máy vẫn không theo kịp.
- **Va chạm:** bộ xếp chỗ đảm bảo không có vật nào chồng lên nhau hay nằm trên mặt đường. Lưới băm không gian dùng để tìm vật ở gần.
- **Cần gạt:** đẩy khoảng 14 px là đã chạy hết tốc độ; hướng đi được bẻ nhẹ về phía món ngon nhất ngay trước mặt.

Các thông số cân bằng chính nằm ở đầu `src/sim.js` (`GROW` tốc độ lớn, `EAT` ngưỡng nuốt, `BITE_Q`, `SWALLOW_Q`, `GRACE`) và `src/game.js` (`DUR` thời gian, `RANK` mốc hạng, `RIVAL_BAND`, `LA_MAX`, `TIM_EARLY`).

## Chạy, build và kiểm thử

**Chơi ngay:** mở `index.html` bằng trình duyệt (cần mạng để tải three.js và font). Có thể đưa lên GitHub Pages như một trang tĩnh.

**Đưa lên Render:** repo có sẵn `render.yaml`. Trên Render chọn **New → Blueprint**, trỏ tới repo này là xong. Render chỉ xuất bản `index.html` và ảnh xem trước `og.jpg` thành một static site miễn phí, mỗi lần push lên `main` thì tự deploy lại. Nhớ chạy `python3 tools/build.py` và commit `index.html` sau khi sửa `src/`.

**Xem trước khi chia sẻ link:** trang có sẵn thẻ Open Graph và Twitter Card trỏ tới `https://ltd-2005.github.io/cache-lan-plus/`. Gửi link qua Messenger, Zalo, Slack hay Facebook sẽ hiện tiêu đề, mô tả và ảnh `assets/og.jpg` (1200 × 630). Nếu đổi tên miền, sửa các thẻ `og:` và `twitter:` trong `src/head.html`.

**Build:** mã nguồn nằm ở `src/`. Lệnh build ghép chúng thành một file:

```bash
python3 tools/build.py
# -> index.html          bản chơi
# -> build/test.html     bản có móc kiểm thử (window.__ev), dùng cho tests/, sim/ và tools/
```

**Kiểm thử** (Playwright + Chromium chạy WebGL bằng phần mềm):

```bash
pip install -r requirements.txt && python3 -m playwright install chromium
npm install                       # lấy three.js r128 để chạy offline
THREE_JS=node_modules/three/build/three.min.js python3 tools/build.py
python3 tests/smoke.py
```

`tests/smoke.py` kiểm tra:

- dựng thành phố và bắt đầu ván;
- bot chơi thì bóng lớn lên;
- hết giờ thì có toàn cảnh thành phố và lên hạng đúng;
- bị nuốt thì ra hạng D, và hiệu ứng cắn, nuốt có xuất hiện;
- điều khiển bằng bàn phím;
- chế độ đồ hoạ nhẹ;
- xe quay đầu mượt, không giật.

**Sau khi sửa code:**

```bash
python3 tests/golden.py            # ván một người chơi cùng seed phải cho kết quả y hệt; chủ ý đổi lối chơi thì thêm --update
node tests/room.js                 # luật của phòng chơi nhiều người
python3 tests/mp.py                # server thật, mạng trễ giả lập, hai điện thoại chung phòng
node tests/cup.js                  # luật giải đấu, từ 2 tới 56 người
python3 tests/cup.py               # giải đấu trên hai điện thoại và bốn máy giả
python3 tests/board.py             # bảng xếp hạng, với Supabase giả lập
python3 tests/inf.py               # Sinh tồn: teo dần, đợt, bot, kết quả, chơi lại, bảng xếp hạng riêng
python3 tests/ever.py              # Lăn vô tận: thứ tự 15 vùng, bắt đầu từ vùng bất kỳ, nước, mở rộng thế giới, không thua, kết quả, ván 60 giây không đổi
python3 tests/phone.py             # HUD gọn trên điện thoại dọc: không tràn, không chạm nhau, mỗi lúc một thông báo, màn chính vừa một màn hình
python3 tests/lang.py               # 7 ngôn ngữ: đủ bản dịch, tiếng Anh mặc định, vừa màn hình 320×568
python3 tests/boost.py             # boost ở các mốc, kho bóng mở khoá theo kỷ lục
python3 tests/results.py           # màn kết quả: máy quay danh hiệu chỉ hiện ở ván đầu
node tests/load.js 52              # đo tải (xem đầu file); "node tests/load.js cup 50" đấu trọn một giải
python3 tools/dump_kinds.py        # sau khi thêm hoặc đổi cỡ model: cập nhật server/kinds.json
```

**Chụp ảnh tài liệu:**

```bash
python3 tools/shot_gameplay.py docs/media                          # ảnh màn hình điện thoại
python3 tools/shot_map.py docs/media                               # toàn bộ bản đồ
python3 tools/shot_models.py tools/model_sheets.json docs/media    # danh mục model
python3 tools/shot_og.py assets/og.png                            # ảnh xem trước link
```

## App Android (APK)

Cả trò chơi nằm gọn trong một file APK: mã game, three.js và font. App không xin quyền mạng nên chơi được hoàn toàn offline, từ Android 8 trở lên. Phần cần server (chơi cùng bạn bè, bảng xếp hạng) không có trong app.

```bash
npm ci                              # three.js và font, đúng phiên bản đã khoá
python3 tools/build_android.py      # -> build/cache-lan.apk (cần JDK 17+ và Android SDK)
python3 tests/android.py            # ruột của app chạy khi mọi kết nối mạng bị chặn
bash tests/android_device.sh        # cài và mở trên điện thoại hoặc máy ảo đang nối adb
```

Script luôn ghép lại từ `src/`, nên sửa game xong chỉ cần chạy lại là có APK mới. Muốn cài đè lên bản cũ mà giữ kỷ lục thì phải ký cùng một khoá: đặt `ANDROID_KEYSTORE` và `ANDROID_KEYSTORE_PASSWORD` trước khi build. Không đặt thì APK được ký bằng khoá debug của máy. GitHub Actions (**Android app**) tự build và mở thử trên máy ảo ở mỗi lần push.

## Giả lập kết quả người chơi

`sim/player.js` mô phỏng người chơi điện thoại thật (lái bằng cần gạt) ở 3 mức: người mới, trung bình, quen game. Các mức khác nhau ở nhịp đổi hướng, độ lệch tay, lúc lơ đãng, việc né đối thủ và dùng lướt.

```bash
python3 sim/run.py novice,average,skilled 70 4 sim/runs.json   # 210 ván
python3 sim/report.py sim/runs.json                            # tóm tắt kết quả
```

**Mỗi ván** (bản hiện tại, 70 ván mỗi mức):

| Mức | Trung vị | Bị nuốt | Đạt ≥ 25 m | Đạt ≥ 35 m |
|---|---|---|---|---|
| Người mới | 2,8 m | 60% | 0% | 0% |
| Trung bình | 11,6 m | 7% | 4% | 0% |
| Quen game | 33,5 m | 1% | 87% | 41% |

Đây là người chơi giả lập nên kết quả với người thật có thể lệch, nhất là ở nhóm người mới.

## Cấu trúc thư mục

```
index.html              bản chơi đã build (một file)
render.yaml             cấu hình host static site trên Render
src/
  head.html             <title>, meta, toàn bộ CSS
  body.html             khung HTML: HUD, các bảng, nút
  sim.js                phần không dính 3D, dùng chung với server: thông số, quy hoạch thành phố, giao thông
  game.js               game một người chơi: model, vật lý, AI, giao diện
  lang.txt              mọi câu chữ trong 7 ngôn ngữ
  balls.js              kho bóng và cách mở khoá
  boost.js              boost ở các mốc
  mp.js                 chơi nhiều người, phía điện thoại
  board.js              bảng xếp hạng
  inf.js                chế độ Sinh tồn
  ever.js               chế độ Lăn vô tận
db/leaderboard.sql      bảng và hàm trên Supabase cho bảng xếp hạng
server/                 server phòng chơi nhiều người (Node + ws)
assets/og.jpg           ảnh xem trước khi chia sẻ link (Open Graph)
tools/
  build.py              ghép src/ thành index.html và build/test.html
  shot_*.py             chụp ảnh cho tài liệu
tests/
  smoke.py              kiểm thử tự động
  bot.js                bot lái bóng dùng trong kiểm thử và chụp ảnh
sim/
  player.js             mô phỏng người chơi điện thoại
  run.py, report.py     chạy giả lập và tóm tắt kết quả
  runs.json             kết quả 210 ván gần nhất
docs/media/             ảnh trong README
```

## Ghi công và giấy phép

Mã nguồn được phát hành theo giấy phép **GNU General Public License v3.0**, xem [LICENSE](LICENSE).

- **three.js** r128 (giấy phép MIT), tải từ cdnjs khi chạy, không nằm trong repo.
- **Font Space Mono và IBM Plex Mono** (SIL Open Font License), tải từ Google Fonts.
- **Phong cách đồ hoạ 3D low-poly** tham khảo game [Rune Race](https://github.com/QingTian1927/rune-race).
