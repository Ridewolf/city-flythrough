<!-- docs-i18n: generated translation — do not edit by hand.
     locale: it
     source: README.md (ce5b8e633fc3e66e)
     model: claude-haiku-5-5
     generated: 2026-12-09T16:08:24.829Z
     Edit README.md and re-run `docs-i18n translate` instead. -->

> 🌐 This is a generated translation. The canonical document is [README.md](../../../README.md).

<!-- docs-i18n:switcher -->
<p align="center"><sub><a href="../../../README.md">English</a> · <a href="../ru/README.md">Русский</a> · <a href="../ro/README.md">Română</a> · <a href="../de/README.md">Deutsch</a> · <a href="../es/README.md">Español</a> · <a href="../fr/README.md">Français</a> · <b>Italiano</b> · <a href="../pt/README.md">Português</a> · <a href="../uk/README.md">Українська</a> · <a href="../pl/README.md">Polski</a> · <a href="../tr/README.md">Türkçe</a> · <a href="../sv/README.md">Svenska</a> · <a href="../nl/README.md">Nederlands</a> · <a href="../el/README.md">Ελληνικά</a> · <a href="../ar/README.md">العربية</a> · <a href="../he/README.md">עברית</a></sub></p>
<!-- /docs-i18n:switcher -->

<div align="center">
  <picture>
    <source media="(prefers-color-scheme: dark)" srcset="https://raw.githubusercontent.com/Ridewolf/city-flythrough/main/docs/logo-white.png">
    <img src="https://raw.githubusercontent.com/Ridewolf/city-flythrough/main/docs/logo-dark.png" alt="Ridewolf" width="260">
  </picture>
  <h1>@ridewolf/city-flythrough</h1>
  <p>Una città procedurale in volume, con traffico vivo, su una semplice tela 2D.<br>
  Quartieri di ogni forma, autostrade e svincoli, eventi stradali,<br>
  giorno e notte, e prestazioni adattive. Zero dipendenze.</p>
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

Una telecamera scivola su una città senza fine, vista dall'alto con una leggera inclinazione, così che gli edifici si ergono con pareti e tetti e le auto passano dietro di essi. I quartieri sono poligoni di ogni forma: uno circolare di tangenziali e viali, isolati triangolari, una griglia tagliata da una diagonale, un centro storico con un cuore pedonale, periferie fatte di anelli e vicoli ciechi, zone industriali, parchi. Le autostrade le sorvolano su viadotti, con svincoli a rombo e a quadrifoglio. Le auto restano nelle loro corsie, fanno la coda ai semafori rossi, cedono il passo alle rotatorie e si immettono dalle rampe. Ogni tanto accade qualcosa: un guasto con un carro attrezzi, un incidente con polizia e ambulanza, un incendio, un inseguimento della polizia, una gara di strada, lavori in corso. Di giorno è un plastico baciato dal sole; di notte si accendono finestre, lampioni e fari.

Niente di tutto questo è registrato o falsificato. È una **micro-simulazione reale** su un mondo che è una funzione pura delle coordinate, quindi gira senza fine, non memorizza nulla e non si ripete mai.

Costruito come sfondo della schermata di blocco per un'app di mobilità in produzione; estratto perché si è rivelato il tipo di ingegneria divertente che vale la pena condividere.

## Avvio rapido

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

Oppure avvia la demo inclusa: `bun run build && bunx serve .` →
[examples/demo.html](examples/demo.html).

## Cosa lo rende interessante

