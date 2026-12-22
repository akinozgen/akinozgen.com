# Bora · Gece Vardiyası

İki bölümlük piksel macera. **Depo 07**'de eksik sigortayı bulup panoya takar, açılan kepenkten kıyıya
çıkarsın. **Son Vapur**'da Poyraz, Tarçın ve Pamuk'u bulup son vapura yetiştirirsin.
Doğrudan sahilden başlamak için adresin sonuna `#sahil` ekle.

| Girdi | İşlev |
| --- | --- |
| WASD, Shift, C | Yürü, koş, eğil |
| Fare | Bak ve feneri yönelt |
| E | Etkileş |
| F | Feneri aç veya kapat |
| Sol tık | Sahilde ışık at |
| Boşluk veya sağ tık | Sahilde atıl |
| Esc, M | Sahilde duraklat, sesi aç veya kapat |
| H, V | Efektler, hareket arşivi |

Dokunmatik ekranda solda sürükleyerek yürünür, sağda sürükleyerek bakılır.

## Geliştirme

`pnpm --filter @akinozgen/bora dev` sayfayı açar, `build:site` derleyip `public/games/bora/` altına yazar,
`test` hareket ve oyun kurallarını sınar.

Sayfanın çerçevesi (`src/TopBar.tsx`, `src/styles.css`) diğer oyunlarla ortaktır: bölümler, hesap, ses, yardım.
Oyun `.stage` içindeki iki tuvalde çalışır. İkisi `src/game/bridge.ts` üzerinden konuşur. Hesap ya da yardım
penceresi açıkken klavye oyuna gitmez, sahil duraklar. Rekor hesaba değil, tarayıcıya kaydedilir.

- `src/game/main.js` depo, karakter, ışık ve girdi; `coast.js` sahilin çizimi; `district.mjs` sahilin
  kuralları; `collision.mjs` çarpışma; `ui.js` oyun içi arayüz; `music.js` tarayıcıda üretilen ses.
- `art/bora.png` 96 × 96 piksellik karelerden oluşan ana atlastır, `src/game/animations.json` karelerin
  sürelerini ve fenerin yerini tutar.
- `art/move_*.png` bakış ve hareket yönü ayrı seçilebilen adım atlaslarıdır; fenerin bu karelerdeki yeri
  `src/game/sockets.json` içindedir.
