<!-- docs-i18n: generated translation — do not edit by hand.
     locale: nl
     source: README.md (ce5b8e633fc3e66e)
     model: claude-haiku-5-5
     generated: 2026-12-09T16:08:24.833Z
     Edit README.md and re-run `docs-i18n translate` instead. -->

> 🌐 This is a generated translation. The canonical document is [README.md](../../../README.md).

<!-- docs-i18n:switcher -->
<p align="center"><sub><a href="../../../README.md">English</a> · <a href="../ru/README.md">Русский</a> · <a href="../ro/README.md">Română</a> · <a href="../de/README.md">Deutsch</a> · <a href="../es/README.md">Español</a> · <a href="../fr/README.md">Français</a> · <a href="../it/README.md">Italiano</a> · <a href="../pt/README.md">Português</a> · <a href="../uk/README.md">Українська</a> · <a href="../pl/README.md">Polski</a> · <a href="../tr/README.md">Türkçe</a> · <a href="../sv/README.md">Svenska</a> · <b>Nederlands</b> · <a href="../el/README.md">Ελληνικά</a> · <a href="../ar/README.md">العربية</a> · <a href="../he/README.md">עברית</a></sub></p>
<!-- /docs-i18n:switcher -->

<div align="center">
  <picture>
    <source media="(prefers-color-scheme: dark)" srcset="https://raw.githubusercontent.com/Ridewolf/city-flythrough/main/docs/logo-white.png">
    <img src="https://raw.githubusercontent.com/Ridewolf/city-flythrough/main/docs/logo-dark.png" alt="Ridewolf" width="260">
  </picture>
  <h1>@ridewolf/city-flythrough</h1>
  <p>Een procedurele stad in volume, met levendig verkeer, op een gewoon 2D-canvas.<br>
  Wijken van elke vorm, snelwegen en knooppunten, straatgebeurtenissen,<br>
  dag en nacht, en adaptieve prestaties. Nul afhankelijkheden.</p>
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

Een camera drijft over een eindeloze stad, van bovenaf gezien onder een lichte hoek, zodat de gebouwen overeind staan met muren en daken en de auto's erachter langskomen. Wijken zijn veelhoeken van elke vorm: een ronde met ringwegen en lanen, driehoekige blokken, een raster doorsneden door een diagonaal, een oude binnenstad met een voetgangershart, buitenwijken met lussen en doodlopende straten, bedrijventerreinen, parken. Snelwegen zwaaien erover heen op viaducten, met diamantknooppunten en klaverbladen. Auto's blijven in hun rijstroken, staan in de rij voor rood licht, verlenen voorrang bij rotondes en voegen in vanaf de opritten. Af en toe gebeurt er iets: een pech en een takelwagen, een ongeval met politie en ambulance, een brand, een politieachtervolging, een straatrace, wegwerkzaamheden. Overdag is het een zonovergoten maquette; 's nachts gaan de ramen, straatlantaarns en koplampen aan.

Niets hiervan wordt opgenomen of nagemaakt. Het is een **echte micro-simulatie** over een wereld die een pure functie van coördinaten is, dus ze draait eeuwig, slaat niets op en herhaalt zich nooit.

Gebouwd als vergrendelscherm-achtergrond voor een productie-mobiliteitsapp; losgemaakt omdat het bleek om het leuke soort engineering te gaan dat het delen waard is.

## Snelstart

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

Of draai de meegeleverde demo: `bun run build && bunx serve .` →
[examples/demo.html](examples/demo.html).

## Wat het interessant maakt

