<!-- docs-i18n: generated translation — do not edit by hand.
     locale: de
     source: README.md (ce5b8e633fc3e66e)
     model: claude-haiku-5-5
     generated: 2026-12-09T16:08:24.827Z
     Edit README.md and re-run `docs-i18n translate` instead. -->

> 🌐 This is a generated translation. The canonical document is [README.md](../../../README.md).

<!-- docs-i18n:switcher -->
<p align="center"><sub><a href="../../../README.md">English</a> · <a href="../ru/README.md">Русский</a> · <a href="../ro/README.md">Română</a> · <b>Deutsch</b> · <a href="../es/README.md">Español</a> · <a href="../fr/README.md">Français</a> · <a href="../it/README.md">Italiano</a> · <a href="../pt/README.md">Português</a> · <a href="../uk/README.md">Українська</a> · <a href="../pl/README.md">Polski</a> · <a href="../tr/README.md">Türkçe</a> · <a href="../sv/README.md">Svenska</a> · <a href="../nl/README.md">Nederlands</a> · <a href="../el/README.md">Ελληνικά</a> · <a href="../ar/README.md">العربية</a> · <a href="../he/README.md">עברית</a></sub></p>
<!-- /docs-i18n:switcher -->

<div align="center">
  <picture>
    <source media="(prefers-color-scheme: dark)" srcset="https://raw.githubusercontent.com/Ridewolf/city-flythrough/main/docs/logo-white.png">
    <img src="https://raw.githubusercontent.com/Ridewolf/city-flythrough/main/docs/logo-dark.png" alt="Ridewolf" width="260">
  </picture>
  <h1>@ridewolf/city-flythrough</h1>
  <p>Eine prozedural erzeugte Stadt im Volumen, mit lebendem Verkehr, auf einer einfachen 2D-Zeichenfläche.<br>
  Stadtviertel jeder Form, Autobahnen und Knotenpunkte, Straßenereignisse,<br>
  Tag und Nacht sowie adaptive Performance. Keine Abhängigkeiten.</p>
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

Eine Kamera gleitet über eine endlose Stadt, von oben und leicht schräg betrachtet, sodass sich die Gebäude mit Wänden und Dächern erheben und die Autos hinter ihnen vorbeifahren. Stadtviertel sind Polygone jeder Form: ein runder mit Ringstraßen und Boulevards, dreieckige Blöcke, ein Raster, das von einer Diagonale durchschnitten wird, eine Altstadt mit einem Fußgängerzentrum, Vororte aus Schleifen und Sackgassen, Industriegebiete, Parks. Autobahnen ziehen auf Viadukten über sie hinweg, mit Raute- und Kleeblattknoten. Autos halten sich an ihre Spuren, stehen an roten Ampeln, lassen an Kreisverkehren anderen den Vortritt und fädeln von den Rampen ein. Hin und wieder passiert etwas: eine Panne und ein Abschleppwagen, ein Unfall mit Polizei und Krankenwagen, ein Brand, eine Polizeiverfolgung, ein Straßenrennen, Straßenbauarbeiten. Tagsüber ist es ein sonnenbeschienenes Modell; nachts leuchten Fenster, Straßenlaternen und Scheinwerfer auf.

Nichts davon wird aufgezeichnet oder vorgetäuscht. Es ist eine **echte Mikrosimulation** über einer Welt, die eine reine Funktion der Koordinaten ist, sodass sie endlos läuft, nichts speichert und sich nie wiederholt.

Entstanden als Hintergrund für den Sperrbildschirm einer produktiven Mobilitäts-App; herausgelöst, weil sich zeigte, dass es die unterhaltsame Art von Ingenieursarbeit ist, die man teilen sollte.

## Schnellstart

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

Oder die mitgelieferte Demo starten: `bun run build && bunx serve .` →
[examples/demo.html](examples/demo.html).

## Was es interessant macht

