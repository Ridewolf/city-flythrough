<!-- docs-i18n: generated translation — do not edit by hand.
     locale: sv
     source: README.md (ce5b8e633fc3e66e)
     model: claude-haiku-5-5
     generated: 2026-12-09T16:08:24.832Z
     Edit README.md and re-run `docs-i18n translate` instead. -->

> 🌐 This is a generated translation. The canonical document is [README.md](../../../README.md).

<!-- docs-i18n:switcher -->
<p align="center"><sub><a href="../../../README.md">English</a> · <a href="../ru/README.md">Русский</a> · <a href="../ro/README.md">Română</a> · <a href="../de/README.md">Deutsch</a> · <a href="../es/README.md">Español</a> · <a href="../fr/README.md">Français</a> · <a href="../it/README.md">Italiano</a> · <a href="../pt/README.md">Português</a> · <a href="../uk/README.md">Українська</a> · <a href="../pl/README.md">Polski</a> · <a href="../tr/README.md">Türkçe</a> · <b>Svenska</b> · <a href="../nl/README.md">Nederlands</a> · <a href="../el/README.md">Ελληνικά</a> · <a href="../ar/README.md">العربية</a> · <a href="../he/README.md">עברית</a></sub></p>
<!-- /docs-i18n:switcher -->

<div align="center">
  <picture>
    <source media="(prefers-color-scheme: dark)" srcset="https://raw.githubusercontent.com/Ridewolf/city-flythrough/main/docs/logo-white.png">
    <img src="https://raw.githubusercontent.com/Ridewolf/city-flythrough/main/docs/logo-dark.png" alt="Ridewolf" width="260">
  </picture>
  <h1>@ridewolf/city-flythrough</h1>
  <p>En procedurellt genererad stad i volym, med levande trafik, på en vanlig 2D-canvas.<br>
  Distrikt i alla former, motorvägar och trafikplatser, gatuhändelser,<br>
  dag och natt, samt adaptiv prestanda. Inga beroenden.</p>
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

En kamera glider över en oändlig stad, sedd uppifrån i en lätt vinkel, så att husen reser sig med väggar och tak och bilarna far förbi bakom dem. Distrikten är polygoner av alla former: ett runt med ringvägar och alléer, triangulära kvarter, ett rutnät skuret av en diagonal, en gammal stadskärna med ett gångtrafikhjärta, förorter med slingor och återvändsgator, verkstäder, parker. Motorvägar svänger fram över dem på viadukter, med diamantkorsningar och klöverbladskorsningar. Bilar håller sig i sina körfält, köar vid rödljus, väjer i rondeller och smälter in från påfarterna. Ibland händer något: ett haveri och en bärgningsbil, en krock med polis och ambulans, en brand, en polisjakt, ett gatlopp, vägarbete. På dagen är det en solbelyst modell; på natten tänds fönstren, gatlyktorna och strålkastarna.

Inget av detta spelas in eller fejkas. Det är en **verklig mikrosimulering** över en värld som är en ren funktion av koordinater, så den går i evighet, lagrar ingenting och upprepar sig aldrig.

Byggd som låsskärmsbakgrund för en produktionsapp för mobilitet; utbruten eftersom den visade sig vara den roliga sorten av ingenjörskonst som är värd att dela.

## Snabbstart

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

Eller kör den medföljande demon: `bun run build && bunx serve .` →
[examples/demo.html](examples/demo.html).

## Vad gör den intressant

