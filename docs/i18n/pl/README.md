<!-- docs-i18n: generated translation — do not edit by hand.
     locale: pl
     source: README.md (ce5b8e633fc3e66e)
     model: claude-haiku-5-5
     generated: 2026-12-09T16:08:24.831Z
     Edit README.md and re-run `docs-i18n translate` instead. -->

> 🌐 This is a generated translation. The canonical document is [README.md](../../../README.md).

<!-- docs-i18n:switcher -->
<p align="center"><sub><a href="../../../README.md">English</a> · <a href="../ru/README.md">Русский</a> · <a href="../ro/README.md">Română</a> · <a href="../de/README.md">Deutsch</a> · <a href="../es/README.md">Español</a> · <a href="../fr/README.md">Français</a> · <a href="../it/README.md">Italiano</a> · <a href="../pt/README.md">Português</a> · <a href="../uk/README.md">Українська</a> · <b>Polski</b> · <a href="../tr/README.md">Türkçe</a> · <a href="../sv/README.md">Svenska</a> · <a href="../nl/README.md">Nederlands</a> · <a href="../el/README.md">Ελληνικά</a> · <a href="../ar/README.md">العربية</a> · <a href="../he/README.md">עברית</a></sub></p>
<!-- /docs-i18n:switcher -->

<div align="center">
  <picture>
    <source media="(prefers-color-scheme: dark)" srcset="https://raw.githubusercontent.com/Ridewolf/city-flythrough/main/docs/logo-white.png">
    <img src="https://raw.githubusercontent.com/Ridewolf/city-flythrough/main/docs/logo-dark.png" alt="Ridewolf" width="260">
  </picture>
  <h1>@ridewolf/city-flythrough</h1>
  <p>Proceduralne miasto w objętości, z żywym ruchem, na zwykłym płótnie 2D.<br>
  Dzielnice dowolnych kształtów, autostrady i węzły, zdarzenia na ulicach,<br>
  dzień i noc oraz adaptacyjna wydajność. Zero zależności.</p>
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

Kamera przesuwa się nad nieskończonym miastem, widzianym z góry pod lekkim kątem, tak że budynki wyrastają ze ścianami i dachami, a samochody przejeżdżają za nimi. Dzielnice są wielokątami dowolnych kształtów: okrągła z obwodnicami i alejami, trójkątne bloki, siatka przecięta przekątną, stare miasto z sercem dla pieszych, przedmieścia z pętlami i ślepymi uliczkami, zakłady, parki. Autostrady przebiegają nad nimi na wiaduktach, z węzłami rombowymi i koniczynami. Samochody trzymają się swoich pasów, stoją w kolejce na czerwonym świetle, ustępują pierwszeństwa na rondach, wjeżdżają z zjazdów. Od czasu do czasu coś się dzieje: awaria i laweta, wypadek z policją i karetką, pożar, pościg policyjny, wyścig uliczny, roboty drogowe. W dzień to oświetlony słońcem model; w nocy zapalają się okna, latarnie i reflektory.

Nic z tego nie jest nagrywane ani udawane. To **prawdziwa mikrosymulacja** nad światem, który jest czystą funkcją współrzędnych, więc działa bez końca, niczego nie przechowuje i nigdy się nie powtarza.

Stworzone jako tło ekranu blokady dla produkcyjnej aplikacji mobilnościowej; wydzielone, bo okazało się, że to ta ciekawa inżynieria, którą warto udostępnić.

## Szybki start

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

Albo uruchom dołączone demo: `bun run build && bunx serve .` →
[examples/demo.html](examples/demo.html).

## Co w tym ciekawego

