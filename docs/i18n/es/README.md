<!-- docs-i18n: generated translation — do not edit by hand.
     locale: es
     source: README.md (ce5b8e633fc3e66e)
     model: claude-haiku-5-5
     generated: 2026-12-09T16:08:24.827Z
     Edit README.md and re-run `docs-i18n translate` instead. -->

> 🌐 This is a generated translation. The canonical document is [README.md](../../../README.md).

<!-- docs-i18n:switcher -->
<p align="center"><sub><a href="../../../README.md">English</a> · <a href="../ru/README.md">Русский</a> · <a href="../ro/README.md">Română</a> · <a href="../de/README.md">Deutsch</a> · <b>Español</b> · <a href="../fr/README.md">Français</a> · <a href="../it/README.md">Italiano</a> · <a href="../pt/README.md">Português</a> · <a href="../uk/README.md">Українська</a> · <a href="../pl/README.md">Polski</a> · <a href="../tr/README.md">Türkçe</a> · <a href="../sv/README.md">Svenska</a> · <a href="../nl/README.md">Nederlands</a> · <a href="../el/README.md">Ελληνικά</a> · <a href="../ar/README.md">العربية</a> · <a href="../he/README.md">עברית</a></sub></p>
<!-- /docs-i18n:switcher -->

<div align="center">
  <picture>
    <source media="(prefers-color-scheme: dark)" srcset="https://raw.githubusercontent.com/Ridewolf/city-flythrough/main/docs/logo-white.png">
    <img src="https://raw.githubusercontent.com/Ridewolf/city-flythrough/main/docs/logo-dark.png" alt="Ridewolf" width="260">
  </picture>
  <h1>@ridewolf/city-flythrough</h1>
  <p>Una ciudad procedural en volumen, con tráfico vivo, sobre un lienzo 2D sencillo.<br>
  Distritos de todas las formas, autopistas y enlaces, eventos en las calles,<br>
  día y noche, y rendimiento adaptativo. Cero dependencias.</p>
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

Una cámara se desliza sobre una ciudad sin fin, vista desde arriba con un ligero ángulo, de modo que los edificios se alzan con muros y tejados y los coches pasan por detrás de ellos. Los distritos son polígonos de todas las formas: uno redondo de vías de circunvalación y avenidas, manzanas triangulares, una cuadrícula cortada por una diagonal, un casco antiguo con un corazón peatonal, suburbios de bucles y callejones sin salida, zonas industriales, parques. Las autopistas los cruzan sobre viaductos, con rombos y tréboles. Los coches respetan sus carriles, hacen cola en los semáforos en rojo, ceden el paso en las rotondas y se incorporan desde las rampas. De vez en cuando ocurre algo: una avería con una grúa, un choque con policía y ambulancia, un incendio, una persecución policial, una carrera callejera, obras en la vía. De día es una maqueta bañada por el sol; de noche se encienden las ventanas, las farolas y los faros.

Nada de esto se graba ni se finge. Es una **micro-simulación real** sobre un mundo que es una función pura de las coordenadas, así que se ejecuta indefinidamente, no almacena nada y nunca se repite.

Creado como fondo de pantalla de bloqueo para una aplicación de movilidad en producción; extraído porque resultó ser del tipo de ingeniería divertida que merece compartirse.

## Inicio rápido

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

O ejecuta la demo incluida: `bun run build && bunx serve .` →
[examples/demo.html](examples/demo.html).

## Qué lo hace interesante