- **Een straatgraaf, geen raster.** Wijken zijn de cellen van een Voronoi-diagram over gejitterde zaadpunten, en elke wijk legt zijn straten aan volgens een eigen plan: radiaal, driehoekig, raster, oude stad, buitenwijk, bedrijventerrein, park. De boulevards ertussen komen samen in Y- en X-splitsingen onder ongelijke hoeken. Een wijk wordt alleen opgebouwd uit het eigen zaad en dat van de buren, dus elk deel van de eindeloze graaf kan in elke volgorde opnieuw worden opgebouwd en komt hetzelfde uit.
- **Snelwegen en knooppunten.** Twee soorten viaducten op twee hoogtes. Waar een snelweg een boulevard kruist, kan eronder een diamant liggen met gesignaleerde kruispunten; waar twee snelwegen samenkomen, een klaverblad, met lussen die soepel in de cirkel overgaan en opritten die gelijkvloers in het dek opgaan.
- **Volume.** Een beeld wordt in lagen getekend, van onder naar boven: de grond, de auto's op maaiveldniveau, de gebouwen (die de auto's erachter verbergen), het lage dek en zijn auto's, het hoge dek en zijn auto's, daarna rook en wolken.
- **Eerlijk verkeer.** Rijstroken met verbindingsbochten door elk knooppunt, auto's die elkaar volgen, rood licht, voorrang verlenen bij T-splitsingen en rotondes, invoegen en rijstrookwissels na controle van de opening, opzijgaan voor sirenes. Auto's en wolken verschijnen en verdwijnen alleen buiten het beeld, zodat niets op het scherm plotseling opduikt of verdwijnt.
- **Straatgebeurtenissen.** Willekeurig, een paar per minuut: een pech, een ongeval, een brand, een politieachtervolging, een straatrace, een ambulancerit, wegwerkzaamheden die een rijstrook afsluiten. Hulpdiensten rijden langs de graaf naar de plek. `events: false` schakelt ze uit; `minimal` ook.
- **Snel omdat het meeste stilstaat.** De grond, de gebouwen en de viaducten worden één keer in tegels geschilderd en op subpixel-offsets geblit, zodat de camera glijdt zonder te schudden; gloed en wolken zijn sprites. Daarbovenop: een benchmark bij het opstarten die het verkeer en de DPR-limiet schaalt naar het apparaat, een runtime-bewaking die auto's laat vallen als het te heet wordt, een framelimiet, een pauze als het canvas verborgen is, en één statisch beeld onder `prefers-reduced-motion`.
- **Testbaar door opzet.** Alle willekeur loopt via een geïnjecteerde RNG. De testsuite draait gezaaid verkeer en controleert echte invarianten: lichten worden nooit tegelijk groen voor twee kruisende wegen, er wordt geen auto of wolk geboren of losgelaten binnen het beeld, hulpdiensten komen van buiten het beeld, elk soort gebeurtenis speelt zich af en wordt opgeruimd, een klaverbladinvoeging loopt niet vast.

## API

| Export | Doel |
| --- | --- |
| `createCityFlythrough(canvas, options)` | De volledige achtergrond: `start` / `stop` / `setTheme` / `destroy`, plus de live handles `traffic` en `clouds`. |
| `Traffic`, `Clouds` | De simulatie, bruikbaar zonder scherm (zo draaien de tests haar). |
| `Renderer`, `DAY`, `NIGHT` | De renderer en de twee looks: breng je eigen loop mee, of je eigen `Look`. |
| `net`, `Net` | De straatgraaf: wegen, knooppunten, rijstroken, als pure functies van positie. |
| `TileLayer`, `defaultCanvasFactory` | De tegelcache, herbruikbaar voor elke laag die niet beweegt. |
| `measurePerfFactor`, `dprCapFor` | De apparaatbenchmark, herbruikbaar voor elke canvasscène. |
| `agentDrawPos` | Waar een auto wordt geschilderd, in wereldcoördinaten, voor overlays die moeten overeenkomen met de renderer. |

Opties: `minimal`, `theme` / `look`, `events`, `rng` (deterministische scènes),
`respectReducedMotion`, `cache`, `pauseWhenHidden` en `onOverlay`.

### Tekenen bovenop de scène

`onOverlay` wordt één keer per gerenderd beeld uitgevoerd, na de scène, met de context al in **wereldcoördinaten**, zodat `agentDrawPos(car)` precies terechtkomt waar die auto werd getekend, zonder viewport-rekenwerk:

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

De transformatie is een schaal voor het apparaat plus een verschuiving, zodat tekst- en lijnbreedtes hun CSS-pixelformaten behouden. Alles wat over beelden heen blijft bestaan, moet vorderen op `dt` en zijn onderwerp loslaten zodra het `agents` verlaat: auto's worden losgelaten zodra ze buiten beeld zijn, en een handle die daarna wordt bewaard, zet een overlay vast op een auto die de scène niet meer tekent.

### Upgraden vanaf 0.2

De stad eronder is nieuw, dus de low-level API is veranderd; de eigen API van de achtergrond niet. `createCityFlythrough`, `theme`, `setTheme`, `minimal`, `onOverlay`, `agentDrawPos` en de `color` en `mode` van een agent werken zoals voorheen.