- **En gatugraf, inte ett rutnät.** Distrikten är cellerna i ett Voronoi-diagram över jitter-frön, och var och en lägger ut sina gator enligt sin egen plan: radiell, triangulär, rutnät, gammal stad, förort, verkstad, park. Bulevarderna mellan dem möts i Y- och X-korsningar i ojämna vinklar. Ett distrikt byggs enbart från sitt eget frö och grannarnas, så vilken del som helst av den oändliga grafen kan byggas om i valfri ordning och blir densamma.
- **Motorvägar och trafikplatser.** Två familjer viadukter på två höjder. Där en motorväg korsar en bulevard kan den släppa en diamant med signalerade korsningar under sig; där två motorvägar möts blir det en klöverbladskorsning, med slingor som mjukt övergår i cirkeln och rampar som flyter in plant i däcket.
- **Volym.** En bildruta ritas i lager, underifrån och upp: marken, bilarna i nivå, husen (som döljer bilarna bakom sig), det låga däcket och dess bilar, det höga däcket och dess bilar, sedan rök och moln.
- **Ärlig trafik.** Körfält med anslutningskurvor genom varje korsning, bilföljning, rödljus, väjning vid T-korsningar och rondeller, sammanfogning och filbyte efter kontroll av luckor, att köra åt sidan för sirener. Bilar och moln uppstår och lämnar endast utanför bildrutan, så inget poppar in eller ut på skärmen.
- **Gatuhändelser.** Slumpvis, några per minut: ett haveri, en krock, en brand, en polisjakt, ett gatlopp, en ambulansutryckning, vägarbete som stänger ett körfält. Insatsfordon kör till platsen längs grafen. `events: false` stänger av dem; `minimal` gör det också.
- **Snabb eftersom det mesta står stilla.** Marken, husen och viadukterna målas en gång till brickor och förflyttas med subpixelförskjutningar, så kameran glider utan att skaka; glöd och moln är sprites. Dessutom: ett riktmärke vid start som skalar trafiken och DPR-taket efter enheten, en körtidsvakt som släpper bilar om värmen blir för hög, en bildtakt, paus när duken är dold och en enda statisk bildruta under `prefers-reduced-motion`.
- **Testbar i konstruktionen.** All slump flödar genom en injicerad RNG. Testsviten kör seedad trafik och kontrollerar verkliga invarianter: ljus blir aldrig gröna för två korsande vägar samtidigt, ingen bil eller något moln föds eller släpps inom vyn, insatsfordon kommer utanför bild, varje händelsetyp spelas upp och rensas, en klöverbladssammanfogning hopar sig inte.

## API

| Export | Syfte |
| --- | --- |
| `createCityFlythrough(canvas, options)` | Hela bakgrunden: `start` / `stop` / `setTheme` / `destroy`, samt de levande handtagen `traffic` och `clouds`. |
| `Traffic`, `Clouds` | Simuleringen, användbar utan gränssnitt (så kör testerna den). |
| `Renderer`, `DAY`, `NIGHT` | Renderaren och de två utseendena: ta med din egen loop, eller din egen `Look`. |
| `net`, `Net` | Gatugrafen: vägar, korsningar, körfält, som rena funktioner av position. |
| `TileLayer`, `defaultCanvasFactory` | Brickcachen, återanvändbar för varje lager som inte rör sig. |
| `measurePerfFactor`, `dprCapFor` | Enhetsriktmärket, återanvändbart för varje canvasscen. |
| `agentDrawPos` | Var en bil målas, i världskoordinater, för överlägg som måste stämma med renderaren. |

Alternativ: `minimal`, `theme` / `look`, `events`, `rng` (deterministiska scener),
`respectReducedMotion`, `cache`, `pauseWhenHidden` och `onOverlay`.

### Rita ovanpå scenen

`onOverlay` körs en gång per renderad bildruta, efter scenen, med kontexten redan i **världskoordinater**, så att `agentDrawPos(car)` landar där den bilen ritades, utan någon vyaritmetik:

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

Transformen är en skalning för enheten plus en förflyttning, så text- och linjebredder behåller sina CSS-pixelstorlekar. Allt som består över bildrutor bör gå vidare på `dt` och släppa sitt objekt när det lämnar `agents`: bilar släpps när de är utanför skärmen, och ett handtag som behålls längre fäster ett överlägg vid en bil som scenen inte längre ritar.

### Uppgradering från 0.2

Staden under är ny, så det lågnivå-API:et har ändrats; bakgrundens eget API har inte det. `createCityFlythrough`, `theme`, `setTheme`, `minimal`, `onOverlay`, `agentDrawPos` samt en agents `color` och `mode` fungerar som förut.

