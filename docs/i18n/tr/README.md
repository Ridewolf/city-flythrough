<!-- docs-i18n: generated translation — do not edit by hand.
     locale: tr
     source: README.md (ce5b8e633fc3e66e)
     model: claude-haiku-5-5
     generated: 2026-12-09T16:08:24.832Z
     Edit README.md and re-run `docs-i18n translate` instead. -->

> 🌐 This is a generated translation. The canonical document is [README.md](../../../README.md).

<!-- docs-i18n:switcher -->
<p align="center"><sub><a href="../../../README.md">English</a> · <a href="../ru/README.md">Русский</a> · <a href="../ro/README.md">Română</a> · <a href="../de/README.md">Deutsch</a> · <a href="../es/README.md">Español</a> · <a href="../fr/README.md">Français</a> · <a href="../it/README.md">Italiano</a> · <a href="../pt/README.md">Português</a> · <a href="../uk/README.md">Українська</a> · <a href="../pl/README.md">Polski</a> · <b>Türkçe</b> · <a href="../sv/README.md">Svenska</a> · <a href="../nl/README.md">Nederlands</a> · <a href="../el/README.md">Ελληνικά</a> · <a href="../ar/README.md">العربية</a> · <a href="../he/README.md">עברית</a></sub></p>
<!-- /docs-i18n:switcher -->

<div align="center">
  <picture>
    <source media="(prefers-color-scheme: dark)" srcset="https://raw.githubusercontent.com/Ridewolf/city-flythrough/main/docs/logo-white.png">
    <img src="https://raw.githubusercontent.com/Ridewolf/city-flythrough/main/docs/logo-dark.png" alt="Ridewolf" width="260">
  </picture>
  <h1>@ridewolf/city-flythrough</h1>
  <p>Düz bir 2D tuvalde, canlı trafikle birlikte hacimli, prosedürel bir şehir.<br>
  Her biçimde bölgeler, otoyollar ve kavşaklar, sokak olayları,<br>
  gündüz ve gece, ve uyarlanabilir performans. Sıfır bağımlılık.</p>
</div>

<p align="center">
  <a href="https://github.com/Ridewolf/city-flythrough/actions/workflows/ci.yml"><img alt="CI" src="https://github.com/Ridewolf/city-flythrough/actions/workflows/ci.yml/badge.svg"></a>
  <a href="https://www.npmjs.com/package/@ridewolf/city-flythrough"><img alt="npm" src="https://img.shields.io/npm/v/@ridewolf/city-flythrough"></a>
  <img alt="TypeScript" src="https://img.shields.io/badge/TypeScript-strict-3178c6">
  <img alt="Canvas" src="https://img.shields.io/badge/renders%20to-2D%20canvas-e8842c">
  <img alt="Dependencies" src="https://img.shields.io/badge/dependencies-0-3fb950">
  <a href="LICENSE"><img alt="license" src="https://img.shields.io/badge/license-MIT-blue"></a>
</p>

---

<p align="center">
  <img src="https://raw.githubusercontent.com/Ridewolf/city-flythrough/main/docs/demo.gif" width="680"
       alt="The camera drifting over the city by day, then by night: towers standing up from their blocks, a motorway on a viaduct, cars queueing at lights">
</p>

Sonsuz bir şehrin üzerinde, hafif bir açıyla yukarıdan görülen bir kamera süzülür; böylece binalar duvar ve çatılarıyla yükselir, arabalar onların arkasından geçer. Bölgeler her biçimde çokgendir: halka yollar ve bulvarlardan oluşan yuvarlak bir bölge, üçgen bloklar, bir köşegenle kesilmiş bir ızgara, yaya kalbi olan eski bir şehir merkezi, döngü ve çıkmaz sokaklardan oluşan banliyöler, fabrikalar, parklar. Otoyollar üzerlerinden viyadüklerle geçer; rampalar ve yonca yapraklı kavşaklar vardır. Arabalar şeritlerinde kalır, kırmızı ışıkta sıra bekler, döner kavşaklarda yol verir, rampalardan birleşir. Arada bir bir şeyler olur: bir arıza ve çekici, polis ve ambulans eşliğinde bir kaza, bir yangın, bir polis kovalamacası, bir sokak yarışı, yol çalışması. Gündüzleri güneşli bir maketten ibarettir; geceleyin pencereler, sokak lambaları ve farlar yanar.

