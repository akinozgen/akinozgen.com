# deutschlab

Almanca artikelleri Türkçe anlatan oyun: kısa derslerle der, die, das, sonra pekiştiren oyunlar.

Oyunun kendisi ayrı bir depoda yazılıyor ve orada derleniyor. Bu klasör yalnızca sitedeki çerçevesi: ailenin üst
çubuğu (ad, oyunun dört bölümü, hesap, tema), altında aynı adresten açılan bir iframe ve kaynak satırı.

- Oyunun derlemesi `public/games/deutschlab/oyun/` altında durur. `?cerceve=1` ile açılınca kendi başlığını
  gizler, temayı ailenin `games:theme:v1` anahtarından alır ve `../aile.css`'i kendi stilinin arkasından yükler.
- `public/aile.css` oyunun görünümünü ailenin diline çeker. Çoğunlukla oyunun `:root` token'larını ezer; der, die,
  das renklerine dokunmaz.
- Çerçeve oyunun adresindeki hash'i okur ve yazar: sekmeler oyunun rotalarını açar, sayfanın adresi oyunun
  rotasını izler. Kayıt oyunun kendi `localStorage` anahtarında, sitenin adresinde kalır; sunucuya bir şey gitmez.

## Geliştirme

- `pnpm --filter @akinozgen/deutschlab dev` çerçeveyi açar, `/oyun/` altında `public/games/deutschlab/oyun/`'u sunar.
- `ARTIKEL_REPO=<oyunun deposu> scripts/fetch-game.sh <commit>` oyunu o commit'ten temiz bir klonda derler ve
  `public/games/deutschlab/oyun/`'a koyar.
- `build:site` çerçeveyi derler ve oyunun klasörüne dokunmadan `public/games/deutschlab/` altına yazar.
- `test` sekmelerin rotalarla eşleşmesini sınar.

Kelime listesi Wiktionary verisinden düzenlendi (CC BY-SA 4.0); yazı tipi Sofia Sans (SIL Open Font License). İkisi
de sayfanın altında yazılı.
