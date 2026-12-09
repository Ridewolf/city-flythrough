<!-- docs-i18n: generated translation — do not edit by hand.
     locale: fr
     source: README.md (ce5b8e633fc3e66e)
     model: claude-haiku-5-5
     generated: 2026-12-09T16:08:24.828Z
     Edit README.md and re-run `docs-i18n translate` instead. -->

> 🌐 This is a generated translation. The canonical document is [README.md](../../../README.md).

<!-- docs-i18n:switcher -->
<p align="center"><sub><a href="../../../README.md">English</a> · <a href="../ru/README.md">Русский</a> · <a href="../ro/README.md">Română</a> · <a href="../de/README.md">Deutsch</a> · <a href="../es/README.md">Español</a> · <b>Français</b> · <a href="../it/README.md">Italiano</a> · <a href="../pt/README.md">Português</a> · <a href="../uk/README.md">Українська</a> · <a href="../pl/README.md">Polski</a> · <a href="../tr/README.md">Türkçe</a> · <a href="../sv/README.md">Svenska</a> · <a href="../nl/README.md">Nederlands</a> · <a href="../el/README.md">Ελληνικά</a> · <a href="../ar/README.md">العربية</a> · <a href="../he/README.md">עברית</a></sub></p>
<!-- /docs-i18n:switcher -->

<div align="center">
  <picture>
    <source media="(prefers-color-scheme: dark)" srcset="https://raw.githubusercontent.com/Ridewolf/city-flythrough/main/docs/logo-white.png">
    <img src="https://raw.githubusercontent.com/Ridewolf/city-flythrough/main/docs/logo-dark.png" alt="Ridewolf" width="260">
  </picture>
  <h1>@ridewolf/city-flythrough</h1>
  <p>Une ville procédurale en volume, avec une circulation vivante, sur un canevas 2D simple.<br>
  Quartiers de toutes formes, autoroutes et échangeurs, événements de rue,<br>
  jour et nuit, et performances adaptatives. Zéro dépendance.</p>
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

Une caméra glisse au-dessus d'une ville sans fin, vue d'en haut sous un léger angle, de sorte que les bâtiments se dressent avec leurs murs et leurs toits et que les voitures passent derrière eux. Les quartiers sont des polygones de toutes formes : un quartier rond de boulevards périphériques et d'avenues, des îlots triangulaires, une grille coupée par une diagonale, un vieux centre avec un cœur piéton, des banlieues en boucles et en impasses, des zones d'activité, des parcs. Les autoroutes les survolent sur des viaducs, avec des bretelles en losange et en trèfle. Les voitures restent dans leurs voies, font la queue aux feux rouges, cèdent le passage aux ronds-points et s'insèrent depuis les bretelles. De temps en temps, quelque chose se produit : une panne avec une dépanneuse, un accident avec la police et une ambulance, un incendie, une course-poursuite, une course de rue, des travaux. De jour, c'est une maquette baignée de soleil ; la nuit, les fenêtres, les lampadaires et les phares s'allument.

Rien de tout cela n'est enregistré ni truqué. C'est une **micro-simulation réelle** sur un monde qui est une fonction pure de ses coordonnées : elle tourne indéfiniment, ne stocke rien et ne se répète jamais.

Conçu comme fond d'écran d'écran verrouillé pour une application de mobilité en production ; extrait parce qu'il s'est révélé être le genre d'ingénierie amusante qui mérite d'être partagé.

## Démarrage rapide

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

Ou lancez la démo fournie : `bun run build && bunx serve .` →
[examples/demo.html](examples/demo.html).

## Ce qui le rend intéressant

