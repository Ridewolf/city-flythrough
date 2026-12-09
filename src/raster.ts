/**
 * Raster caches: the parts of a frame that don't change from one frame to the
 * next, drawn once into offscreen canvases and blitted after that.
 *
 * - **The static city** (ground, roads, blocks, roundabouts, parked cars) is a
 *   pure function of coordinates and palette, so it is cut into square tiles in
 *   device pixels. A frame blits the tiles under the view; a tile is drawn the
 *   first time it is needed (the ring just outside the view is drawn ahead, a
 *   couple per frame) and dropped once the camera has left it behind.
 * - **Cars** share one sprite per colour — the arrow with its glow — instead of
 *   a shadowed fill per car per frame.
 * - **Clouds** get one sprite each, redrawn only when the sky recycles the cloud
 *   into a new shape.
 *
 * The pixels are the ones the vector renderer would produce: every sprite and
 * tile is painted by the same functions `renderFrame` uses without a cache.
 */
import {
  ARROW_SPRITE_HALF,
  type Ctx2D,
  drawStaticLayer,
  type Palette,
  paintArrow,
  paintCloud,
} from './render';
import { CLOUD_SHAPES, type Cloud } from './sky';
import type { Viewport } from './traffic';

export type RasterCanvas = HTMLCanvasElement | OffscreenCanvas;
/** Makes a blank canvas of the given size in device pixels. */
export type CanvasFactory = (width: number, height: number) => RasterCanvas;

/**
 * The environment's offscreen canvas: `OffscreenCanvas` where it exists, a
 * detached `<canvas>` otherwise, `null` where there is neither (a test runner,
 * a server render) — the scene then draws without a cache.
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

function context2d(canvas: RasterCanvas, opaque: boolean): Ctx2D {
  // Both canvas kinds take the same arguments; the cast only settles which
  // overload TypeScript picks.
  const ctx = (canvas as HTMLCanvasElement).getContext('2d', { alpha: !opaque });
  if (!ctx) throw new Error('city-flythrough: a 2D context is unavailable for the raster cache');
  return ctx;
}

interface Tile {
  canvas: RasterCanvas;
  ctx: Ctx2D;
}

/** A car sprite: `half` is half its side in CSS px, centred on the car. */
export interface ArrowSprite {
  canvas: RasterCanvas;
  half: number;
}

/** A cloud sprite: its rectangle in CSS px, relative to the cloud's centre. */
export interface CloudSprite {
  canvas: RasterCanvas;
  x: number;
  y: number;
  width: number;
  height: number;
}

interface CloudEntry extends CloudSprite {
  key: string;
}

/**
 * Clouds are soft gradients with nothing sharp in them, so their sprites are
 * painted at half the device resolution and upscaled on the way out: a quarter
 * of the memory, and no difference anyone can see.
 */
const CLOUD_RESOLUTION = 0.5;
/** Spare tile canvases kept for reuse, so panning doesn't churn allocations. */
const TILE_POOL_MAX = 24;

export interface RasterCacheOptions {
  /** Where offscreen canvases come from — see {@link defaultCanvasFactory}. */
  createCanvas: CanvasFactory;
  /** Tile side in device pixels. Default 256. */
  tileSize?: number;
  /** Tiles drawn ahead of need per frame, outside the view. Default 2. */
  prefetchPerFrame?: number;
}

export class RasterCache {
  readonly tileSize: number;
  private readonly create: CanvasFactory;
  private readonly prefetchPerFrame: number;
  private dprValue = 1;
  private palette: Palette | null = null;
  private readonly tiles = new Map<string, Tile>();
  private readonly pool: Tile[] = [];
  private readonly arrows = new Map<string, ArrowSprite>();
  private clouds = new WeakMap<Cloud, CloudEntry>();

  constructor(options: RasterCacheOptions) {
    this.create = options.createCanvas;
    this.tileSize = Math.max(16, Math.round(options.tileSize ?? 256));
    this.prefetchPerFrame = Math.max(0, Math.floor(options.prefetchPerFrame ?? 2));
  }

  /** The device-pixel ratio everything is cached at. */
  get dpr(): number {
    return this.dprValue;
  }

  /** Change the device-pixel ratio; every cached pixel is stale after that. */
  setDpr(dpr: number): void {
    if (!(dpr > 0) || dpr === this.dprValue) return;
    this.dprValue = dpr;
    this.clear();
  }

  /** Tiles currently held (for tests and diagnostics). */
  get tileCount(): number {
    return this.tiles.size;
  }

  /** Drop every cached tile and sprite. Tile canvases go back to the pool. */
  clear(): void {
    for (const tile of this.tiles.values()) this.release(tile);
    this.tiles.clear();
    this.arrows.clear();
    this.clouds = new WeakMap();
  }

  /**
   * Blit the static city for `view` onto `c`, at whole device pixels. `view`
   * should already be snapped (see `snapView`); the offsets are rounded here
   * regardless. Leaves the context's state as it found it.
   */
  blitStatic(c: Ctx2D, pal: Palette, view: Viewport): void {
    if (pal !== this.palette) {
      this.clear();
      this.palette = pal;
    }
    const dpr = this.dprValue;
    const size = this.tileSize;
    const offX = Math.round(view.left * dpr);
    const offY = Math.round(view.top * dpr);
    const tx0 = Math.floor(offX / size);
    const ty0 = Math.floor(offY / size);
    const tx1 = Math.floor((offX + Math.ceil(view.width * dpr) - 1) / size);
    const ty1 = Math.floor((offY + Math.ceil(view.height * dpr) - 1) / size);

    c.save();
    c.setTransform(1, 0, 0, 1, 0, 0);
    for (let ty = ty0; ty <= ty1; ty += 1) {
      for (let tx = tx0; tx <= tx1; tx += 1) {
        c.drawImage(this.tile(tx, ty, pal).canvas, tx * size - offX, ty * size - offY);
      }
    }
    c.restore();

    this.evictOutside(tx0 - 1, tx1 + 1, ty0 - 1, ty1 + 1);
    this.prefetchRing(pal, tx0, tx1, ty0, ty1);
  }