Bunların hiçbiri kaydedilmez ya da uydurulmaz. Koordinatların saf bir fonksiyonu olan bir dünya üzerinde çalışan **gerçek bir mikro-simülasyondur**; bu yüzden sonsuza dek çalışır, hiçbir şey saklamaz ve asla tekrarlanmaz.

Üretimdeki bir mobilite uygulaması için kilit ekranı arka planı olarak yapıldı; paylaşmaya değer, eğlenceli bir mühendislik türü olduğu anlaşıldığı için ayrıca çıkarıldı.

## Hızlı başlangıç

```bash
bun add @ridewolf/city-flythrough
```

```ts
import { createCityFlythrough } from '@ridewolf/city-flythrough';

const flythrough = createCityFlythrough(document.querySelector('canvas'), {
  theme: 'dark',      // the city at night; 'light' is the city by day. Switch live with setTheme()
  minimal: false,     // true → fewer cars, no street events, 30 fps: for a quiet background
});
flythrough.start();
```

Ya da paketlenmiş demoyu çalıştırın: `bun run build && bunx serve .` →
[examples/demo.html](examples/demo.html).

## Neden ilginç

- **Bir ızgara değil, bir sokak grafiği.** Bölgeler, titretilmiş tohum noktaları üzerindeki bir Voronoi diyagramının hücreleridir ve her biri sokaklarını kendi planına göre döşer: radyal, üçgen, ızgara, eski şehir, banliyö, fabrika, park. Aralarındaki bulvarlar düzensiz açılarla Y ve X kavşaklarında buluşur. Bir bölge yalnızca kendi tohumundan ve komşularınınkinden kurulur; bu yüzden sonsuz grafiğin herhangi bir parçası herhangi bir sırayla yeniden kurulabilir ve aynı sonucu verir.
- **Otoyollar ve kavşaklar.** İki yükseklikte iki aile viyadük. Bir otoyol bir bulvarı kestiğinde, altında sinyalli kavşaklardan oluşan bir elmas kavşak olabilir; iki otoyol buluştuğunda ise bir yonca yaprağı kavşağı olur; döngüleri daireye yumuşakça bağlanır ve rampaları düz biçimde kirişe birleşir.
- **Hacim.** Bir kare katmanlar halinde, alttan yukarı çizilir: zemin, düz seviyedeki arabalar, binalar (arabaları arkalarında gizler), alçak kirişler ve arabaları, yüksek kirişler ve arabaları, sonra duman ve bulutlar.
- **Dürüst trafik.** Her kavşak boyunca bağlantı eğrileriyle şeritler, araba takibi, kırmızı ışıklar, T kavşaklarında ve döner kavşaklarda yol verme, boşluk kontrollü birleşmeler ve şerit değişiklikleri, sirenler için kenara çekilme. Arabalar ve bulutlar yalnızca karenin dışında belirir ve ayrılır; böylece ekranda hiçbir şey aniden çıkmaz ya da kaybolmaz.
- **Sokak olayları.** Rastgele, dakikada birkaç tane: bir arıza, bir kaza, bir yangın, bir polis kovalamacası, bir sokak yarışı, bir ambulans seferi, bir şeridi kapatan yol çalışması. Müdahale ekipleri grafik boyunca olay yerine sürer. `events: false` bunları kapatır; `minimal` de öyle.
- **Çoğu kısım hareketsiz kaldığı için hızlı.** Zemin, binalar ve viyadükler bir kez karolara boyanır ve alt piksel ofsetlerinde kopyalanır; böylece kamera titremeden kayar; parıltılar ve bulutlar sprite'tır. Buna ek olarak: cihaza göre trafiği ve DPR sınırını ölçekleyen bir bağlama anı ölçümü, ısınma sorun olursa arabaları azaltan bir çalışma zamanı koruması, bir kare sınırı, tuval gizlendiğinde duraklama ve `prefers-reduced-motion` altında tek bir statik kare.
- **Yapısı gereği test edilebilir.** Tüm rastgelelik enjekte edilen bir RNG üzerinden akar. Test takımı tohumlanmış trafiği sürer ve gerçek değişmezleri doğrular: ışıklar aynı anda iki kesişen yola yeşil olmaz; görüş alanında hiçbir araba ya da bulut doğmaz veya bırakılmaz; müdahale ekipleri ekran dışından gelir; her olay türü oynar ve temizlenir; yonca yaprağı birleşmesi yığılmaz.