- **Un grafo di strade, non una griglia.** I quartieri sono le celle di un diagramma di Voronoi costruito su semi perturbati, e ciascuno traccia le proprie strade secondo il proprio piano: radiale, triangolare, a griglia, centro storico, periferia, industriale, parco. I viali che li collegano si incontrano in incroci a Y e a X, con angoli irregolari. Un quartiere è costruito a partire dal proprio seme e da quelli dei soli vicini, quindi qualsiasi parte del grafo senza fine può essere ricostruita in qualunque ordine e risulta identica.
- **Autostrade e svincoli.** Due famiglie di viadotti a due altezze. Dove un'autostrada attraversa un viale, può far scendere sotto di sé un rombo con incroci semaforizzati; dove due autostrade si incontrano, un quadrifoglio, le cui anse si raccordano dolcemente al cerchio e le cui rampe si fondono a filo con l'impalcato.
- **Volume.** Un fotogramma viene disegnato per strati, dal basso verso l'alto: il suolo, le auto a raso, gli edifici (che nascondono le auto dietro di sé), l'impalcato inferiore e le sue auto, l'impalcato superiore e le sue auto, poi fumo e nuvole.
- **Traffico onesto.** Corsie con curve di raccordo attraverso ogni incrocio, inseguimento tra auto, semafori rossi, precedenza agli incroci a T e alle rotatorie, immissioni e cambi di corsia verificati sugli intervalli disponibili, e accostamento per le sirene. Auto e nuvole compaiono e scompaiono solo al di fuori dell'inquadratura, così che nulla spunta o sparisce sullo schermo.
- **Eventi stradali.** A caso, qualche evento al minuto: un guasto, un incidente, un incendio, un inseguimento della polizia, una gara di strada, un intervento dell'ambulanza, lavori che chiudono una corsia. I soccorritori raggiungono la scena percorrendo il grafo. `events: false` li disattiva; anche `minimal`.
- **Veloce perché gran parte resta immobile.** Il suolo, gli edifici e i viadotti vengono dipinti una volta in tile e copiati con offset sub-pixel, così la telecamera scorre senza tremolii; bagliori e nuvole sono sprite. In aggiunta: un benchmark al montaggio che scala il traffico e il limite del DPR sul dispositivo, un controllo a runtime che elimina auto se il calore diventa un problema, un limite di frame, una pausa quando la tela è nascosta e un unico fotogramma statico sotto `prefers-reduced-motion`.
- **Verificabile per costruzione.** Tutta la casualità passa da un RNG iniettato. La suite pilota traffico con seme e verifica invarianti reali: i semafori non diventano mai verdi per due strade che si incrociano contemporaneamente, nessuna auto o nuvola nasce o scompare dentro la vista, i soccorritori arrivano da fuori schermo, ogni tipo di evento si svolge e si conclude, e una confluenza a quadrifoglio non si ingorga.

## API

| Esportazione | Scopo |
| --- | --- |
| `createCityFlythrough(canvas, options)` | Lo sfondo completo: `start` / `stop` / `setTheme` / `destroy`, più gli handle live `traffic` e `clouds`. |
| `Traffic`, `Clouds` | La simulazione, utilizzabile senza interfaccia grafica (così la eseguono i test). |
| `Renderer`, `DAY`, `NIGHT` | Il renderer e i due aspetti: porta il tuo ciclo, oppure il tuo `Look`. |
| `net`, `Net` | Il grafo stradale: strade, incroci, corsie, come funzioni pure della posizione. |
| `TileLayer`, `defaultCanvasFactory` | La cache dei tile, riutilizzabile per qualsiasi livello che non si muove. |
| `measurePerfFactor`, `dprCapFor` | Il benchmark del dispositivo, riutilizzabile per qualsiasi scena su tela. |
| `agentDrawPos` | Dove viene dipinta un'auto, in coordinate del mondo, per overlay che devono coincidere con il renderer. |

Opzioni: `minimal`, `theme` / `look`, `events`, `rng` (scene deterministiche),
`respectReducedMotion`, `cache`, `pauseWhenHidden` e `onOverlay`.

### Disegnare sopra la scena

`onOverlay` viene eseguita una volta per ogni fotogramma renderizzato, dopo la scena, con il contesto già in **coordinate del mondo**, quindi `agentDrawPos(car)` cade esattamente dove quell'auto è stata disegnata, senza alcun calcolo di viewport:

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

La trasformazione è una scala per il dispositivo più una traslazione, quindi testo e spessori delle linee mantengono le dimensioni in pixel CSS. Tutto ciò che persiste tra un fotogramma e l'altro deve avanzare su `dt` e rilasciare il proprio soggetto appena esce da `agents`: le auto vengono rilasciate quando sono fuori schermo, e un handle conservato oltre quel punto ancorerebbe un overlay a un'auto che la scena non disegna più.

### Aggiornamento dalla 0.2

La città sottostante è nuova, quindi l'API di basso livello è cambiata; l'API dello sfondo stesso no. `createCityFlythrough`, `theme`, `setTheme`, `minimal`, `onOverlay`, `agentDrawPos` e il `color` e `mode` di un agente funzionano come prima.

