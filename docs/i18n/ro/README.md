<!-- docs-i18n: generated translation — do not edit by hand.
     locale: ro
     source: README.md (ce5b8e633fc3e66e)
     model: claude-haiku-5-5
     generated: 2026-12-09T16:08:24.826Z
     Edit README.md and re-run `docs-i18n translate` instead. -->

> 🌐 This is a generated translation. The canonical document is [README.md](../../../README.md).

<!-- docs-i18n:switcher -->
<p align="center"><sub><a href="../../../README.md">English</a> · <a href="../ru/README.md">Русский</a> · <b>Română</b> · <a href="../de/README.md">Deutsch</a> · <a href="../es/README.md">Español</a> · <a href="../fr/README.md">Français</a> · <a href="../it/README.md">Italiano</a> · <a href="../pt/README.md">Português</a> · <a href="../uk/README.md">Українська</a> · <a href="../pl/README.md">Polski</a> · <a href="../tr/README.md">Türkçe</a> · <a href="../sv/README.md">Svenska</a> · <a href="../nl/README.md">Nederlands</a> · <a href="../el/README.md">Ελληνικά</a> · <a href="../ar/README.md">العربية</a> · <a href="../he/README.md">עברית</a></sub></p>
<!-- /docs-i18n:switcher -->

<div align="center">
  <picture>
    <source media="(prefers-color-scheme: dark)" srcset="https://raw.githubusercontent.com/Ridewolf/city-flythrough/main/docs/logo-white.png">
    <img src="https://raw.githubusercontent.com/Ridewolf/city-flythrough/main/docs/logo-dark.png" alt="Ridewolf" width="260">
  </picture>
  <h1>@ridewolf/city-flythrough</h1>
  <p>Un oraș procedural în volum, cu trafic viu, pe un canvas 2D simplu.<br>
  Districte de orice formă, autostrăzi și noduri de schimb, evenimente stradale,<br>
  zi și noapte, și performanță adaptivă. Zero dependențe.</p>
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

O cameră plutește deasupra unui oraș fără sfârșit, privit de sus sub un ușor unghi, astfel încât clădirile se ridică cu pereți și acoperișuri, iar mașinile trec pe lângă ele. Districtele sunt poligoane de orice formă: unul rotund, cu șosele de centură și bulevarde, blocuri triunghiulare, o rețea tăiată de o diagonală, un centru vechi cu inima pietonală, suburbii cu bucle și fundături, zone industriale, parcuri. Autostrăzile trec peste ele pe viaducte, cu noduri în romb și în trifoi. Mașinile își respectă banda, stau la semafoare roșii, cedează trecerea la sensurile giratorii, se integrează din rampe. Din când în când se întâmplă ceva: o pană și o autospecială de remorcare, un accident cu poliția și o ambulanță, un incendiu, o urmărire a poliției, o cursă stradală, lucrări rutiere. Ziua este un model luminat de soare; noaptea se aprind ferestrele, felinarele și farurile.

Nimic din toate acestea nu este înregistrat sau falsificat. Este o **micro-simulare reală** peste o lume care este o funcție pură de coordonate, așa că rulează la nesfârșit, nu stochează nimic și nu se repetă niciodată.

Construit ca fundal pentru ecranul de blocare al unei aplicații de mobilitate în producție; extras din proiect pentru că s-a dovedit a fi genul de inginerie distractivă care merită împărtășită.

## Pornire rapidă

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

Sau rulați demonstrația inclusă: `bun run build && bunx serve .` →
[examples/demo.html](examples/demo.html).

## Ce o face interesantă

