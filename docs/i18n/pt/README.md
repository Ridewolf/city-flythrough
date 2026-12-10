<!-- docs-i18n: generated translation — do not edit by hand.
     locale: pt
     source: README.md (ce5b8e633fc3e66e)
     model: claude-haiku-5-5
     generated: 2026-12-09T16:08:24.830Z
     Edit README.md and re-run `docs-i18n translate` instead. -->

> 🌐 This is a generated translation. The canonical document is [README.md](../../../README.md).

<!-- docs-i18n:switcher -->
<p align="center"><sub><a href="../../../README.md">English</a> · <a href="../ru/README.md">Русский</a> · <a href="../ro/README.md">Română</a> · <a href="../de/README.md">Deutsch</a> · <a href="../es/README.md">Español</a> · <a href="../fr/README.md">Français</a> · <a href="../it/README.md">Italiano</a> · <b>Português</b> · <a href="../uk/README.md">Українська</a> · <a href="../pl/README.md">Polski</a> · <a href="../tr/README.md">Türkçe</a> · <a href="../sv/README.md">Svenska</a> · <a href="../nl/README.md">Nederlands</a> · <a href="../el/README.md">Ελληνικά</a> · <a href="../ar/README.md">العربية</a> · <a href="../he/README.md">עברית</a></sub></p>
<!-- /docs-i18n:switcher -->

<div align="center">
  <picture>
    <source media="(prefers-color-scheme: dark)" srcset="https://raw.githubusercontent.com/Ridewolf/city-flythrough/main/docs/logo-white.png">
    <img src="https://raw.githubusercontent.com/Ridewolf/city-flythrough/main/docs/logo-dark.png" alt="Ridewolf" width="260">
  </picture>
  <h1>@ridewolf/city-flythrough</h1>
  <p>Uma cidade procedural em volume, com tráfego vivo, sobre uma tela 2D simples.<br>
  Distritos de todas as formas, autoestradas e nós de ligação, eventos de rua,<br>
  dia e noite, e desempenho adaptativo. Zero dependências.</p>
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

Uma câmara desliza sobre uma cidade sem fim, vista de cima e num ligeiro ângulo, de modo que os edifícios se erguem com paredes e telhados e os carros passam por trás deles. Os distritos são polígonos de todas as formas: um redondo, com anéis viários e avenidas, quarteirões triangulares, uma grelha cortada por uma diagonal, uma cidade antiga com um coração pedonal, subúrbios de laços e becos sem saída, zonas industriais, parques. As autoestradas passam sobre eles em viadutos, com nós em losango e em trevo. Os carros mantêm-se nas suas faixas, formam fila nos semáforos vermelhos, cedem passagem nas rotundas e entram na via a partir das rampas. De vez em quando acontece algo: uma avaria e um reboque, um acidente com polícia e ambulância, um incêndio, uma perseguição policial, uma corrida de rua, obras na via. De dia é uma maquete iluminada pelo sol; à noite acendem-se as janelas, os candeeiros de rua e os faróis.

Nada disto é gravado nem fabricado. É uma **micro-simulação real** sobre um mundo que é uma função pura das coordenadas, por isso corre para sempre, não guarda nada e nunca se repete.

Construído como fundo de ecrã de bloqueio para uma aplicação de mobilidade em produção; extraído porque se revelou o tipo de engenharia divertida que vale a pena partilhar.

## Início rápido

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

Ou execute a demonstração incluída: `bun run build && bunx serve .` →
[examples/demo.html](examples/demo.html).

## O que tem de interessante