- **Un graphe de rues, pas une grille.** Les quartiers sont les cellules d'un diagramme de Voronoï construit sur des germes légèrement décalés, et chacun trace ses rues selon son propre plan : radial, triangulaire, en grille, vieux centre, banlieue, zone d'activité, parc. Les boulevards qui les relient se rejoignent en jonctions en Y et en X, à des angles irréguliers. Un quartier est construit à partir de son propre germe et de ceux de ses voisins uniquement, de sorte que n'importe quelle partie du graphe sans fin peut être reconstruite dans n'importe quel ordre et qu'elle reste identique.
- **Autoroutes et échangeurs.** Deux familles de viaducs à deux hauteurs. Lorsqu'une autoroute croise un boulevard, elle peut déposer en dessous un losange aux jonctions signalisées ; lorsque deux autoroutes se rencontrent, un trèfle, dont les boucles rejoignent le cercle en douceur et dont les bretelles se fondent à ras du tablier.
- **Volume.** Une image se dessine en couches, du bas vers le haut : le sol, les voitures au niveau du sol, les bâtiments (qui cachent les voitures derrière eux), le tablier bas et ses voitures, le tablier haut et ses voitures, puis la fumée et les nuages.
- **Une circulation honnête.** Des voies avec des courbes de raccordement à travers chaque jonction, le suivi entre véhicules, les feux rouges, la priorité aux intersections en T et aux ronds-points, des insertions et des changements de voie contrôlés selon les espaces disponibles, et le fait de se ranger pour les sirènes. Les voitures et les nuages n'apparaissent et ne disparaissent qu'en dehors du cadre, de sorte que rien ne surgit ni ne disparaît à l'écran.
- **Événements de rue.** Au hasard, quelques-uns par minute : une panne, un accident, un incendie, une course-poursuite, une course de rue, une intervention d'ambulance, des travaux fermant une voie. Les secours se rendent sur place en suivant le graphe. `events: false` les désactive ; `minimal` aussi.
- **Rapide parce que l'essentiel reste immobile.** Le sol, les bâtiments et les viaducts sont peints une fois dans des tuiles et déplacés à des décalages sous-pixel, de sorte que la caméra glisse sans trembler ; les halos et les nuages sont des sprites. À cela s'ajoutent : un benchmark au montage qui adapte le trafic et le plafond de DPR à l'appareil, un garde-fou à l'exécution qui retire des voitures si la chauffe s'accentue, une limite d'images par seconde, une pause lorsque le canevas est masqué, et une image statique unique sous `prefers-reduced-motion`.
- **Testable par construction.** Tout le hasard passe par un générateur aléatoire injecté. La suite de tests fait tourner un trafic initialisé et vérifie des invariants réels : les feux ne passent jamais au vert pour deux routes qui se croisent en même temps, aucune voiture ni aucun nuage ne naît ou ne disparaît à l'intérieur de la vue, les secours arrivent depuis hors écran, chaque type d'événement se déroule et se termine, et une fusion en trèfle ne s'engorge pas.

## API