- **Un graf de străzi, nu o grilă.** Districtele sunt celulele unei diagrame Voronoi peste semințe ușor perturbate, iar fiecare își trasează străzile după propriul plan: radial, triunghiular, grilă, centru vechi, suburbie, zonă industrială, parc. Bulevardele dintre ele se întâlnesc în joncțiuni în Y și în X, la unghiuri neuniforme. Un district este construit doar din propria sămânță și din semințele vecinilor, astfel încât orice porțiune a grafului infinit poate fi reconstruită în orice ordine și iese identică.
- **Autostrăzi și noduri de schimb.** Două familii de viaducte, pe două înălțimi. Acolo unde o autostradă traversează un bulevard, poate coborî într-un romb cu intersecții semnalizate dedesubt; acolo unde două autostrăzi se întâlnesc, un nod în trifoi, cu buclele sale racordate lin la cerc și cu rampele integrate perfect în platformă.
- **Volum.** Un cadru se desenează în straturi, de jos în sus: solul, mașinile la nivelul străzii, clădirile (care ascund mașinile în spatele lor), platforma joasă și mașinile ei, platforma înaltă și mașinile ei, apoi fumul și norii.
- **Trafic onest.** Benzi cu curbe de legătură prin fiecare intersecție, urmărirea mașinii din față, semafoare roșii, cedarea trecerii la joncțiunile în T și la sensurile giratorii, integrări și schimbări de bandă verificate după interval, oprirea pe margine pentru sirene. Mașinile și norii apar și dispar doar în afara cadrului, astfel încât nimic nu apare sau dispare brusc pe ecran.
- **Evenimente stradale.** Aleatoriu, câteva pe minut: o pană, un accident, un incendiu, o urmărire a poliției, o cursă stradală, o intervenție a ambulanței, lucrări rutiere care închid o bandă. Echipajele de intervenție conduc până la locul evenimentului prin graf. `events: false` le dezactivează; `minimal` la fel.
- **Rapid pentru că cea mai mare parte stă pe loc.** Solul, clădirile și viaductele sunt desenate o singură dată în tile-uri și transferate la decalaje sub-pixel, astfel încât camera alunecă fără să tremure; strălucirile și norii sunt sprite-uri. În plus: un benchmark la montare care scalează traficul și limita DPR la dispozitiv, un gardian în timpul rulării care elimină mașini dacă apar probleme termice, o limită de cadre, o pauză cât timp canvas-ul este ascuns și un singur cadru static sub `prefers-reduced-motion`.
- **Testabil prin construcție.** Toată aleatoritatea trece printr-un RNG injectat. Suita rulează trafic cu sămânță fixă și verifică invarianți reali: semafoarele nu sunt niciodată verzi pentru două drumuri care se intersectează, nicio mașină sau nor nu se naște sau nu dispare în interiorul vizualizării, echipajele sosesc din afara ecranului, fiecare tip de eveniment se desfășoară și se încheie, iar integrarea pe un nod în trifoi nu se aglomerează.

## API

| Export | Scop |
| --- | --- |
| `createCityFlythrough(canvas, options)` | Fundalul complet: `start` / `stop` / `setTheme` / `destroy`, plus handle-urile live `traffic` și `clouds`. |
| `Traffic`, `Clouds` | Simularea, utilizabilă fără interfață grafică (așa rulează testele). |
| `Renderer`, `DAY`, `NIGHT` | Randatorul și cele două aspecte: aduceți propria buclă sau propriul `Look`. |
| `net`, `Net` | Graful de străzi: drumuri, intersecții, benzi, ca funcții pure de poziție. |
| `TileLayer`, `defaultCanvasFactory` | Cache-ul de tile-uri, reutilizabil pentru orice strat care nu se mișcă. |
| `measurePerfFactor`, `dprCapFor` | Benchmark-ul dispozitivului, reutilizabil pentru orice scenă pe canvas. |
| `agentDrawPos` | Unde este desenată o mașină, în coordonate lumii, pentru suprapuneri care trebuie să corespundă randatorului. |

Opțiuni: `minimal`, `theme` / `look`, `events`, `rng` (scene deterministe),
`respectReducedMotion`, `cache`, `pauseWhenHidden` și `onOverlay`.

### Desenarea peste scenă

`onOverlay` rulează o dată pentru fiecare cadru randat, după scenă, cu contextul deja în **coordonate lumii**, astfel încât `agentDrawPos(car)` ajunge exact acolo unde a fost desenată acea mașină, fără aritmetică de viewport:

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

Transformarea este o scalare pentru dispozitiv plus o translație, astfel încât textul și lățimile liniilor își păstrează dimensiunile în pixeli CSS. Orice ce persistă între cadre trebuie să avanseze pe `dt` și să-și elibereze subiectul odată ce acesta părăsește `agents`: mașinile sunt eliberate după ce ies din ecran, iar un handle păstrat după aceea fixează o suprapunere pe o mașină pe care scena nu o mai desenează.

### Trecerea de la 0.2

Orașul de dedesubt este nou, deci API-ul de nivel jos s-a schimbat; API-ul propriu al fundalului nu s-a schimbat. `createCityFlythrough`, `theme`, `setTheme`, `minimal`, `onOverlay`, `agentDrawPos` și `color` și `mode` ale unui agent funcționează ca înainte.