- **Um grafo de ruas, não uma grelha.** Os distritos são as células de um diagrama de Voronoi sobre sementes com ligeira perturbação, e cada um traça as suas ruas segundo o seu próprio plano: radial, triangular, grelha, cidade antiga, subúrbio, zona industrial, parque. As avenidas entre eles encontram-se em junções em Y e em X, com ângulos irregulares. Um distrito é construído apenas a partir da sua própria semente e das sementes dos vizinhos, por isso qualquer parte do grafo infinito pode ser reconstruída em qualquer ordem e sai sempre igual.
- **Autoestradas e nós de ligação.** Duas famílias de viadutos a duas alturas. Onde uma autoestrada cruza uma avenida, pode descer um losango com junções sinalizadas por baixo; onde se encontram duas autoestradas, forma-se um trevo, com as voltas a juntarem-se suavemente ao círculo e as rampas a entrarem rasantes no tabuleiro.
- **Volume.** Um fotograma é desenhado em camadas, de baixo para cima: o solo, os carros ao nível do chão, os edifícios (que escondem os carros atrás de si), o tabuleiro inferior e os seus carros, o tabuleiro superior e os seus carros, depois o fumo e as nuvens.
- **Tráfego honesto.** Faixas com curvas de ligação em todas as junções, seguimento entre carros, semáforos vermelhos, cedência de passagem em entroncamentos em T e em rotundas, entradas e mudanças de faixa verificadas por intervalo, e encostar-se para deixar passar as sirenes. Carros e nuvens surgem e saem apenas fora da moldura, por isso nada aparece nem desaparece à vista.
- **Eventos de rua.** Ao acaso, alguns por minuto: uma avaria, um acidente, um incêndio, uma perseguição policial, uma corrida de rua, uma saída de ambulância, obras que fecham uma faixa. Os socorristas conduzem até ao local ao longo do grafo. `events: false` desliga-os; `minimal` também.
- **Rápido porque a maior parte está parada.** O solo, os edifícios e os viadutos são pintados uma vez em tiles e colocados com deslocamentos subpixel, para que a câmara deslize sem tremer; os brilhos e as nuvens são sprites. A isto somam-se: um benchmark no arranque que ajusta o tráfego e o limite de DPR ao dispositivo, uma proteção em tempo de execução que retira carros se o dispositivo aquecer, um limite de frames, uma pausa quando a tela está oculta, e um único fotograma estático sob `prefers-reduced-motion`.
- **Testável por construção.** Toda a aleatoriedade passa por um RNG injetado. A suite executa tráfego com semente e verifica invariantes reais: os semáforos nunca ficam verdes para duas vias que se cruzam ao mesmo tempo, nenhum carro ou nuvem nasce ou sai dentro da vista, os socorristas chegam de fora do ecrã, cada tipo de evento se desenrola e termina, e um trevo não acumula filas na junção.

## API

| Exportação | Finalidade |
| --- | --- |
| `createCityFlythrough(canvas, options)` | O fundo completo: `start` / `stop` / `setTheme` / `destroy`, mais as pegas ativas `traffic` e `clouds`. |
| `Traffic`, `Clouds` | A simulação, utilizável sem interface gráfica (é assim que os testes a executam). |
| `Renderer`, `DAY`, `NIGHT` | O renderizador e os dois aspetos: traga o seu próprio ciclo, ou o seu próprio `Look`. |
| `net`, `Net` | O grafo de ruas: estradas, junções, faixas, como funções puras da posição. |
| `TileLayer`, `defaultCanvasFactory` | A cache de tiles, reutilizável para qualquer camada que não se mova. |
| `measurePerfFactor`, `dprCapFor` | O benchmark de dispositivo, reutilizável para qualquer cena em canvas. |
| `agentDrawPos` | Onde um carro é pintado, em coordenadas do mundo, para sobreposições que têm de coincidir com o renderizador. |

Opções: `minimal`, `theme` / `look`, `events`, `rng` (cenas determinísticas),
`respectReducedMotion`, `cache`, `pauseWhenHidden` e `onOverlay`.

### Desenhar sobre a cena

`onOverlay` é executado uma vez por cada frame renderizado, depois da cena, com o contexto já em **coordenadas do mundo**, por isso `agentDrawPos(car)` cai exatamente onde esse carro foi desenhado, sem qualquer aritmética de viewport:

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

A transformação é uma escala para o dispositivo mais uma translação, por isso o texto e as larguras das linhas mantêm os seus tamanhos em pixels CSS. Tudo o que persista entre frames deve avançar em `dt` e largar o seu alvo assim que sair de `agents`: os carros são libertados quando ficam fora da tela, e uma pega mantida para além disso fixa uma sobreposição a um carro que a cena já não desenha.

### Atualização a partir da 0.2

A cidade por baixo é nova, por isso a API de baixo nível mudou; a API própria do fundo não mudou. `createCityFlythrough`, `theme`, `setTheme`, `minimal`, `onOverlay`, `agentDrawPos` e os `color` e `mode` de um agente continuam a funcionar como antes.