- **Un grafo de calles, no una cuadrícula.** Los distritos son las celdas de un diagrama de Voronoi sobre semillas con perturbación, y cada uno traza sus calles según su propio plan: radial, triangular, cuadrícula, casco antiguo, suburbio, zona industrial, parque. Los bulevares entre ellos se unen en cruces en Y y en X con ángulos irregulares. Un distrito se construye solo a partir de su propia semilla y las de sus vecinos, así que cualquier parte del grafo sin fin puede reconstruirse en cualquier orden y sale igual.
- **Autopistas y enlaces.** Dos familias de viaductos a dos alturas. Donde una autopista cruza un bulevar puede dejar debajo un rombo con cruces señalizados; donde dos autopistas se encuentran, un trébol, cuyos bucles se ajustan al círculo y cuyas rampas se integran a ras del tablero.
- **Volumen.** Un fotograma se dibuja por capas, de abajo arriba: el suelo, los coches a nivel, los edificios (que ocultan los coches que tienen detrás), el tablero bajo y sus coches, el tablero alto y sus coches, y después el humo y las nubes.
- **Tráfico honesto.** Carriles con curvas de conexión en cada cruce, seguimiento entre coches, semáforos en rojo, ceda el paso en las intersecciones en T y en las rotondas, incorporaciones y cambios de carril con comprobación de huecos, y apartarse para las sirenas. Los coches y las nubes aparecen y desaparecen solo fuera del encuadre, así que nada surge ni se va en pantalla de forma brusca.
- **Eventos en la calle.** Al azar, unos pocos por minuto: una avería, un choque, un incendio, una persecución policial, una carrera callejera, un servicio de ambulancia, obras que cierran un carril. Los equipos de emergencia llegan al lugar por el grafo. `events: false` los desactiva; `minimal` también.
- **Rápido porque la mayor parte está quieta.** El suelo, los edificios y los viaductos se pintan una vez en teselas y se copian con desplazamientos de subpíxel, así que la cámara se desliza sin temblar; los resplandores y las nubes son sprites. Además: un benchmark al montar que ajusta el tráfico y el límite de DPR al dispositivo, un control en ejecución que retira coches si los térmicos se disparan, un límite de fotogramas, una pausa cuando el lienzo está oculto y un único fotograma estático bajo `prefers-reduced-motion`.
- **Comprobable por diseño.** Toda la aleatoriedad pasa por un RNG inyectado. La suite ejecuta tráfico con semilla y verifica invariantes reales: los semáforos nunca dan verde a dos vías que se cruzan a la vez, ningún coche ni nube nace o desaparece dentro de la vista, los equipos llegan desde fuera de pantalla, cada tipo de evento se desarrolla y se despeja, y una incorporación en trébol no se acumula.

## API

| Exportación | Propósito |
| --- | --- |
| `createCityFlythrough(canvas, options)` | El fondo completo: `start` / `stop` / `setTheme` / `destroy`, además de los manejadores en vivo `traffic` y `clouds`. |
| `Traffic`, `Clouds` | La simulación, utilizable sin interfaz (así la ejecutan las pruebas). |
| `Renderer`, `DAY`, `NIGHT` | El renderizador y los dos aspectos: trae tu propio bucle o tu propio `Look`. |
| `net`, `Net` | El grafo de calles: vías, cruces, carriles, como funciones puras de la posición. |
| `TileLayer`, `defaultCanvasFactory` | La caché de teselas, reutilizable para cualquier capa que no se mueva. |
| `measurePerfFactor`, `dprCapFor` | El benchmark del dispositivo, reutilizable para cualquier escena en lienzo. |
| `agentDrawPos` | Dónde se pinta un coche, en coordenadas del mundo, para overlays que deban coincidir con el renderizador. |

Opciones: `minimal`, `theme` / `look`, `events`, `rng` (escenas deterministas),
`respectReducedMotion`, `cache`, `pauseWhenHidden` y `onOverlay`.

### Dibujar sobre la escena

`onOverlay` se ejecuta una vez por fotograma renderizado, después de la escena, con el contexto ya en **coordenadas del mundo**, así que `agentDrawPos(car)` cae donde se dibujó ese coche, sin aritmética de viewport:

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

La transformación es una escala para el dispositivo más una traslación, así que el texto y los anchos de línea mantienen sus tamaños en píxeles CSS. Todo lo que persista entre fotogramas debe avanzar en `dt` y soltar su sujeto en cuanto salga de `agents`: los coches se liberan cuando salen de pantalla, y un manejador conservado más allá de eso fija un overlay a un coche que la escena ya no dibuja.

### Actualizar desde 0.2

La ciudad de base es nueva, así que la API de bajo nivel cambió; la API propia del fondo no. `createCityFlythrough`, `theme`, `setTheme`, `minimal`, `onOverlay`, `agentDrawPos` y el `color` y `mode` de un agente funcionan como antes.