- `fly.sim` este acum `fly.traffic`, iar `fly.sky` este `fly.clouds`.
- Opțiunea `palette` este acum `look` (o `Look`, cum sunt `DAY` sau `NIGHT`).
- Lumea în grilă și randatorul ei au dispărut: `TrafficSim`, `Sky`, `renderFrame`,
  `PALETTE_DARK`, `PALETTE_LIGHT`, `roadInfo`, `lightGreen`, `blockKind` și restul funcțiilor de grilă. Folosiți în schimb `Traffic`, `Clouds`, `Renderer` și `net`.
- Nu mai există aeronave.

## Performanță

**În browser.** Chrome pe Apple M4, o trasare CDP a buclei reale de cadre, timpul per cadru pe fiecare fir, cinci secunde per rulare:

| Scenă | Proces GPU | Fir principal | Cadre pierdute |
| --- | --- | --- | --- |
| Laptop 1440×900 @2×, noapte | 16.2 → 1.7 ms | 0.7 → 1.8 ms | 9 → 0 |
| Laptop 1440×900 @2×, zi | 15.7 → 1.8 ms | 0.7 → 1.7 ms | 10 → 0 |
| Telefon 390×844 @3×, CPU încetinit de 4× | 8.4 → 0.4 ms | 1.3 → 1.6 ms | 0 → 0 |

În stânga săgeții este 0.2, care redesena fiecare drum, clădire și copac la fiecare cadru; în dreapta este versiunea aceasta. Lucrul GPU a scăzut de nouă până la nouăsprezece ori, pentru că un cadru este acum în mare parte un transfer de tile-uri. Firul principal face puțin mai mult, pentru că simularea este mai bogată (un graf de străzi, mai multe mașini, evenimente stradale), iar tile-urile sunt desenate pe măsură ce camera ajunge la teren nou.

**Munca noastră proprie**, măsurată cu [mitata](https://github.com/evanwashere/mitata) pe aceeași mașină, Bun 1.3 (`bun run bench`, trafic cu sămânță fixă, o vizualizare de 1280×800 în centru):

| Ce | Timp |
| --- | --- |
| `Traffic.step`, 40 / 80 / 140 mașini | 183 / 322 / 470 µs |
| `Renderer.draw`, 80 mașini, zi / noapte | 227 / 163 µs |
| Un tile de 512 pixeli: sol / clădiri / viaducte | 389 / 483 / 406 µs |

**Citiți-le cu onestitate.** Desenarea de aici rulează pe un context fără operații, deci este JavaScript-ul nostru, nu rasterizarea GPU-ului. Un tile se plătește o dată, când camera are nevoie de el prima dată; inelul din afara vizualizării este pictat în avans, în limita unui buget de 4 ms pe cadru, astfel încât zborul spre teren nou nu se blochează. Simularea reprezintă acum partea cea mai mare: la 140 de mașini ia aproximativ o jumătate de milisecundă dintr-un cadru de 16.7 ms la 60 Hz, de aceea bugetul adaptiv scalează numărul de mașini, nu doar rezoluția.

## Documentație

- [Simularea](docs/simulation.md): graful de străzi, traficul și evenimentele sale și
  limitele de performanță.

## De ce am construit asta

În [Ridewolf](https://ridewolf.com) aplicația operatorului avea nevoie de un ecran de blocare care să pară viu, fără a livra fișiere video și fără a consuma bateria. Un oraș procedural a fost răspunsul, iar undeva între „mașinile ar trebui să se oprească la semafoare” și „cei care intră trebuie să cedeze cercului”, a devenit discret o simulare de trafic cu opinii. Mai târziu a crescut în districte, autostrăzi și un schimb de noapte. Încă servește și ca demonstrația noastră preferată de performanță adaptivă a canvas-ului.

## Contribuții

Contribuțiile sunt binevenite: în special planuri noi de districte, comportamente ale vehiculelor, evenimente stradale și aspecte. Consultați [ghidul pentru contribuitori](https://github.com/Ridewolf/.github/blob/main/CONTRIBUTING.md). Rulați `bun test`, `bun run lint`, `bun run typecheck` înainte de un PR. Probleme de securitate: [SECURITY.md](https://github.com/Ridewolf/.github/blob/main/SECURITY.md), niciodată într-un issue public.

## Licență

[MIT](LICENSE) © [Ridewolf](https://ridewolf.com)
