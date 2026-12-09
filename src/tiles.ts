/**
 * A layer of the city that does not move, cut into square tiles in device
 * pixels and painted once: a frame blits the tiles under the view. A tile is
 * painted the first time it is needed, the ring just outside the view is
 * painted ahead within a small time budget per frame, and tiles the camera has
 * left are dropped and their canvases reused.
 *
 * A transparent layer (the buildings above the cars, the viaducts) may paint
 * nothing at all on most tiles; such tiles keep no canvas.
 */
import type { Viewport } from './drive';

export type Ctx2D = CanvasRenderingContext2D | OffscreenCanvasRenderingContext2D;
export type TileCanvas = HTMLCanvasElement | OffscreenCanvas;
/** Makes a blank canvas of the given size in device pixels. */
export type CanvasFactory = (width: number, height: number) => TileCanvas;
/** Paints the world rectangle `rect` (context already in world coordinates); says whether it drew anything. */
export type Painter = (c: Ctx2D, rect: Viewport) => boolean;

/**
 * The environment's offscreen canvas: `OffscreenCanvas` where it exists, a
 * detached `<canvas>` otherwise, `null` where there is neither (a test runner,
 * a server render) — the scene then draws without tiles.
 */
export function defaultCanvasFactory(): CanvasFactory | null {
  if (typeof OffscreenCanvas === 'function') {
    return (width, height) => new OffscreenCanvas(width, height);
  }
  if (typeof document !== 'undefined' && typeof document.createElement === 'function') {
    return (width, height) => {
      const canvas = document.createElement('canvas');
      canvas.width = width;
      canvas.height = height;
      return canvas;
    };
  }
  return null;
}

interface Tile {
  canvas: TileCanvas;
  ctx: Ctx2D;
}

/** Tile edge in device pixels. */
export const TILE = 512;
/**
 * A tile is painted this many device pixels past its right and bottom edges
 * and laps over its neighbours, so tiles blitted at fractional offsets (a
 * camera that glides instead of stepping a whole pixel) leave no seam.
 */
export const LAP = 1;
/** Most tiles kept for reuse. */
const POOL = 12;

export class TileLayer {
  private dpr = 1;
  /** Painted tiles; `null` for a tile that came out empty. */
  private readonly tiles = new Map<string, Tile | null>();
  private readonly pool: Tile[] = [];
  /** Painted so far (for tests and the benchmark). */
  painted = 0;

  constructor(
    private painter: Painter,
    private readonly create: CanvasFactory,
    private readonly opaque: boolean,
    private readonly now: () => number = () => performance.now(),
  ) {}

  /** Paint with another painter from now on (a theme change); every tile is repainted. */
  repaint(painter?: Painter): void {
    if (painter) this.painter = painter;
    for (const t of this.tiles.values()) if (t && this.pool.length < POOL) this.pool.push(t);
    this.tiles.clear();
  }

  setDpr(dpr: number): void {
    if (dpr === this.dpr) return;
    this.dpr = dpr;
    this.pool.length = 0;
    this.tiles.clear();
  }

  clear(): void {
    this.tiles.clear();
    this.pool.length = 0;
  }

  /** How many tiles hold a canvas now. */
  get live(): number {
    let n = 0;
    for (const t of this.tiles.values()) if (t) n += 1;
    return n;
  }

  /**
   * Draw the tiles under `view`, at fractional offsets so the city glides,
   * then paint ahead around it for at most `budgetMs`.
   */
  blit(c: Ctx2D, view: Viewport, budgetMs = 4): void {
    const { dpr } = this;
    const offX = view.left * dpr;
    const offY = view.top * dpr;
    const tx0 = Math.floor(offX / TILE);
    const ty0 = Math.floor(offY / TILE);
    const tx1 = Math.floor((offX + Math.ceil(view.width * dpr) - 1) / TILE);
    const ty1 = Math.floor((offY + Math.ceil(view.height * dpr) - 1) / TILE);
    c.save();
    c.setTransform(1, 0, 0, 1, 0, 0);
    for (let ty = ty0; ty <= ty1; ty += 1) {
      for (let tx = tx0; tx <= tx1; tx += 1) {
        const t = this.tile(tx, ty);
        if (t) c.drawImage(t.canvas, tx * TILE - offX, ty * TILE - offY);
      }
    }
    c.restore();
    for (const [key, t] of this.tiles) {
      const comma = key.indexOf(',');
      const a = Number(key.slice(0, comma));
      const b = Number(key.slice(comma + 1));
      if (a < tx0 - 1 || a > tx1 + 1 || b < ty0 - 1 || b > ty1 + 1) {
        this.tiles.delete(key);
        if (t && this.pool.length < POOL) this.pool.push(t);
      }
    }
    const until = this.now() + budgetMs;
    for (let ty = ty0 - 1; ty <= ty1 + 1; ty += 1) {
      for (let tx = tx0 - 1; tx <= tx1 + 1; tx += 1) {
        if (this.now() > until) return;
        if (!this.tiles.has(`${tx},${ty}`)) this.tile(tx, ty);
      }
    }
  }

  private tile(tx: number, ty: number): Tile | null {
    const key = `${tx},${ty}`;
    const hit = this.tiles.get(key);
    if (hit !== undefined) return hit;
    let t = this.pool.pop();
    if (!t) {
      const canvas = this.create(TILE + LAP, TILE + LAP);
      const ctx = (canvas as HTMLCanvasElement).getContext('2d', { alpha: !this.opaque });
      if (!ctx) throw new Error('city-flythrough: a 2D context is unavailable for the tiles');
      t = { canvas, ctx };
    }
    const { dpr } = this;
    t.ctx.setTransform(1, 0, 0, 1, 0, 0);
    t.ctx.clearRect(0, 0, TILE + LAP, TILE + LAP);
    t.ctx.setTransform(dpr, 0, 0, dpr, -tx * TILE, -ty * TILE);
    this.painted += 1;
    const drew = this.painter(t.ctx, {
      left: (tx * TILE) / dpr,
      top: (ty * TILE) / dpr,
      width: (TILE + LAP) / dpr,
      height: (TILE + LAP) / dpr,
    });
    if (!drew && !this.opaque) {
      if (this.pool.length < POOL) this.pool.push(t);
      this.tiles.set(key, null);
      return null;
    }
    this.tiles.set(key, t);
    return t;
  }
}