- `fly.sim` ahora es `fly.traffic`, y `fly.sky` es `fly.clouds`.
- La opción `palette` ahora es `look` (un `Look`, como `DAY` o `NIGHT`).
- El mundo en cuadrícula y su renderizador han desaparecido: `TrafficSim`, `Sky`, `renderFrame`,
  `PALETTE_DARK`, `PALETTE_LIGHT`, `roadInfo`, `lightGreen`, `blockKind` y el resto de funciones de cuadrícula. Usa `Traffic`, `Clouds`, `Renderer` y `net` en su lugar.
- Ya no hay aeronaves.

## Rendimiento

**En el navegador.** Chrome en un Apple M4, una traza CDP del bucle de fotogramas real, tiempo por fotograma en cada hilo, cinco segundos por ejecución:

| Escena | Proceso de GPU | Hilo principal | Fotogramas perdidos |
| --- | --- | --- | --- |
| Portátil 1440×900 @2×, noche | 16.2 → 1.7 ms | 0.7 → 1.8 ms | 9 → 0 |
| Portátil 1440×900 @2×, día | 15.7 → 1.8 ms | 0.7 → 1.7 ms | 10 → 0 |
| Teléfono 390×844 @3×, CPU ralentizada 4× | 8.4 → 0.4 ms | 1.3 → 1.6 ms | 0 → 0 |

A la izquierda de la flecha está 0.2, que repintaba cada calle, edificio y árbol en cada fotograma; a la derecha, esta versión. El trabajo en GPU bajó entre nueve y diecinueve veces porque ahora un fotograma es sobre todo copias de teselas. El hilo principal hace algo más, porque la simulación es más rica (un grafo de calles, más coches, eventos en la calle) y las teselas se pintan a medida que la cámara alcanza terreno nuevo.

**Trabajo propio**, medido con [mitata](https://github.com/evanwashere/mitata) en la misma máquina, Bun 1.3 (`bun run bench`, tráfico con semilla, una vista de 1280×800 en el centro):

| Qué | Tiempo |
| --- | --- |
| `Traffic.step`, 40 / 80 / 140 coches | 183 / 322 / 470 µs |
| `Renderer.draw`, 80 coches, día / noche | 227 / 163 µs |
| Una tesela de 512 píxeles: suelo / edificios / viaductos | 389 / 483 / 406 µs |

**Léanse con honestidad.** El dibujo aquí se ejecuta contra un contexto sin operaciones, así que mide nuestro JavaScript, no la rasterización de la GPU. Una tesela se paga una vez, cuando la cámara la necesita por primera vez; el anillo justo fuera de la vista se pinta por adelantado con un presupuesto de 4 ms por fotograma, así que volar hacia terreno nuevo no se atasca. La simulación es ahora la mayor parte: con 140 coches ocupa cerca de medio milisegundo de un fotograma de 16.7 ms a 60 Hz, por lo que el presupuesto adaptativo escala el número de coches, no solo la resolución.

## Documentación

- [La simulación](docs/simulation.md): el grafo de calles, el tráfico y sus eventos, y el margen de rendimiento.

## Por qué lo creamos

En [Ridewolf](https://ridewolf.com), la aplicación del operador necesitaba una pantalla de bloqueo que pareciera viva sin enviar recursos de vídeo ni gastar batería. Una ciudad procedural fue la respuesta, y en algún punto entre «los coches deben parar en los semáforos» y «quienes entran deben ceder al anillo», se convirtió discretamente en una simulación de tráfico con opiniones. Después creció con distritos, autopistas y un turno de noche. Sigue sirviendo también como nuestra demo favorita de rendimiento adaptativo en lienzos.

## Contribuir

Las contribuciones son bienvenidas: sobre todo nuevos planes de distrito, comportamientos de vehículos, eventos en la calle y aspectos visuales. Consulta la [guía de contribución](https://github.com/Ridewolf/.github/blob/main/CONTRIBUTING.md). Ejecuta `bun test`, `bun run lint`, `bun run typecheck` antes de un PR. Problemas de seguridad: [SECURITY.md](https://github.com/Ridewolf/.github/blob/main/SECURITY.md), nunca en un issue público.

## Licencia

[MIT](LICENSE) © [Ridewolf](https://ridewolf.com)
