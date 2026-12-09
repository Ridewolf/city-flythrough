/**
 * The orchestrator: camera, frame loop, adaptive performance, lifecycle.
 * `createCityFlythrough(canvas)` is the whole public API — everything below
 * it (the street network, traffic, clouds, painters) is exported for reuse and
 * testing.
 */
import { Clouds } from './clouds';
import { type Agent, Traffic, type Viewport } from './drive';
import { type District, districtAt } from './land';
import { DAY, type Look, NIGHT } from './look';
import { dprCapFor, measurePerfFactor } from './perf';
import { Renderer } from './scene';
import { defaultCanvasFactory } from './tiles';

export { type Cloud, type CloudOptions, Clouds } from './clouds';
export {
  type Agent,
  agentDrawPos,
  DIMS,
  type DriveOptions,
  type EventKind,
  type Mode,
  PAINTS,
  type Role,
  type StreetEvent,
  Traffic,
  type VehicleKind,
  type Viewport,
} from './drive';
export { LIFT, type Pt } from './geom';
export { Net, net } from './graph';
export { alpha, DAY, type Look, mix, NIGHT, shade } from './look';
export { dprCapFor, factorFromMs, measurePerfFactor } from './perf';
export { Renderer, snapView } from './scene';
export {
  type CanvasFactory,
  type Ctx2D,
  defaultCanvasFactory,
  type Painter,
  TILE,
  TileLayer,
} from './tiles';

const CAM_SPEED = 34;
/** View area (with the band round it where cars come and go) per car, px². */
const AREA_PER_CAR = 29_000;
const MAX_CARS = 140;
const MIN_CARS = 14;
const MIN_CARS_MINIMAL = 8;
/** The band outside the view where cars are kept, px each side. */
const BAND = 150;
// Runtime guard: if the average frame over a ~2s window is slower than this
// (under 25 fps — thermal throttling the benchmark missed), drop a quarter of
// the cars and clouds and check again next window.
const SHED_FRAME_S = 0.04;
const SHED_WINDOW_S = 2;
const FPS_CAP = 60;
const FPS_CAP_MINIMAL = 30;
/** How good a district is to open on: busy streets, not a park or a wall of towers. */
const OPENING: Record<District, number> = { core: 2, mid: 3, homes: 3, works: 1, green: 0 };

/** Somewhere lively to start: the best of a few random points. */
function startPoint(rng: () => number): [number, number] {
  let best: [number, number] = [0, 0];
  let score = -1;
  for (let n = 0; n < 8; n += 1) {
    const x = rng() * 8000;
    const y = rng() * 8000;
    const s = OPENING[districtAt(x, y)];
    if (s > score) {
      score = s;
      best = [x, y];
    }
  }
  return best;
}

export interface CityFlythroughOptions {
  /**
   * Bare-bones variant for pages where the backdrop is scenery, not the main
   * act: fewer cars and clouds, street events off, DPR cap lowered, frame cap
   * 30 fps.
   */
  minimal?: boolean;
  /** `'light'` is the city by day, `'dark'` the city at night; switchable via `setTheme`. Default `'dark'`. */
  theme?: 'dark' | 'light';
  /** A look of your own (wins over `theme` until `setTheme` is called). */
  look?: Look;
  /** Street events — crashes, fires, chases, races, road works. Default on, off when `minimal`. */
  events?: boolean;
  /** Injectable RNG for deterministic scenes. Default `Math.random`. */
  rng?: () => number;
  /** Respect `prefers-reduced-motion` (render one static frame). Default true. */
  respectReducedMotion?: boolean;
  /**
   * Draw on top of the finished scene, once per rendered frame.
   *
   * The context arrives in **world coordinates** — the same space the scene was
   * drawn in, so `agentDrawPos(agent)` lands where that car is on screen with no
   * conversion. The transform is a scale for the device plus a translation, so
   * text and line widths keep their CSS pixel sizes. Save/restore is handled
   * around the call.
   *
   * Anything stateful (a label that fades, a marker that follows one car) should
   * advance on `dt` and drop its subject when it leaves `agents` — cars are let
   * go once they are off screen, and a handle kept past that would pin an
   * overlay to a car the scene no longer draws.
   */
  onOverlay?: (ctx: CanvasRenderingContext2D, frame: OverlayFrame) => void;
  /**
   * Keep the parts of the city that do not move as tiles and the glows and
   * clouds as sprites, so a frame is mostly blits instead of thousands of vector
   * paths. Default `true`; falls back to plain drawing where there is no
   * offscreen canvas.
   */
  cache?: boolean;
  /**
   * Stop drawing while the canvas is scrolled out of view or hidden
   * (`IntersectionObserver`), and resume when it is back. Default `true`.
   */
  pauseWhenHidden?: boolean;
}