- `fly.sim` è ora `fly.traffic`, e `fly.sky` è `fly.clouds`.
- L'opzione `palette` è ora `look` (un `Look`, come `DAY` o `NIGHT`).
- Il mondo a griglia e il suo renderer sono stati eliminati: `TrafficSim`, `Sky`, `renderFrame`,
  `PALETTE_DARK`, `PALETTE_LIGHT`, `roadInfo`, `lightGreen`, `blockKind` e il resto delle funzioni di griglia. Usa invece `Traffic`, `Clouds`, `Renderer` e `net`.
- Non ci sono più aerei.

## Prestazioni

**Nel browser.** Chrome su un Apple M4, una traccia CDP del vero ciclo di fotogrammi, tempo per fotogramma su ciascun thread, cinque secondi per esecuzione:

| Scena | Processo GPU | Thread principale | Fotogrammi persi |
| --- | --- | --- | --- |
| Laptop 1440×900 @2×, notte | 16.2 → 1.7 ms | 0.7 → 1.8 ms | 9 → 0 |
| Laptop 1440×900 @2×, giorno | 15.7 → 1.8 ms | 0.7 → 1.7 ms | 10 → 0 |
| Telefono 390×844 @3×, CPU rallentata 4× | 8.4 → 0.4 ms | 1.3 → 1.6 ms | 0 → 0 |

A sinistra della freccia c'è 0.2, che ridisegnava ogni strada, edificio e albero a ogni fotogramma; a destra, questa versione. Il lavoro della GPU è sceso da nove a diciannove volte perché un fotogramma ora consiste per lo più di copie di tile. Il thread principale fa un po' di lavoro in più, perché la simulazione è più ricca (un grafo stradale, più auto, eventi stradali) e i tile vengono dipinti man mano che la telecamera raggiunge nuovo terreno.

**Lavoro nostro**, misurato con [mitata](https://github.com/evanwashere/mitata) sulla stessa macchina, Bun 1.3 (`bun run bench`, traffico con seme, una vista 1280×800 in centro):

| Cosa | Tempo |
| --- | --- |
| `Traffic.step`, 40 / 80 / 140 auto | 183 / 322 / 470 µs |
| `Renderer.draw`, 80 auto, giorno / notte | 227 / 163 µs |
| Un tile da 512 pixel: suolo / edifici / viadotti | 389 / 483 / 406 µs |

**Leggeteli con onestà.** Il disegno qui gira su un contesto no-op, quindi misura il nostro JavaScript, non la rasterizzazione della GPU. Un tile si paga una volta sola, quando la telecamera ne ha bisogno per la prima volta; l'anello appena fuori dalla vista viene dipinto in anticipo entro un budget di 4 ms per fotogramma, così volare verso terreno nuovo non si blocca. La simulazione è ora la quota maggiore: con 140 auto richiede circa mezzo millisecondo di un fotogramma da 16.7 ms a 60 Hz, ed è per questo che il budget adattivo scala il numero di auto, non solo la risoluzione.

## Documentazione

- [La simulazione](docs/simulation.md): il grafo stradale, il traffico e i suoi eventi, e i limiti di prestazione.

## Perché l'abbiamo costruito

In [Ridewolf](https://ridewolf.com), l'app dell'operatore aveva bisogno di una schermata di blocco che sembrasse viva senza spedire video né consumare batteria. Una città procedurale è stata la risposta, e tra «le auto devono fermarsi ai semafori» e «chi entra deve cedere all'anello», si è trasformata senza che ce ne accorgessimo in una simulazione del traffico con delle opinioni. Poi si è arricchita di quartieri, autostrade e un turno di notte. Serve ancora come la nostra demo preferita di prestazioni adattive su tela.

## Contribuire

I contributi sono benvenuti: soprattutto nuovi piani di quartiere, comportamenti dei veicoli, eventi stradali e aspetti visivi. Consulta la [guida alla contribuzione](https://github.com/Ridewolf/.github/blob/main/CONTRIBUTING.md). Esegui `bun test`, `bun run lint`, `bun run typecheck` prima di una PR. Problemi di sicurezza: [SECURITY.md](https://github.com/Ridewolf/.github/blob/main/SECURITY.md), mai in una issue pubblica.

## Licenza

[MIT](LICENSE) © [Ridewolf](https://ridewolf.com)