  /** The sprite for a car of this colour, at the current device-pixel ratio. */
  arrowSprite(color: string): ArrowSprite {
    const cached = this.arrows.get(color);
    if (cached) return cached;
    const dpr = this.dprValue;
    // An even side keeps the arrow's centre on a pixel corner, where the
    // vector renderer would put it for a car at a whole-pixel position.
    const side = 2 * Math.ceil(ARROW_SPRITE_HALF * dpr);
    const canvas = this.create(side, side);
    const ctx = context2d(canvas, false);
    ctx.setTransform(dpr, 0, 0, dpr, side / 2, side / 2);
    paintArrow(ctx, color);
    const sprite = { canvas, half: side / 2 / dpr };
    this.arrows.set(color, sprite);
    return sprite;
  }

  /**
   * The sprite for this cloud as it is now. The sky recycles cloud objects in
   * place, so the entry is keyed on what the sprite depends on and repainted
   * when that changes.
   */
  cloudSprite(cloud: Cloud, pal: Palette): CloudSprite {
    if (pal !== this.palette) {
      this.clear();
      this.palette = pal;
    }
    const key = `${cloud.shape}|${cloud.r}|${cloud.alpha}`;
    const entry = this.clouds.get(cloud);
    if (entry && entry.key === key) return entry;

    let minX = 0;
    let minY = 0;
    let maxX = 0;
    let maxY = 0;
    for (const [ox, oy, rf] of CLOUD_SHAPES[cloud.shape] ?? []) {
      minX = Math.min(minX, ox - rf);
      minY = Math.min(minY, oy - rf);
      maxX = Math.max(maxX, ox + rf);
      maxY = Math.max(maxY, oy + rf);
    }
    const scale = this.dprValue * CLOUD_RESOLUTION;
    // One spare pixel all round, so the gradients' last fade isn't clipped.
    const pad = 1 / scale;
    const x = minX * cloud.r - pad;
    const y = minY * cloud.r - pad;
    const pixelW = Math.max(1, Math.ceil((maxX - minX) * cloud.r * scale) + 2);
    const pixelH = Math.max(1, Math.ceil((maxY - minY) * cloud.r * scale) + 2);

    let canvas = entry?.canvas;
    if (canvas) {
      // Assigning a size also clears the canvas — and resets its state.
      canvas.width = pixelW;
      canvas.height = pixelH;
    } else {
      canvas = this.create(pixelW, pixelH);
    }
    const ctx = context2d(canvas, false);
    ctx.setTransform(scale, 0, 0, scale, -x * scale, -y * scale);
    paintCloud(ctx, pal, cloud, 0, 0);

    const sprite: CloudEntry = {
      key,
      canvas,
      x,
      y,
      width: pixelW / scale,
      height: pixelH / scale,
    };
    this.clouds.set(cloud, sprite);
    return sprite;
  }

  private tile(tx: number, ty: number, pal: Palette): Tile {
    const key = `${tx},${ty}`;
    const cached = this.tiles.get(key);
    if (cached) return cached;
    const tile = this.pool.pop() ?? this.newTile();
    const dpr = this.dprValue;
    const size = this.tileSize;
    // Device pixel = world × dpr − tile origin: the same mapping, up to a whole
    // pixel, as a full-view draw — so neighbouring tiles meet without a seam.
    tile.ctx.setTransform(dpr, 0, 0, dpr, -tx * size, -ty * size);
    drawStaticLayer(tile.ctx, pal, {
      left: (tx * size) / dpr,
      top: (ty * size) / dpr,
      width: size / dpr,
      height: size / dpr,
    });
    this.tiles.set(key, tile);
    return tile;
  }

  private newTile(): Tile {
    const canvas = this.create(this.tileSize, this.tileSize);
    // Tiles are opaque (the ground fills them), which lets the canvas skip
    // blending when they're blitted.
    return { canvas, ctx: context2d(canvas, true) };
  }

  private release(tile: Tile): void {
    if (this.pool.length < TILE_POOL_MAX) this.pool.push(tile);
  }

  private evictOutside(tx0: number, tx1: number, ty0: number, ty1: number): void {
    for (const [key, tile] of this.tiles) {
      const comma = key.indexOf(',');
      const tx = Number(key.slice(0, comma));
      const ty = Number(key.slice(comma + 1));
      if (tx < tx0 || tx > tx1 || ty < ty0 || ty > ty1) {
        this.tiles.delete(key);
        this.release(tile);
      }
    }
  }

  /** Draw a few of the missing tiles in the ring just outside the view. */
  private prefetchRing(pal: Palette, tx0: number, tx1: number, ty0: number, ty1: number): void {
    let budget = this.prefetchPerFrame;
    for (let ty = ty0 - 1; ty <= ty1 + 1 && budget > 0; ty += 1) {
      for (let tx = tx0 - 1; tx <= tx1 + 1 && budget > 0; tx += 1) {
        const inside = tx >= tx0 && tx <= tx1 && ty >= ty0 && ty <= ty1;
        if (inside || this.tiles.has(`${tx},${ty}`)) continue;
        this.tile(tx, ty, pal);
        budget -= 1;
      }
    }
  }
}