- **Graf ulic, a nie siatka.** Dzielnice są komórkami diagramu Woronoja nad zaburzonymi ziarnami, a każda układa ulice według własnego planu: promienisty, trójkątny, siatka, stare miasto, przedmieście, zakład, park. Bulwary między nimi łączą się na skrzyżowaniach typu Y i X pod nierównymi kątami. Dzielnica jest budowana wyłącznie z własnego ziarna i ziaren sąsiadów, więc dowolną część nieskończonego grafu można odbudować w dowolnej kolejności i zawsze wyjdzie taka sama.
- **Autostrady i węzły.** Dwie rodziny wiaduktów na dwóch wysokościach. Tam, gdzie autostrada przecina bulwar, może pod nią zejść romb ze skrzyżowaniami sterowanymi sygnalizacją; tam, gdzie spotykają się dwie autostrady, powstaje koniczyna, której pętle płynnie wchodzą w okrąg, a zjazdy łączą się równo z jezdnią.
- **Objętość.** Klatka jest rysowana warstwami, od dołu: grunt, samochody na poziomie terenu, budynki (które chowają za sobą samochody), dolny pomost i jego samochody, górny pomost i jego samochody, a na końcu dym i chmury.
- **Uczciwy ruch.** Pasy z krzywymi łączącymi na każdym skrzyżowaniu, podążanie za poprzedzającym pojazdem, czerwone światła, ustępowanie pierwszeństwa na skrzyżowaniach typu T i na rondach, wlewanie i zmiana pasa z kontrolą odstępu, zjeżdżanie na pobocze przed syreną. Samochody i chmury pojawiają się i znikają wyłącznie poza kadrem, więc na ekranie nic nie wyskakuje ani nie znika.
- **Zdarzenia na ulicach.** Losowo, kilka na minutę: awaria, wypadek, pożar, pościg policyjny, wyścig uliczny, przejazd karetki, roboty drogowe zamykające pas. Służby dojeżdżają na miejsce wzdłuż grafu. `events: false` je wyłącza; `minimal` także.
- **Szybkie, bo większość stoi w miejscu.** Grunt, budynki i wiadukty są malowane raz do kafelków i nakładane z przesunięciem subpikselowym, więc kamera płynie bez drgań; poświaty i chmury są sprite'ami. Do tego: benchmark przy montowaniu, który skaluje ruch i limit DPR do urządzenia; ochrona w czasie działania, która usuwa samochody, gdy urządzenie się przegrzewa; limit klatek; pauza, gdy płótno jest ukryte; oraz pojedyncza statyczna klatka pod `prefers-reduced-motion`.
- **Testowalne z założenia.** Cała losowość przechodzi przez wstrzyknięte RNG. Zestaw testów prowadzi ruch z ustalonym ziarnem i sprawdza rzeczywiste niezmienniki: światła nigdy nie są zielone dla dwóch przecinających się dróg naraz, żaden samochód ani chmura nie powstaje ani nie znika w polu widzenia, służby przyjeżdżają spoza ekranu, każdy rodzaj zdarzenia przebiega i się kończy, a łączenie w koniczynie nie tworzy korka.

## API

| Eksport | Przeznaczenie |
| --- | --- |
| `createCityFlythrough(canvas, options)` | Pełne tło: `start` / `stop` / `setTheme` / `destroy`, plus żywe uchwyty `traffic` i `clouds`. |
| `Traffic`, `Clouds` | Symulacja, używalna bez interfejsu graficznego (tak uruchamiają ją testy). |
| `Renderer`, `DAY`, `NIGHT` | Renderer i dwa wyglądy: użyj własnej pętli albo własnego `Look`. |
| `net`, `Net` | Graf ulic: drogi, skrzyżowania, pasy jako czyste funkcje pozycji. |
| `TileLayer`, `defaultCanvasFactory` | Pamięć podręczna kafelków, którą można użyć dla dowolnej warstwy, która się nie porusza. |
| `measurePerfFactor`, `dprCapFor` | Benchmark urządzenia, który można użyć dla dowolnej sceny na płótnie. |
| `agentDrawPos` | Miejsce, w którym rysowany jest samochód, we współrzędnych świata, dla nakładek, które muszą zgadzać się z rendererem. |

Opcje: `minimal`, `theme` / `look`, `events`, `rng` (sceny deterministyczne),
`respectReducedMotion`, `cache`, `pauseWhenHidden` i `onOverlay`.

### Rysowanie na scenie

`onOverlay` wywoływane jest raz na każdą wyrenderowaną klatkę, po scenie, z kontekstem już we **współrzędnych świata**, więc `agentDrawPos(car)` trafia dokładnie tam, gdzie narysowano ten samochód, bez żadnej arytmetyki widoku:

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

Przekształcenie to skala dla urządzenia plus przesunięcie, więc tekst i grubości linii zachowują rozmiary w pikselach CSS. Wszystko, co ma trwać między klatkami, powinno przesuwać się przy `dt` i porzucać swój obiekt, gdy opuści `agents`: samochody są zwalniane, gdy znajdą się poza ekranem, a uchwyt przetrzymany dłużej przypina nakładkę do samochodu, którego scena już nie rysuje.

### Aktualizacja z wersji 0.2

Miasto pod spodem jest nowe, więc niskopoziomowe API się zmieniło; API samego tła nie. `createCityFlythrough`, `theme`, `setTheme`, `minimal`, `onOverlay`, `agentDrawPos` oraz `color` i `mode` agenta działają jak dotychczas.