/** What an `onOverlay` callback is handed for the frame it is drawing onto. */
export interface OverlayFrame {
  /** Seconds since the previous rendered frame; `0` on the static reduced-motion frame. */
  dt: number;
  /** Seconds the scene has been running. */
  elapsed: number;
  /** The visible world rectangle. */
  view: Viewport;
  /**
   * The vehicles on the streets (road-works barriers aside) — the same objects
   * from one frame to the next, so `agents.includes(car)` tells whether a car
   * is still there.
   */
  agents: readonly Agent[];
}

export interface CityFlythrough {
  start(): void;
  stop(): void;
  setTheme(theme: 'dark' | 'light'): void;
  /** Live handles for inspection and tests. */
  readonly traffic: Traffic;
  readonly clouds: Clouds;
  destroy(): void;
}

export function createCityFlythrough(
  canvas: HTMLCanvasElement,
  options: CityFlythroughOptions = {},
): CityFlythrough {
  const minimal = options.minimal ?? false;
  const rng = options.rng ?? Math.random;
  const lookFor = (theme: 'dark' | 'light' | undefined): Look => (theme === 'light' ? DAY : NIGHT);
  let look = options.look ?? lookFor(options.theme);

  const reduced =
    (options.respectReducedMotion ?? true) &&
    typeof window !== 'undefined' &&
    (window.matchMedia?.('(prefers-reduced-motion: reduce)').matches ?? false);

  // Benchmark BEFORE the first resize — the DPR cap depends on the factor.
  const factor = measurePerfFactor();
  const dprCap = minimal ? Math.min(dprCapFor(factor), 1.5) : dprCapFor(factor);
  const frameInterval = 1000 / (minimal ? FPS_CAP_MINIMAL : FPS_CAP);
  const minCars = minimal ? MIN_CARS_MINIMAL : MIN_CARS;
  /** Cars per area, as a share of the full density; cut when frames run slow. */
  let density = Math.min(1, factor) * (minimal ? 0.45 : 1);

  const factory = (options.cache ?? true) ? defaultCanvasFactory() : null;
  const renderer = new Renderer(look, factory);
  const traffic = new Traffic({ rng, events: options.events ?? !minimal });
  traffic.night = look.night;
  const clouds = new Clouds({ rng, density: minimal ? 0.5 : 1 });

  let ctx: CanvasRenderingContext2D | null = null;
  let raf = 0;
  let running = false;
  let lastTs = 0;
  let viewW = 0;
  let viewH = 0;
  let [camX, camY] = startPoint(rng);
  let heading = rng() * Math.PI * 2;
  let elapsed = 0;
  let frameAcc = 0;
  let frameCount = 0;
  let onScreen = true;
  const shown: Agent[] = [];

  const dprNow = (): number =>
    Math.min((typeof window !== 'undefined' && window.devicePixelRatio) || 1, dprCap);

  const view = (): Viewport => ({
    left: camX - viewW / 2,
    top: camY - viewH / 2,
    width: viewW,
    height: viewH,
  });

  function targetCars(): number {
    const area = (viewW + 2 * BAND) * (viewH + 2 * BAND);
    return Math.max(minCars, Math.min(MAX_CARS, Math.round((area / AREA_PER_CAR) * density)));
  }

  function resize(): void {
    const dpr = dprNow();
    viewW = canvas.clientWidth || window.innerWidth;
    viewH = canvas.clientHeight || window.innerHeight;
    canvas.width = Math.floor(viewW * dpr);
    canvas.height = Math.floor(viewH * dpr);
    ctx = canvas.getContext('2d', { alpha: false });
    renderer.setDpr(dpr);
  }

  function draw(dt: number): void {
    if (!ctx) return;
    const dpr = dprNow();
    // Not snapped to whole pixels: the tiles are blitted at fractional
    // offsets, so the camera glides instead of stepping a pixel at a time.
    const v = view();
    traffic.target = targetCars();
    traffic.step(dt, v);
    clouds.update(dt, v);
    ctx.setTransform(dpr, 0, 0, dpr, -v.left * dpr, -v.top * dpr);
    renderer.draw(ctx, v, traffic, clouds);

    if (options.onOverlay) {
      shown.length = 0;
      for (const a of traffic.agents) if (a.role !== 'block') shown.push(a);
      ctx.save();
      options.onOverlay(ctx, { dt, elapsed: traffic.elapsed, view: v, agents: shown });
      ctx.restore();
    }
  }

  function frame(ts: number): void {
    if (!running) return;
    if (!onScreen) {
      // Off screen: let the loop lapse. The observer restarts it (and clears
      // lastTs, so the first frame back doesn't see the gap as one long dt).
      raf = 0;
      return;
    }
    raf = requestAnimationFrame(frame);
    // Frame-rate cap: skip this vsync until frameInterval has elapsed since
    // the last RENDERED frame. lastTs only advances on a real render, so dt
    // stays accurate — we just draw less often.
    if (frameInterval && lastTs && ts - lastTs < frameInterval - 1) return;
    const dt = lastTs ? Math.min(0.05, (ts - lastTs) / 1000) : 0;
    lastTs = ts;
    elapsed += dt;
    heading += Math.sin(elapsed * 0.08) * 0.25 * dt;
    camX += Math.cos(heading) * CAM_SPEED * dt;
    camY += Math.sin(heading) * CAM_SPEED * dt;
    draw(dt);
    frameAcc += dt;
    frameCount += 1;
    if (frameAcc >= SHED_WINDOW_S) {
      const avg = frameAcc / frameCount;
      frameAcc = 0;
      frameCount = 0;
      if (avg > SHED_FRAME_S && density > 0.2) {
        density *= 0.75;
        const v = view();
        traffic.shed(v, targetCars());
        clouds.density *= 0.75;
        clouds.shed(v, clouds.target(v));
      }
    }
  }

  const onResize = (): void => {
    resize();
    if (reduced) draw(0);
  };

  const observer =
    (options.pauseWhenHidden ?? true) && typeof IntersectionObserver === 'function'
      ? new IntersectionObserver((entries) => {
          const last = entries[entries.length - 1];
          if (!last) return;
          onScreen = last.isIntersecting;
          if (onScreen && running && !raf) {
            lastTs = 0;
            raf = requestAnimationFrame(frame);
          }
        })
      : null;
  observer?.observe(canvas);

  resize();
  window.addEventListener('resize', onResize);

  return {
    traffic,
    clouds,
    start(): void {
      if (running) return;
      if (reduced) {
        renderer.budgetMs = 0;
        draw(0); // a single static frame
        return;
      }
      running = true;
      lastTs = 0;
      raf = requestAnimationFrame(frame);
    },
    stop(): void {
      running = false;
      if (raf) cancelAnimationFrame(raf);
      raf = 0;
    },
    setTheme(theme): void {
      look = lookFor(theme);
      renderer.setLook(look);
      traffic.night = look.night;
      if (reduced) draw(0);
    },
    destroy(): void {
      this.stop();
      window.removeEventListener('resize', onResize);
      observer?.disconnect();
      renderer.clear();
    },
  };
}