- `fly.sim` är nu `fly.traffic`, och `fly.sky` är nu `fly.clouds`.
- Alternativet `palette` är nu `look` (en `Look`, till exempel `DAY` eller `NIGHT`).
- Rutnätsvärlden och dess renderare är borta: `TrafficSim`, `Sky`, `renderFrame`,
  `PALETTE_DARK`, `PALETTE_LIGHT`, `roadInfo`, `lightGreen`, `blockKind` och resten av rutnätsfunktionerna. Använd `Traffic`, `Clouds`, `Renderer` och `net` i stället.
- Det finns inga flygplan längre.

## Prestanda

**I webbläsaren.** Chrome på en Apple M4, en CDP-trace av den riktiga bildloopen, tid per bildruta på varje tråd, fem sekunder per körning:

| Scen | GPU-process | Huvudtråd | Tappade bildrutor |
| --- | --- | --- | --- |
| Laptop 1440×900 @2×, natt | 16.2 → 1.7 ms | 0.7 → 1.8 ms | 9 → 0 |
| Laptop 1440×900 @2×, dag | 15.7 → 1.8 ms | 0.7 → 1.7 ms | 10 → 0 |
| Telefon 390×844 @3×, CPU saktad 4× | 8.4 → 0.4 ms | 1.3 → 1.6 ms | 0 → 0 |

Till vänster om pilen står 0.2, vilket ritade om varje väg, byggnad och träd i varje bildruta; till höger står denna version. GPU-arbetet minskade nio till nitton gånger eftersom en bildruta nu mest består av brickkopieringar. Huvudtråden gör lite mer, eftersom simuleringen är rikare (en gatugraf, fler bilar, gatuhändelser) och brickor målas när kameran når ny mark.

**Vårt eget arbete**, mätt med [mitata](https://github.com/evanwashere/mitata) på samma maskin, Bun 1.3 (`bun run bench`, seedad trafik, en 1280×800-vy i centrum):

| Vad | Tid |
| --- | --- |
| `Traffic.step`, 40 / 80 / 140 bilar | 183 / 322 / 470 µs |
| `Renderer.draw`, 80 bilar, dag / natt | 227 / 163 µs |
| En 512-pixelbricka: mark / byggnader / viadukter | 389 / 483 / 406 µs |

**Läs dessa ärligt.** Ritningen här körs mot en no-op-kontext, så det är vår JavaScript som mäts, inte GPU:ns rasterisering. En bricka betalas en gång, när kameran först behöver den; ringen precis utanför vyn målas i förväg inom en budget på 4 ms per bildruta, så att flygning in i ny mark inte stannar. Simuleringen är nu den större andelen: vid 140 bilar tar den ungefär en halv millisekund av en 16.7 ms bildruta vid 60 Hz, vilket är anledningen till att den adaptiva budgeten skalar antalet bilar, inte bara upplösningen.

## Dokumentation

- [Simuleringen](docs/simulation.md): gatugrafen, trafiken och dess händelser, samt prestandazonen.

## Varför vi byggde det här

[Ridewolf](https://ridewolf.com) behövde operatörsappen en låsskärm som kändes levande utan att skicka videotillgångar eller tömma batterier. En procedurell stad var svaret, och någonstans mellan "bilar ska stanna vid ljus" och "inkommande måste väja för ringen" blev den i tysthet en trafiksimulering med åsikter. Senare växte den med distrikt, motorvägar och ett nattskift. Den fungerar fortfarande som vår favoritdemo av adaptiv canvasprestanda.

## Bidra

Bidrag välkomnas, särskilt nya distriktsplaner, fordonsbeteenden, gatuhändelser och utseenden. Se [bidragsguiden](https://github.com/Ridewolf/.github/blob/main/CONTRIBUTING.md).
Kör `bun test`, `bun run lint`, `bun run typecheck` innan en PR. Säkerhetsproblem: [SECURITY.md](https://github.com/Ridewolf/.github/blob/main/SECURITY.md), aldrig i ett öppet ärende.

## Licens

[MIT](LICENSE) © [Ridewolf](https://ridewolf.com)
