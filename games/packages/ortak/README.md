# Ortak

Oyuncu beş ifadenin başına aynı kelimeyi getirir. İlk ipucu açıktır ve kutular harf sayısını gösterir. Her yanlış tahmin veya pas bir hak götürür, sıradaki kartı ve bir yardım daha açar. Beşinci kartta pas geçilemez.

| Kart | Yardım |
| --- | --- |
| 1 | Harf sayısı kadar kutu |
| 2 | Konu |
| 3 | İlk harf |
| 4 | Kısa tarif |
| 5 | Son harf. İki harfli cevaplarda yeni harf açılmaz. |

Sıra `src/client.ts` içindeki `AIDS` ile belirlenir. Sunucu yalnızca o kartta açılmış yardımları gönderir. Tarayıcı, kutulara uymayan bir tahmini göndermeden reddeder ve hak düşmez.

| Sıra | İpucu | Çözüm |
| --- | --- | --- |
| 1 | ___ yığını | kum yığını |
| 2 | ___ torbası | kum torbası |
| 3 | ___ ocağı | kum ocağı |
| 4 | ___ fırtınası | kum fırtınası |
| 5 | ___ saati | kum saati |

## Veri

- [dict.json](data/dict.json) elle hazırlanmış 400 cevap ve 2.820 ifadeyi içerir. Her cevabın beş ipucu grubu vardır. Her gruptaki ilk ifade günlük seçimdir.
- [hints.json](data/hints.json) her cevap için bir konu ve bir tarif içerir: `"kum": ["Doğa", "Plajda ayağına yapışan ince, sarı zerreler."]`. Konu en az üç cevapta ortak olmalı. Tarif en fazla 48 karakterlik tek bir cümledir. Cevabı, cevabın başladığı kelimeleri ve o cevabın kartlarındaki kelimeleri içeremez. Test, kartlardaki kelimelerin çekimli hâllerini ilk dört harfe bakarak yakalar. Bu dosya soru sırasını etkilemez.
- [questions.json](data/questions.json) doğrudan kullanılabilecek soruları içerir. Her sorunun tek kelimeden oluşan bir `answer` alanı ve gösterim sırasıyla beş metin içeren bir `clues` dizisi vardır.

`daily` dizisinde 400 ayrı cevap vardır. `extra` dizisinde aynı cevaplarla kurulmuş 1.415 farklı soru daha bulunur. Aynı beş ipucunun yer değiştirmesi yeni soru sayılmaz. Her gruptan bir ipucu seçilir.

```js
const { daily, extra } = questions;
const endless = [...daily, ...extra];

const today = daily[dayIndex % daily.length];
const next = endless[turnIndex % endless.length];
```

İki sayaç da sıfırdan başlar. Günlük başlangıç tarihi 15 Aralık 2026. Uygulama oyuncunun yerel gününü kullanır. Tüm havuz sırayla oynandığında aynı cevap arasında en az 12, aynı ipucu arasında en az 6 başka soru vardır. Bu aralıklar sona gelince başa dönüldüğünde de sınanır. Sonsuz mod rastgele bir sıradan başlar ve günlük cevabı taşıyan soruları atlar. Sorular sunucudadır. Oyun bitene kadar tarayıcı yalnızca açılmış ipuçlarını alır.

## Düzenleme

Örnek bir sözlük kaydı aşağıdaki gibi görünür.

```json
{
  "kum": [["yığını"], ["torbası", "tanesi", "tepesi"], ["ocağı"], ["fırtınası", "kalesi"], ["saati"]]
}
```

Bu kayıt 1 × 3 × 1 × 2 × 1 = 6 soru üretir. İlki günlük, kalan beşi ek havuzdadır. Yeni bir seçenek eklerken diğer dört gruptaki tüm seçeneklerle birlikte dene. Son ipucunda ayırt edici bir ifade kullan. Cevap her ipucunun önüne bir boşlukla, ek almadan gelebilmeli.

Bu dizinde Node.js 24 ile çalıştırılabilir. Ek paket veya ağ erişimi gerekmez.

```sh
node scripts/build.mjs
node --test test/*.test.mjs
```

Üretici, ilk sürümdeki sırayı korumak için sıralamada cevabı ve 2., 4. ve 5. ipuçlarını temel alır. Tekrar kontrolüne beş kartın tümü girer. Sözlüğü değiştirmek günlük sırayı değiştirebilir. Yayına aldıktan sonra geçmiş günler için kullanılan diziyi sakla.

## Denetim

- Cevaplar [Harfiyen'in kelime listesi](../harfiyen/data/README.md) ile karşılaştırılır. Tahmin kabulünde de aynı liste kullanılabilir. Örneğin ikinci ipucuna uyan “çöp” geçerli bir kelimedir. Bu soruda hedef “kum”dur.
- Karşılaştırma [Harfiyen'in Türkçe alfabesini](../harfiyen/src/alphabet.ts) kullanır. “KÂĞIT” ve “kağıt” eşleşir. “ı” ile “i” ayrı harflerdir. Gösterimde şapkalar korunur.
- Denetim, beş ifadeyle de eşleşen ikinci bir cevap bulursa durur. Bu kontrol kayıtlı ifadelerle sınırlıdır. Gündelik dilde başka bir yanıt da kulağa doğal gelebilir.
- Bitişik yazım kontrolünde iki parçanın birleşimi Harfiyen'de tek kelime olarak geçiyorsa kayıt incelemeye ayrılır. Yazım için [TDK'nin ayrı yazılan birleşik kelimeler kılavuzuna](https://tdk.gov.tr/icerik/yazim-kurallari/ayri-yazilan-birlesik-kelimeler/) başvurulabilir.

İlk havuz ayrıca [Güncel Türkçe Sözlük'ün bu arşivindeki](https://github.com/anezih/guncel-turkce-sozluk-kindle-kobo-stardict/blob/c4ef2076769fe9b856c18188a248441e9aa3ec10/src/gts.json.tar.gz) madde başları ve deyimlerle olası ikinci cevaplar açısından denetlendi. Bu isteğe bağlı kontrol ek soru üretmez. Arşiv klasöre dahil değildir. Yerel bir kopyayla tekrarlamak için aşağıdaki komut kullanılabilir.

```sh
tar -xOzf gts.json.tar.gz gts.json | node scripts/build.mjs --gts
```