- `fly.sim` jest teraz `fly.traffic`, a `fly.sky` jest teraz `fly.clouds`.
- Opcja `palette` jest teraz `look` (wartość `Look`, na przykład `DAY` lub `NIGHT`).
- Świat siatki i jego renderer zostały usunięte: `TrafficSim`, `Sky`, `renderFrame`,
  `PALETTE_DARK`, `PALETTE_LIGHT`, `roadInfo`, `lightGreen`, `blockKind` oraz pozostałe funkcje siatki. Zamiast nich użyj `Traffic`, `Clouds`, `Renderer` i `net`.
- Samolotów już nie ma.

## Wydajność

**W przeglądarce.** Chrome na Apple M4, ślad CDP prawdziwej pętli klatek, czas na klatkę w każdym wątku, pięć sekund na przebieg:

| Scena | Proces GPU | Wątek główny | Pominięte klatki |
| --- | --- | --- | --- |
| Laptop 1440×900 @2×, noc | 16.2 → 1.7 ms | 0.7 → 1.8 ms | 9 → 0 |
| Laptop 1440×900 @2×, dzień | 15.7 → 1.8 ms | 0.7 → 1.7 ms | 10 → 0 |
| Telefon 390×844 @3×, CPU spowolnione 4× | 8.4 → 0.4 ms | 1.3 → 1.6 ms | 0 → 0 |

Po lewej stronie strzałki jest 0.2, która przerysowywała każdą drogę, budynek i drzewo w każdej klatce; po prawej ta wersja. Praca GPU spadła od dziewięciu do dziewiętnastu razy, bo klatka to teraz przede wszystkim przenoszenie kafelków. Wątek główny robi nieco więcej, bo symulacja jest bogatsza (graf ulic, więcej samochodów, zdarzenia uliczne), a kafelki są malowane w miarę, jak kamera dociera do nowego terenu.

**Nasza własna praca**, mierzona przy użyciu [mitata](https://github.com/evanwashere/mitata) na tej samej maszynie, Bun 1.3 (`bun run bench`, ruch z ustalonym ziarnem, widok 1280×800 na śródmieście):

| Co | Czas |
| --- | --- |
| `Traffic.step`, 40 / 80 / 140 samochodów | 183 / 322 / 470 µs |
| `Renderer.draw`, 80 samochodów, dzień / noc | 227 / 163 µs |
| Jeden kafelek 512 pikseli: grunt / budynki / wiadukty | 389 / 483 / 406 µs |

**Czytaj to uczciwie.** Rysowanie odbywa się tutaj na kontekście bez operacji, więc mierzony jest nasz JavaScript, a nie rasteryzacja GPU. Kafelek jest płacony raz, gdy kamera po raz pierwszy go potrzebuje; pierścień tuż poza widokiem jest malowany z wyprzedzeniem w budżecie 4 ms na klatkę, więc lot w nowy teren nie zacina. Symulacja jest teraz większą częścią: przy 140 samochodach zajmuje około pół milisekundy z klatki 16,7 ms przy 60 Hz, dlatego adaptacyjny budżet skaluje liczbę samochodów, a nie tylko rozdzielczość.

## Dokumentacja

- [Symulacja](docs/simulation.md): graf ulic, ruch i jego zdarzenia oraz granice wydajności.

## Dlaczego to zbudowaliśmy

W [Ridewolf](https://ridewolf.com) aplikacja dla operatorów potrzebowała ekranu blokady, który wyglądałby na żywy bez dostarczania plików wideo i bez zużywania baterii. Odpowiedzią było proceduralne miasto i gdzieś pomiędzy „samochody powinny zatrzymywać się na światłach” a „wjeżdżający muszą ustąpić pierwszeństwa pierścieniowi” cicho stało się symulacją ruchu z własnymi poglądami. Później urosło o dzielnice, autostrady i nocną zmianę. Nadal służy też jako nasza ulubiona demonstracja adaptacyjnej wydajności płótna.

## Współpraca

Wkłady są mile widziane: zwłaszcza nowe plany dzielnic, zachowania pojazdów, zdarzenia uliczne i wyglądy. Zobacz [przewodnik dla współtwórców](https://github.com/Ridewolf/.github/blob/main/CONTRIBUTING.md). Przed PR uruchom `bun test`, `bun run lint`, `bun run typecheck`. Problemy bezpieczeństwa: [SECURITY.md](https://github.com/Ridewolf/.github/blob/main/SECURITY.md), nigdy w publicznym zgłoszeniu.

## Licencja

[MIT](LICENSE) © [Ridewolf](https://ridewolf.com)