## API

| Dışa aktarım | Amaç |
| --- | --- |
| `createCityFlythrough(canvas, options)` | Tam arka plan: `start` / `stop` / `setTheme` / `destroy`, ayrıca canlı `traffic` ve `clouds` tutamaçları. |
| `Traffic`, `Clouds` | Simülasyon, başsız (headless) olarak kullanılabilir; testler bunu böyle çalıştırır. |
| `Renderer`, `DAY`, `NIGHT` | Oluşturucu ve iki görünüm: kendi döngünüzü getirin ya da kendi `Look`. |
| `net`, `Net` | Sokak grafiği: yollar, kavşaklar, şeritler; konumun saf fonksiyonları olarak. |
| `TileLayer`, `defaultCanvasFactory` | Karo önbelleği; hareket etmeyen her katman için yeniden kullanılabilir. |
| `measurePerfFactor`, `dprCapFor` | Cihaz ölçümü; her tuval sahnesi için yeniden kullanılabilir. |
| `agentDrawPos` | Bir arabanın dünya koordinatlarında nerede boyandığı; renderer ile uyumlu olması gereken kaplamalar için. |

Seçenekler: `minimal`, `theme` / `look`, `events`, `rng` (belirleyici sahneler),
`respectReducedMotion`, `cache`, `pauseWhenHidden` ve `onOverlay`.

### Sahnenin üzerine çizim

`onOverlay` her işlenen karede, sahneden sonra, bağlam zaten **dünya koordinatlarında** olacak şekilde bir kez çalışır; böylece `agentDrawPos(car)` o arabanın çizildiği yere düşer ve görüntü alanı aritmetiğine gerek kalmaz:

```ts
createCityFlythrough(canvas, {
  onOverlay: (ctx, { dt, agents }) => {
    const car = agents[0];
    if (!car) return;
    const { px, py } = agentDrawPos(car);
    ctx.fillText('42 km/h', px, py - 14);
  },
});
```

Dönüşüm, cihaz için bir ölçek ile bir öteleme olduğundan metin ve çizgi genişlikleri CSS piksel boyutlarını korur. Kareler arasında kalıcı olan her şey `dt` üzerinde ilerlemeli ve konusu `agents` dışına çıktığında onu bırakmalıdır: arabalar ekran dışına çıktıktan sonra serbest bırakılır; bunun ötesinde tutulan bir tutamaç, sahnenin artık çizmediği bir arabaya bir kaplamayı sabitler.

### 0.2 sürümünden yükseltme

Altındaki şehir yenidir, bu yüzden düşük seviye API değişti; arka planın kendi API'si değişmedi. `createCityFlythrough`, `theme`, `setTheme`, `minimal`, `onOverlay`, `agentDrawPos` ile bir ajanın `color` ve `mode` çağrıları eskisi gibi çalışır.

- `fly.sim` artık `fly.traffic`, `fly.sky` ise artık `fly.clouds`.
- `palette` seçeneği artık `look` (bir `Look`, örneğin `DAY` ya da `NIGHT`).
- Izgara dünyası ve onun renderer'ı kaldırıldı: `TrafficSim`, `Sky`, `renderFrame`,
  `PALETTE_DARK`, `PALETTE_LIGHT`, `roadInfo`, `lightGreen`, `blockKind` ve ızgara fonksiyonlarının geri kalanı. Bunların yerine `Traffic`, `Clouds`, `Renderer` ve `net` kullanın.
- Artık uçak yok.

## Performans