- `fly.sim` is nu `fly.traffic`, en `fly.sky` is nu `fly.clouds`.
- De optie `palette` is nu `look` (een `Look`, zoals `DAY` of `NIGHT`).
- De rasterwereld en zijn renderer zijn verdwenen: `TrafficSim`, `Sky`, `renderFrame`,
  `PALETTE_DARK`, `PALETTE_LIGHT`, `roadInfo`, `lightGreen`, `blockKind` en de rest van de rasterfuncties. Gebruik in plaats daarvan `Traffic`, `Clouds`, `Renderer` en `net`.
- Er zijn geen vliegtuigen meer.

## Prestaties

**In de browser.** Chrome op een Apple M4, een CDP-trace van de echte beeldlus, tijd per frame op elke thread, vijf seconden per run:

| Scène | GPU-proces | Hoofdthread | Weggevallen frames |
| --- | --- | --- | --- |
| Laptop 1440×900 @2×, nacht | 16.2 → 1.7 ms | 0.7 → 1.8 ms | 9 → 0 |
| Laptop 1440×900 @2×, dag | 15.7 → 1.8 ms | 0.7 → 1.7 ms | 10 → 0 |
| Telefoon 390×844 @3×, CPU 4× vertraagd | 8.4 → 0.4 ms | 1.3 → 1.6 ms | 0 → 0 |

Links van de pijl staat 0.2, waarbij elke weg, elk gebouw en elke boom per frame opnieuw werd getekend; rechts staat deze versie. Het GPU-werk daalde negen- tot negentienvoudig omdat een frame nu voornamelijk uit tegelkopieën bestaat. De hoofdthread doet iets meer, omdat de simulatie rijker is (een straatgraaf, meer auto's, straatgebeurtenissen) en tegels worden geschilderd zodra de camera nieuw terrein bereikt.

**Ons eigen werk**, gemeten met [mitata](https://github.com/evanwashere/mitata) op dezelfde machine, Bun 1.3 (`bun run bench`, gezaaid verkeer, een weergave van 1280×800 in het centrum):

| Wat | Tijd |
| --- | --- |
| `Traffic.step`, 40 / 80 / 140 auto's | 183 / 322 / 470 µs |
| `Renderer.draw`, 80 auto's, dag / nacht | 227 / 163 µs |
| Eén tegel van 512 pixels: grond / gebouwen / viaducten | 389 / 483 / 406 µs |

**Lees dit eerlijk.** De tekening hier draait tegen een no-op-context, dus het is onze JavaScript die wordt gemeten, niet de rasterisatie van de GPU. Een tegel wordt één keer betaald, wanneer de camera hem voor het eerst nodig heeft; de ring net buiten het beeld wordt vooraf geschilderd binnen een budget van 4 ms per frame, zodat vliegen naar nieuw terrein niet stokt. De simulatie is nu het grootste deel: bij 140 auto's kost het ongeveer een halve milliseconde van een frame van 16,7 ms bij 60 Hz, en daarom schaalt het adaptieve budget het aantal auto's, niet alleen de resolutie.

## Documentatie

- [De simulatie](docs/simulation.md): de straatgraaf, het verkeer en de gebeurtenissen, en de prestatiegrenzen.

## Waarom we dit hebben gebouwd

Bij [Ridewolf](https://ridewolf.com) had de operator-app een vergrendelscherm nodig dat levend aanvoelde zonder videobestanden mee te leveren of batterijen leeg te trekken. Een procedurele stad was het antwoord, en ergens tussen "auto's moeten stoppen bij lichten" en "invoegers moeten de ring laten voorgaan" werd het stilletjes een verkeerssimulatie met meningen. Later kwamen er wijken, snelwegen en een nachtdienst bij. Het dient nog steeds als onze favoriete demo van adaptieve canvasprestaties.

## Bijdragen

Bijdragen zijn welkom, vooral nieuwe wijkplannen, voertuiggedrag, straatgebeurtenissen en looks. Zie de [bijdragegids](https://github.com/Ridewolf/.github/blob/main/CONTRIBUTING.md).
Voer `bun test`, `bun run lint`, `bun run typecheck` uit vóór een PR. Beveiligingsproblemen: [SECURITY.md](https://github.com/Ridewolf/.github/blob/main/SECURITY.md), nooit in een openbaar issue.

## Licentie

[MIT](LICENSE) © [Ridewolf](https://ridewolf.com)