- `fly.sim` passa a ser `fly.traffic`, e `fly.sky` passa a ser `fly.clouds`.
- A opção `palette` passa a ser `look` (um `Look`, como `DAY` ou `NIGHT`).
- O mundo em grelha e o seu renderizador deixaram de existir: `TrafficSim`, `Sky`, `renderFrame`,
  `PALETTE_DARK`, `PALETTE_LIGHT`, `roadInfo`, `lightGreen`, `blockKind` e o resto das funções de grelha. Use em vez disso `Traffic`, `Clouds`, `Renderer` e `net`.
- Já não existem aeronaves.

## Desempenho

**No browser.** Chrome num Apple M4, um trace CDP do ciclo de frames real, tempo por frame em cada thread, cinco segundos por execução:

| Cena | Processo GPU | Thread principal | Frames perdidos |
| --- | --- | --- | --- |
| Portátil 1440×900 @2×, noite | 16.2 → 1.7 ms | 0.7 → 1.8 ms | 9 → 0 |
| Portátil 1440×900 @2×, dia | 15.7 → 1.8 ms | 0.7 → 1.7 ms | 10 → 0 |
| Telemóvel 390×844 @3×, CPU abrandada 4× | 8.4 → 0.4 ms | 1.3 → 1.6 ms | 0 → 0 |

À esquerda da seta está a versão 0.2, que redesenhava todas as estradas, edifícios e árvores em cada frame; à direita está esta versão. O trabalho da GPU caiu entre nove e dezanove vezes, porque um frame é agora sobretudo blits de tiles. A thread principal faz um pouco mais, porque a simulação é mais rica (grafo de ruas, mais carros, eventos de rua) e os tiles são pintados à medida que a câmara chega a terreno novo.

**Trabalho próprio**, medido com [mitata](https://github.com/evanwashere/mitata) na mesma máquina, Bun 1.3 (`bun run bench`, tráfego com semente, vista de 1280×800 no centro):

| O quê | Tempo |
| --- | --- |
| `Traffic.step`, 40 / 80 / 140 carros | 183 / 322 / 470 µs |
| `Renderer.draw`, 80 carros, dia / noite | 227 / 163 µs |
| Um tile de 512 pixels: solo / edifícios / viadutos | 389 / 483 / 406 µs |

**Leia isto com honestidade.** O desenho aqui corre contra um contexto nulo, por isso é o nosso JavaScript que está a ser medido, não a rasterização da GPU. Um tile é pago uma vez, quando a câmara o necessita pela primeira vez; o anel imediatamente fora da vista é pintado antecipadamente dentro de um orçamento de 4 ms por frame, para que voar sobre terreno novo não provoque paragens. A simulação é agora a maior parte: com 140 carros leva cerca de meio milissegundo de um frame de 16,7 ms a 60 Hz, e é por isso que o orçamento adaptativo escala o número de carros, e não apenas a resolução.

## Documentação

- [A simulação](docs/simulation.md): o grafo de ruas, o tráfego e os seus eventos, e o envelope de desempenho.

## Por que construímos isto

No [Ridewolf](https://ridewolf.com), a aplicação para operadores precisava de um ecrã de bloqueio que parecesse vivo, sem enviar recursos de vídeo nem gastar bateria. Uma cidade procedural foi a resposta, e algures entre "os carros devem parar nos semáforos" e "quem entra tem de ceder ao anel", transformou-se discretamente numa simulação de tráfego com opiniões próprias. Mais tarde cresceu para incluir distritos, autoestradas e um turno da noite. Continua também a servir como a nossa demonstração preferida de desempenho adaptativo em canvas.

## Como contribuir

Contribuições bem-vindas: sobretudo novos planos de distritos, comportamentos de veículos, eventos de rua e aspetos. Veja o [guia de contribuição](https://github.com/Ridewolf/.github/blob/main/CONTRIBUTING.md). Execute `bun test`, `bun run lint`, `bun run typecheck` antes de abrir um PR. Problemas de segurança: [SECURITY.md](https://github.com/Ridewolf/.github/blob/main/SECURITY.md), nunca numa issue pública.

## Licença

[MIT](LICENSE) © [Ridewolf](https://ridewolf.com)