**Tarayıcıda.** Apple M4 üzerinde Chrome, gerçek kare döngüsünün bir CDP izi; her iş parçacığında kare başına süre, çalıştırma başına beş saniye:

| Sahne | GPU süreci | Ana iş parçacığı | Düşen kareler |
| --- | --- | --- | --- |
| Dizüstü 1440×900 @2×, gece | 16.2 → 1.7 ms | 0.7 → 1.8 ms | 9 → 0 |
| Dizüstü 1440×900 @2×, gündüz | 15.7 → 1.8 ms | 0.7 → 1.7 ms | 10 → 0 |
| Telefon 390×844 @3×, CPU 4× yavaşlatılmış | 8.4 → 0.4 ms | 1.3 → 1.6 ms | 0 → 0 |

Okun solundaki değer 0.2'dir; bu sürüm her karede her yolu, binayı ve ağacı yeniden çiziyordu. Sağdaki değer bu sürümdür. Bir kare artık çoğunlukla karo kopyalamasından oluştuğu için GPU işi dokuz ila on dokuz kat azaldı. Ana iş parçacığı biraz daha fazla çalışır, çünkü simülasyon daha zengindir (bir sokak grafiği, daha fazla araba, sokak olayları) ve kamera yeni zemine ulaştıkça karolar boyanır.

**Kendi işimiz**, [mitata](https://github.com/evanwashere/mitata) ile aynı makinede ölçüldü, Bun 1.3 (`bun run bench`, tohumlanmış trafik, şehir merkezinde 1280×800 görünüm):

| Ne | Süre |
| --- | --- |
| `Traffic.step`, 40 / 80 / 140 araba | 183 / 322 / 470 µs |
| `Renderer.draw`, 80 araba, gündüz / gece | 227 / 163 µs |
| Tek 512 piksellik karo: zemin / binalar / viyadükler | 389 / 483 / 406 µs |

**Bunları dürüstçe okuyun.** Buradaki çizim işlem yapmayan bir bağlama karşı çalışır; yani ölçtüğünüz şey GPU'nun raster işlemi değil, bizim JavaScript'imizdir. Bir karonun bedeli, kamera onu ilk ihtiyaç duyduğunda bir kez ödenir; görünümün hemen dışındaki halka, kare başına 4 ms bütçe içinde önceden boyanır; böylece yeni zemine uçmak takılmaya yol açmaz. Simülasyon artık daha büyük payı taşıyor: 140 arabada 60 Hz'deki 16.7 ms'lik bir karenin yaklaşık yarım milisaniyesini alır. Uyarlanabilir bütçenin yalnızca çözünürlüğü değil araba sayısını da ölçeklendirmesinin nedeni budur.

## Belgeler

- [Simülasyon](docs/simulation.md): sokak grafiği, trafik ve olayları ile performans sınırları.

## Bunu neden yaptık

[Ridewolf](https://ridewolf.com) operatör uygulamasının, video varlıkları göndermeden ve pili tüketmeden canlı hissettiren bir kilit ekranına ihtiyacı vardı. Yanıt prosedürel bir şehirdi; "arabalar ışıklarda durmalı" ile "girenler halkaya yol vermeli" arasında bir yerde, sessizce görüşü olan bir trafik simülasyonuna dönüştü. Sonradan bölgeler, otoyollar ve bir gece vardiyası eklendi. Hâlâ uyarlanabilir canvas performansının en sevdiğimiz demosu olarak hizmet veriyor.

## Katkıda bulunma

Katkılar memnuniyetle karşılanır; özellikle yeni bölge planları, araç davranışları, sokak olayları ve görünümler. Bkz. [katkı rehberi](https://github.com/Ridewolf/.github/blob/main/CONTRIBUTING.md).
Bir PR açmadan önce `bun test`, `bun run lint`, `bun run typecheck` çalıştırın. Güvenlik sorunları için [SECURITY.md](https://github.com/Ridewolf/.github/blob/main/SECURITY.md); bunları asla herkese açık bir issue olarak açmayın.

## Lisans

[MIT](LICENSE) © [Ridewolf](https://ridewolf.com)