- **Ein Straßengraph statt eines Rasters.** Stadtviertel sind die Zellen eines Voronoi-Diagramms über leicht verschobenen Keimpunkten, und jedes legt seine Straßen nach einem eigenen Plan an: radial, dreieckig, Raster, Altstadt, Vorort, Industrie, Park. Die Boulevards dazwischen treffen sich in Y- und X-Kreuzungen unter ungleichmäßigen Winkeln. Ein Stadtviertel wird nur aus seinem eigenen Keimpunkt und dem seiner Nachbarn aufgebaut, sodass jeder Teil des endlosen Graphen in beliebiger Reihenfolge neu erstellt werden kann und dasselbe Ergebnis liefert.
- **Autobahnen und Knotenpunkte.** Zwei Familien von Viadukten auf zwei Ebenen. Wo eine Autobahn einen Boulevard kreuzt, kann sie sich in einen Rautenknoten mit signalisierten Kreuzungen darunter absenken; wo sich zwei Autobahnen treffen, entsteht ein Kleeblatt, dessen Schleifen sanft in den Kreis übergehen und dessen Rampen bündig in die Fahrbahn einmünden.
- **Volumen.** Ein Bild wird in Schichten gezeichnet, von unten nach oben: der Boden, die Autos auf Straßenniveau, die Gebäude (die die Autos hinter sich verbergen), die untere Ebene und ihre Autos, die obere Ebene und ihre Autos, dann Rauch und Wolken.
- **Ehrlicher Verkehr.** Spuren mit Verbindungskurven durch jede Kreuzung, Hinterherfahren, rote Ampeln, Vortritt an T-Kreuzungen und Kreisverkehren, lückengeprüfte Einfädelungen und Spurwechsel, Anhalten am Straßenrand für Sirenen. Autos und Wolken erscheinen und verschwinden nur außerhalb des Bildausschnitts, sodass auf dem Bildschirm nichts plötzlich auftaucht oder verschwindet.
- **Straßenereignisse.** Zufällig, einige pro Minute: eine Panne, ein Unfall, ein Brand, eine Polizeiverfolgung, ein Straßenrennen, ein Krankenwageneinsatz, Straßenbauarbeiten, die eine Spur sperren. Einsatzkräfte fahren den Ort entlang des Graphen an. `events: false` schaltet sie ab; `minimal` ebenso.
- **Schnell, weil das meiste stillsteht.** Der Boden, die Gebäude und die Viadukte werden einmal in Kacheln gezeichnet und mit Subpixel-Versatz übertragen, sodass die Kamera gleitet, ohne zu ruckeln; Leuchteffekte und Wolken sind Sprites. Dazu kommen: ein Benchmark beim Start, der Verkehr und die DPR-Obergrenze an das Gerät anpasst, eine Laufzeitwache, die bei Überhitzung Autos entfernt, eine Bildratenbegrenzung, eine Pause, solange die Zeichenfläche verdeckt ist, und ein einziges statisches Bild unter `prefers-reduced-motion`.
- **Testbar von Grund auf.** Alle Zufallswerte laufen über einen injizierten RNG. Die Testsuite startet Verkehr mit festem Seed und prüft echte Invarianten: Ampeln zeigen nie zwei sich kreuzenden Straßen gleichzeitig Grün, kein Auto und keine Wolke entsteht oder verschwindet innerhalb der Ansicht, Einsatzkräfte treffen von außerhalb des Bildschirms ein, jede Ereignisart läuft ab und wird beendet, und ein Einfädeln am Kleeblatt staut sich nicht.

## API

| Export | Zweck |
| --- | --- |
| `createCityFlythrough(canvas, options)` | Der vollständige Hintergrund: `start` / `stop` / `setTheme` / `destroy`, plus die laufenden Handles `traffic` und `clouds`. |
| `Traffic`, `Clouds` | Die Simulation, ohne Grafikausgabe nutzbar (so laufen die Tests). |
| `Renderer`, `DAY`, `NIGHT` | Der Renderer und die zwei Darstellungen: eigene Schleife mitbringen oder eigenes `Look`. |
| `net`, `Net` | Der Straßengraph: Straßen, Kreuzungen, Spuren als reine Funktionen der Position. |
| `TileLayer`, `defaultCanvasFactory` | Der Kachel-Cache, wiederverwendbar für jede unbewegte Ebene. |
| `measurePerfFactor`, `dprCapFor` | Der Gerätebenchmark, wiederverwendbar für jede Zeichenflächen-Szene. |
| `agentDrawPos` | Wo ein Auto in Weltkoordinaten gezeichnet wird, für Overlays, die mit dem Renderer übereinstimmen müssen. |

Optionen: `minimal`, `theme` / `look`, `events`, `rng` (deterministische Szenen),
`respectReducedMotion`, `cache`, `pauseWhenHidden` und `onOverlay`.

### Zeichnen über der Szene

`onOverlay` läuft einmal pro gerendertem Bild, nach der Szene, mit dem Kontext bereits in **Weltkoordinaten**, sodass `agentDrawPos(car)` genau dort landet, wo dieses Auto gezeichnet wurde, ganz ohne Viewport-Rechnung:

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

Die Transformation besteht aus einer Skalierung für das Gerät und einer Verschiebung, sodass Text und Linienbreiten ihre CSS-Pixelgrößen behalten. Alles, was über Bilder hinweg bestehen bleibt, sollte bei `dt` voranschreiten und sein Objekt loslassen, sobald es `agents` verlässt: Autos werden freigegeben, sobald sie außerhalb des Bildschirms sind, und ein Handle, das darüber hinaus behalten wird, heftet ein Overlay an ein Auto, das die Szene nicht mehr zeichnet.

### Upgrade von 0.2

Die darunterliegende Stadt ist neu, daher hat sich die Low-Level-API geändert; die eigene API des Hintergrunds nicht. `createCityFlythrough`, `theme`, `setTheme`, `minimal`, `onOverlay`, `agentDrawPos` sowie die `color` und `mode` eines Agenten funktionieren wie bisher.