| Export | Usage |
| --- | --- |
| `createCityFlythrough(canvas, options)` | Le fond complet : `start` / `stop` / `setTheme` / `destroy`, plus les poignées en direct `traffic` et `clouds`. |
| `Traffic`, `Clouds` | La simulation, utilisable sans interface (c'est ainsi que les tests la font tourner). |
| `Renderer`, `DAY`, `NIGHT` | Le moteur de rendu et les deux rendus : apportez votre propre boucle, ou votre propre `Look`. |
| `net`, `Net` | Le graphe de rues : routes, jonctions, voies, sous forme de fonctions pures de la position. |
| `TileLayer`, `defaultCanvasFactory` | Le cache de tuiles, réutilisable pour toute couche qui ne bouge pas. |
| `measurePerfFactor`, `dprCapFor` | Le benchmark de l'appareil, réutilisable pour toute scène sur canevas. |
| `agentDrawPos` | L'endroit où une voiture est peinte, en coordonnées du monde, pour les superpositions qui doivent correspondre au moteur de rendu. |

Options : `minimal`, `theme` / `look`, `events`, `rng` (scènes déterministes),
`respectReducedMotion`, `cache`, `pauseWhenHidden` et `onOverlay`.

### Dessiner par-dessus la scène

`onOverlay` s'exécute une fois par image rendue, après la scène, avec le contexte déjà en **coordonnées du monde**, de sorte que `agentDrawPos(car)` tombe exactement là où cette voiture a été dessinée, sans aucun calcul de viewport :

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

La transformation est une mise à l'échelle pour l'appareil plus une translation, de sorte que le texte et les épaisseurs de trait conservent leurs tailles en pixels CSS. Tout ce qui persiste d'une image à l'autre doit avancer sur `dt` et abandonner son sujet dès qu'il quitte `agents` : les voitures sont libérées dès qu'elles sont hors écran, et une poignée conservée au-delà de ce point épingle une superposition à une voiture que la scène ne dessine plus.

### Passer de la 0.2

La ville sous-jacente est nouvelle, donc l'API bas niveau a changé ; l'API propre au fond d'écran, elle, n'a pas changé. `createCityFlythrough`, `theme`, `setTheme`, `minimal`, `onOverlay`, `agentDrawPos` ainsi que `color` et `mode` d'un agent fonctionnent comme avant.

- `fly.sim` devient `fly.traffic`, et `fly.sky` devient `fly.clouds`.
- L'option `palette` devient `look` (un `Look`, comme `DAY` ou `NIGHT`).
- Le monde en grille et son moteur de rendu ont disparu : `TrafficSim`, `Sky`, `renderFrame`,
  `PALETTE_DARK`, `PALETTE_LIGHT`, `roadInfo`, `lightGreen`, `blockKind` et le reste des fonctions de grille. Utilisez plutôt `Traffic`, `Clouds`, `Renderer` et `net`.
- Il n'y a plus d'avions.

## Performances

**Dans le navigateur.** Chrome sur un Apple M4, une trace CDP de la vraie boucle d'images, temps par image sur chaque thread, cinq secondes par exécution :

| Scène | Processus GPU | Thread principal | Images perdues |
| --- | --- | --- | --- |
| Portable 1440×900 @2×, nuit | 16.2 → 1.7 ms | 0.7 → 1.8 ms | 9 → 0 |
| Portable 1440×900 @2×, jour | 15.7 → 1.8 ms | 0.7 → 1.7 ms | 10 → 0 |
| Téléphone 390×844 @3×, CPU ralenti 4× | 8.4 → 0.4 ms | 1.3 → 1.6 ms | 0 → 0 |

À gauche de la flèche se trouve 0.2, qui redessinait chaque route, chaque bâtiment et chaque arbre à chaque image ; à droite, cette version. Le travail GPU a été divisé par neuf à dix-neuf, car une image consiste désormais surtout en copies de tuiles. Le thread principal fait un peu plus de travail, parce que la simulation est plus riche (un graphe de rues, plus de voitures, des événements de rue) et que les tuiles sont peintes à mesure que la caméra atteint de nouveaux terrains.

**Notre propre travail**, mesuré avec [mitata](https://github.com/evanwashere/mitata) sur la même machine, Bun 1.3 (`bun run bench`, trafic initialisé, une vue de 1280×800 au centre-ville) :

| Quoi | Temps |
| --- | --- |
| `Traffic.step`, 40 / 80 / 140 voitures | 183 / 322 / 470 µs |
| `Renderer.draw`, 80 voitures, jour / nuit | 227 / 163 µs |
| Une tuile de 512 pixels : sol / bâtiments / viaducs | 389 / 483 / 406 µs |

**À lire avec honnêteté.** Le dessin ici s'exécute face à un contexte sans opération, donc il mesure notre JavaScript, et non la rastérisation du GPU. Une tuile n'est payée qu'une fois, au moment où la caméra en a besoin pour la première fois ; l'anneau juste hors de la vue est peint à l'avance dans un budget de 4 ms par image, de sorte que survoler de nouveaux terrains ne bloque pas. La simulation constitue désormais la plus grande part : à 140 voitures, elle prend environ une demi-milliseconde sur une image de 16.7 ms à 60 Hz, ce qui explique pourquoi le budget adaptatif ajuste le nombre de voitures, et pas seulement la résolution.

## Documentation

- [La simulation](docs/simulation.md) : le graphe de rues, la circulation et ses événements, et l'enveloppe de performances.

## Pourquoi nous l'avons créé

Dans [Ridewolf](https://ridewolf.com), l'application opérateur avait besoin d'un écran verrouillé qui paraisse vivant sans embarquer de vidéos ni vider la batterie. Une ville procédurale fut la réponse, et quelque part entre « les voitures doivent s'arrêter aux feux » et « les entrants doivent céder à l'anneau », elle est devenue discrètement une simulation de trafic avec ses propres opinions. Elle s'est ensuite enrichie de quartiers, d'autoroutes et d'un service de nuit. Elle sert toujours de démo préférée pour les performances adaptatives des canevas.

## Contribuer

Les contributions sont les bienvenues : de nouveaux plans de quartiers, des comportements de véhicules, des événements de rue et des rendus surtout. Consultez le [guide de contribution](https://github.com/Ridewolf/.github/blob/main/CONTRIBUTING.md). Exécutez `bun test`, `bun run lint`, `bun run typecheck` avant une PR. Problèmes de sécurité : [SECURITY.md](https://github.com/Ridewolf/.github/blob/main/SECURITY.md), jamais dans une issue publique.

## Licence

[MIT](LICENSE) © [Ridewolf](https://ridewolf.com)
