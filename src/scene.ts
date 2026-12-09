/**
 * One frame of the city, layer by layer, bottom up:
 *
 * 1. the ground (tiles): districts, roads, parked cars, trees, shadows, lamps;
 * 2. what lies on the road: debris and cones;
 * 3. cars at grade, their shadows and lights, and the traffic lights;
 * 4. the buildings (tiles), which hide the cars behind them;
 * 5. the low viaducts (tiles) and the cars on them, then the high ones;
 * 6. fire, smoke and water; the clouds and their shadows.
 */
import type { Clouds } from './clouds';
import type { Agent, Traffic, Viewport } from './drive';
import {
  carLayer,
  drawCarLights,
  drawCarShadows,
  drawCars,
  drawClouds,
  drawEventAir,
  drawEventGround,
  drawSignals,
  SignalHeads,
  Sprites,
} from './frame';
import type { Look } from './look';
import { buildingPainter, deckPainter, groundPainter } from './paint';
import { type CanvasFactory, type Ctx2D, type Painter, TileLayer } from './tiles';

/** Round a view to whole device pixels (for a host that wants pixel-exact frames). */
export function snapView(view: Viewport, dpr: number): Viewport {
  return {
    left: Math.round(view.left * dpr) / dpr,
    top: Math.round(view.top * dpr) / dpr,
    width: view.width,
    height: view.height,
  };
}

function painters(look: Look): [Painter, Painter, Painter, Painter] {
  return [groundPainter(look), buildingPainter(look), deckPainter(look, 1), deckPainter(look, 2)];
}

/** Margin around the view inside which cars are drawn (a long bus leans in from outside). */
const CAR_MARGIN = 40;

export class Renderer {
  private look: Look;
  private paint: [Painter, Painter, Painter, Painter];
  private readonly layers: [TileLayer, TileLayer, TileLayer, TileLayer] | null;
  private readonly sprites: Sprites;
  private readonly heads = new SignalHeads();
  /** Painting time allowed per frame for tiles ahead of the camera, ms. */
  budgetMs = 4;

  constructor(look: Look, factory: CanvasFactory | null) {
    this.look = look;
    this.paint = painters(look);
    this.sprites = new Sprites(factory);
    this.layers = factory
      ? [
          new TileLayer(this.paint[0], factory, true),
          new TileLayer(this.paint[1], factory, false),
          new TileLayer(this.paint[2], factory, false),
          new TileLayer(this.paint[3], factory, false),
        ]
      : null;
  }

  get current(): Look {
    return this.look;
  }

  setLook(look: Look): void {
    if (look === this.look) return;
    this.look = look;
    this.paint = painters(look);
    for (const [n, l] of (this.layers ?? []).entries()) l.repaint(this.paint[n]);
  }

  setDpr(dpr: number): void {
    for (const l of this.layers ?? []) l.setDpr(dpr);
  }

  clear(): void {
    for (const l of this.layers ?? []) l.clear();
  }

  /** Tiles painted so far, per layer (for the benchmark). */
  get painted(): number[] {
    return (this.layers ?? []).map((l) => l.painted);
  }

  private layer(c: Ctx2D, n: 0 | 1 | 2 | 3, view: Viewport): void {
    const l = this.layers?.[n];
    if (l) {
      // The ground spends the budget first; the others share what it leaves.
      l.blit(c, view, n === 0 ? this.budgetMs : this.budgetMs / 3);
      return;
    }
    this.paint[n](c, view);
  }

  /**
   * Draw a frame. `c` must be in world coordinates scaled for the device
   * (`setTransform(dpr, 0, 0, dpr, -left·dpr, -top·dpr)`); `view` may sit
   * between pixels.
   */
  draw(c: Ctx2D, view: Viewport, traffic: Traffic, clouds: Clouds | null): void {
    const look = this.look;
    const t = traffic.elapsed;
    c.fillStyle = look.backdrop;
    c.fillRect(view.left, view.top, view.width, view.height);
    this.layer(c, 0, view);

    const byLayer: [Agent[], Agent[], Agent[]] = [[], [], []];
    const m = CAR_MARGIN;
    for (const a of traffic.agents) {
      if (a.x < view.left - m || a.x > view.left + view.width + m) continue;
      if (a.y < view.top - m || a.y > view.top + view.height + m + 20) continue;
      byLayer[carLayer(a)].push(a);
    }

    drawEventGround(c, look, traffic.events);
    const ground = byLayer[0];
    drawCarShadows(c, look, ground);
    drawCars(c, look, ground, t);
    drawCarLights(c, look, this.sprites, ground, t);
    drawSignals(c, look, this.sprites, this.heads.get(view), traffic, view);

    this.layer(c, 1, view);
    for (const level of [1, 2] as const) {
      this.layer(c, level === 1 ? 2 : 3, view);
      const cars = byLayer[level];
      if (!cars.length) continue;
      drawCars(c, look, cars, t);
      drawCarLights(c, look, this.sprites, cars, t);
    }

    drawEventAir(c, look, this.sprites, traffic.events, t);
    if (clouds) drawClouds(c, look, this.sprites, clouds.clouds, clouds.sun, view);
  }
}
