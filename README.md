# Cam Kalınlık Önizleme

Optisyenin tablette, telefonda veya bilgisayarda müşteriye gözlük camının ne kadar kalın olacağını 3B olarak gösterdiği uygulama. İnternet gerekmez.

## Kullanım
- **En kolay yol:** `docs/index.html` dosyasını tarayıcıda açın. Her şey bu tek dosyanın içinde (3B motoru dahil), internet istemez.
- **Tablete uygulama gibi kurmak:** `docs` klasörünü herhangi bir web adresine (ör. kendi siteniz) yükleyin, tabletten bir kez açın, "Ana ekrana ekle" deyin. Bundan sonra internet olmadan da açılır (PWA).

## Özellikler
- Sağ/sol göz için SPH, CYL, AKS girişi (iki gözü bağlama)
- 6 cam indisi (1.50 – 1.74): her indis için kenar kalınlığı, ağırlık ve "% daha ince" karşılaştırması
- Çerçeve tipi (metal / kemik / çerçevesiz), 8 şekil, renkler, çerçeve kalınlığı
- Ölçüler: cam genişliği, yüksekliği, köprü, PD (optik merkez kaydırması hesaba katılır)
- Görünümler: Gözlük 3B, tek cam, gerçek oranlı 2B kesit; kamera açıları (eğik, ön, üst, sağ/sol yan)
- "0'dan canlandır": cam kalınlığının dereceyle birlikte artışını animasyonla gösterir
- Renkli kalınlık haritası, mağaza adı ayarı; ayarlar cihazda saklanır

## Web sitesine gömme
```html
<iframe src="https://SITENIZ/cam/index.html?embed=1&sph=-4&cyl=-1&axis=90&idx=1.60&shape=oval"
        style="width:100%;height:720px;border:0" allow="fullscreen"></iframe>
```
Parametreler: `sph, cyl, axis` (iki göz), `sagSph, sagCyl, sagAks, solSph, solCyl, solAks`, `idx` (1.50/1.56/1.59/1.60/1.67/1.74),
`shape` (oval, yuvarlak, dikdortgen, kare, pilot, kedigozu, altigen, sekizgen), `frame` (metal, acetate, rimless),
`view` (glasses, single, xsec), `a, b, dbl, pd`, `shop`, `embed=1` (mağaza adını ve Ayarlar sekmesini gizler).

Hesap motoru (`src/lens.js`) arayüzden bağımsızdır; sitede ayrı bir hesaplayıcı olarak da kullanılabilir.

## Hesap hakkında
Değerler **yaklaşık tahmindir**: menisküs cam, standart baz eğrisi (Vogel kuralı), eksi camda indise göre tipik merkez kalınlığı, artı camda 1 mm en ince kenar, silindir için meridyen gücü. Kesin değerler için cam üreticisinin hesabı esas alınır.

## Geliştirme
```
npm install
node build.mjs      # docs/ klasörünü üretir
node serve.mjs      # http://localhost:5178
```

## Yüz modelleri
"Yüz" sekmesindeki 8 hazır kafa (4 kadın, 4 erkek), [MakeHuman](https://static.makehumancommunity.org/about/license.html) projesinin CC0 lisanslı temel modeli, saç, kaş, göz ve ten dokularından `tools/build-heads.mjs` ile üretilir ve `docs/heads.js` dosyasına yazılır. Bu dosya yalnızca "Yüz" bölümü açıldığında yüklenir ve çevrimdışı kullanım için önbelleğe alınır.

## Fotoğraftan yüz
"Yüz" sekmesinde müşterinin fotoğrafı çekilir veya galeriden seçilir. Google MediaPipe Face Landmarker (Apache 2.0) cihaz içinde yüzün 478 noktasını bulur; seçili hazır kafa bu noktalara göre şekillendirilir, ten tonu ve yaklaşık PD (iris çapı ≈ 11,7 mm varsayımıyla) fotoğraftan çıkarılır. Fotoğraf hiçbir yere gönderilmez ve saklanmaz. Motor ve model `docs/mp/` altındadır (~13,5 MB), ilk kurulumda önbelleğe alınır.