- `fly.sim` ist jetzt `fly.traffic`, und `fly.sky` ist `fly.clouds`.
- Die Option `palette` heißt jetzt `look` (ein `Look`, etwa `DAY` oder `NIGHT`).
- Die Rasterwelt und ihr Renderer sind entfallen: `TrafficSim`, `Sky`, `renderFrame`,
  `PALETTE_DARK`, `PALETTE_LIGHT`, `roadInfo`, `lightGreen`, `blockKind` und die übrigen Rasterfunktionen. Verwenden Sie stattdessen `Traffic`, `Clouds`, `Renderer` und `net`.
- Es gibt keine Flugzeuge mehr.

## Performance

**Im Browser.** Chrome auf einem Apple M4, eine CDP-Trace der echten Bildschleife, Zeit pro Bild auf jedem Thread, fünf Sekunden pro Lauf:

| Szene | GPU-Prozess | Haupt-Thread | Verworfene Bilder |
| --- | --- | --- | --- |
| Laptop 1440×900 @2×, Nacht | 16.2 → 1.7 ms | 0.7 → 1.8 ms | 9 → 0 |
| Laptop 1440×900 @2×, Tag | 15.7 → 1.8 ms | 0.7 → 1.7 ms | 10 → 0 |
| Telefon 390×844 @3×, CPU 4× verlangsamt | 8.4 → 0.4 ms | 1.3 → 1.6 ms | 0 → 0 |

Links vom Pfeil steht 0.2, das jede Straße, jedes Gebäude und jeden Baum bei jedem Bild neu zeichnete; rechts steht diese Version. Die GPU-Arbeit fiel um das Neun- bis Neunzehnfache, weil ein Bild jetzt größtenteils aus Kachelübertragungen besteht. Der Haupt-Thread leistet etwas mehr, weil die Simulation reichhaltiger ist (ein Straßengraph, mehr Autos, Straßenereignisse) und Kacheln gezeichnet werden, sobald die Kamera neues Gelände erreicht.

**Eigene Arbeit**, gemessen mit [mitata](https://github.com/evanwashere/mitata) auf demselben Rechner, Bun 1.3 (`bun run bench`, Verkehr mit festem Seed, eine Ansicht von 1280×800 im Stadtzentrum):

| Was | Zeit |
| --- | --- |
| `Traffic.step`, 40 / 80 / 140 Autos | 183 / 322 / 470 µs |
| `Renderer.draw`, 80 Autos, Tag / Nacht | 227 / 163 µs |
| Eine Kachel mit 512 Pixeln: Boden / Gebäude / Viadukte | 389 / 483 / 406 µs |

**Ehrlich gelesen.** Das Zeichnen hier läuft gegen einen No-op-Kontext, es ist also unser JavaScript, nicht die Rasterisierung der GPU. Eine Kachel wird einmal bezahlt, wenn die Kamera sie zum ersten Mal braucht; der Ring direkt außerhalb der Ansicht wird innerhalb eines Budgets von 4 ms pro Bild im Voraus gezeichnet, sodass der Flug in neues Gelände nicht ins Stocken gerät. Die Simulation ist inzwischen der größere Anteil: bei 140 Autos braucht sie etwa eine halbe Millisekunde eines 16.7-ms-Bildes bei 60 Hz, weshalb das adaptive Budget die Anzahl der Autos skaliert, nicht nur die Auflösung.

## Dokumentation

- [Die Simulation](docs/simulation.md): der Straßengraph, der Verkehr und seine Ereignisse sowie
  der Performance-Rahmen.

## Warum wir das gebaut haben

Bei [Ridewolf](https://ridewolf.com) brauchte die Betreiber-App einen Sperrbildschirm, der lebendig wirkte, ohne Videodateien auszuliefern oder Akkus zu verbrauchen. Eine prozedurale Stadt war die Antwort, und irgendwo zwischen „Autos sollten an Ampeln halten“ und „Einfahrende müssen dem Ring Vorfahrt geben“ wurde sie unbemerkt zu einer Verkehrssimulation mit eigenen Ansichten. Später kamen Stadtviertel, Autobahnen und eine Nachtschicht hinzu. Sie dient weiterhin als unsere liebste Demo für adaptive Canvas-Performance.

## Mitwirken

Beiträge sind willkommen, besonders neue Stadtviertelpläne, Fahrzeugverhalten, Straßenereignisse und Darstellungen. Siehe den [Leitfaden für Beiträge](https://github.com/Ridewolf/.github/blob/main/CONTRIBUTING.md). Vor einem PR bitte `bun test`, `bun run lint`, `bun run typecheck` ausführen. Sicherheitsprobleme: [SECURITY.md](https://github.com/Ridewolf/.github/blob/main/SECURITY.md), niemals in einem öffentlichen Issue.

## Lizenz

[MIT](LICENSE) © [Ridewolf](https://ridewolf.com)
