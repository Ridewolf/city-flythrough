/**
 * What changes every frame: the cars in volume with their lights, the traffic
 * lights, street events (fire and smoke, water from the engines, debris,
 * cones) and the clouds. Glows and clouds are sprites painted once.
 */
import { CLOUD_SHAPES, type Cloud, shadowOffset } from './clouds';
import type { Agent, StreetEvent, Traffic, Viewport } from './drive';
import { corners, LIFT, type Pt, walk } from './geom';
import { net } from './graph';
import { hash } from './land';
import { type Look, shade } from './look';
import type { Junction } from './network';
import { deckLevel, layerOf } from './paint';
import type { CanvasFactory, Ctx2D, TileCanvas } from './tiles';

// ── sprites ────────────────────────────────────────────────────────────────

/** Soft round glows and cones of light, painted once per colour. */
export class Sprites {
  private readonly glows = new Map<string, TileCanvas>();
  private beam: TileCanvas | null = null;
  private readonly clouds = new Map<string, TileCanvas>();

  constructor(private readonly create: CanvasFactory | null) {}

  /** A round glow of `rgb` ("r,g,b"), 64 px across, fading out from the centre. */
  glow(rgb: string): TileCanvas | null {
    if (!this.create) return null;
    const hit = this.glows.get(rgb);
    if (hit) return hit;
    const canvas = this.create(64, 64);
    const c = (canvas as HTMLCanvasElement).getContext('2d');
    if (!c) return null;
    const g = c.createRadialGradient(32, 32, 0, 32, 32, 32);
    g.addColorStop(0, `rgba(${rgb},1)`);
    g.addColorStop(0.25, `rgba(${rgb},0.45)`);
    g.addColorStop(1, `rgba(${rgb},0)`);
    c.fillStyle = g;
    c.fillRect(0, 0, 64, 64);
    this.glows.set(rgb, canvas);
    return canvas;
  }

  /** A headlight beam pointing +x from the left edge, 96 × 64. */
  headlights(): TileCanvas | null {
    if (!this.create) return null;
    if (this.beam) return this.beam;
    const canvas = this.create(96, 64);
    const c = (canvas as HTMLCanvasElement).getContext('2d');
    if (!c) return null;
    const g = c.createRadialGradient(0, 32, 2, 0, 32, 96);
    g.addColorStop(0, 'rgba(255,236,200,0.34)');
    g.addColorStop(0.4, 'rgba(255,226,180,0.09)');
    g.addColorStop(1, 'rgba(255,220,170,0)');
    c.fillStyle = g;
    c.beginPath();
    c.moveTo(0, 26);
    c.lineTo(96, 0);
    c.lineTo(96, 64);
    c.lineTo(0, 38);
    c.closePath();
    c.fill();
    this.beam = canvas;
    return canvas;
  }

  /** A cloud (or its shadow, in `rgb`), at a quarter of its size; drawn ×4. */
  cloud(shape: number, rgb: string, soft: number): TileCanvas | null {
    if (!this.create) return null;
    const key = `${shape}|${rgb}|${soft}`;
    const hit = this.clouds.get(key);
    if (hit) return hit;
    // Unit radius 32 px in the sprite; the silhouette spans about ±2.2 radii.
    const size = 160;
    const canvas = this.create(size, size);
    const c = (canvas as HTMLCanvasElement).getContext('2d');
    if (!c) return null;
    const blobs = CLOUD_SHAPES[shape % CLOUD_SHAPES.length] ?? [];
    for (const [dx, dy, k] of blobs) {
      const x = size / 2 + dx * 32;
      const y = size / 2 + dy * 32;
      const r = k * 32 * 1.25;
      const g = c.createRadialGradient(x, y, 0, x, y, r);
      g.addColorStop(0, `rgba(${rgb},${soft})`);
      g.addColorStop(0.55, `rgba(${rgb},${soft * 0.7})`);
      g.addColorStop(1, `rgba(${rgb},0)`);
      c.fillStyle = g;
      c.fillRect(x - r, y - r, r * 2, r * 2);
    }
    this.clouds.set(key, canvas);
    return canvas;
  }
}

/** Draw a sprite centred at (x, y), `size` px across. Falls back to a plain dot. */
function glowAt(
  c: Ctx2D,
  s: Sprites,
  rgb: string,
  x: number,
  y: number,
  size: number,
  a: number,
): void {
  const img = s.glow(rgb);
  c.globalAlpha = a;
  if (img) c.drawImage(img, x - size / 2, y - size / 2, size, size);
  else {
    c.fillStyle = `rgb(${rgb})`;
    c.beginPath();
    c.arc(x, y, size / 8, 0, Math.PI * 2);
    c.fill();
  }
  c.globalAlpha = 1;
}

// ── vehicles ───────────────────────────────────────────────────────────────

/** Which layer a car is drawn in (see `layerOf`). */
export function carLayer(a: Agent): 0 | 1 | 2 {
  // On a ramp, the layer its own stretch of ramp is drawn in (see `deckPieces`).
  if (a.mode === 'road') return a.road.kind === 'ramp' ? deckLevel(a.z) : layerOf(a.road);
  return a.z < 1 ? 0 : a.z < 24 ? 1 : 2;
}

const GLASS_DAY = '#2c3a4c';
const GLASS_NIGHT = '#0b0e14';

/**
 * A car body in local coordinates (front = +x): a box from `z0` to `z1` over
 * the rectangle x0..x1 × -hw..hw, lifted by the world lift turned into local
 * axes (lx, ly per unit of height).
 */
function box(
  c: Ctx2D,
  lx: number,
  ly: number,
  x0: number,
  x1: number,
  hw: number,
  z0: number,
  z1: number,
  wall: string,
  top: string,
): void {
  c.fillStyle = wall;
  // The walls: the footprint swept up to the top, in two steps (enough at this size).
  for (const z of [z0, (z0 + z1) / 2]) c.fillRect(x0 + lx * z, -hw + ly * z, x1 - x0, hw * 2);
  c.fillStyle = top;
  c.fillRect(x0 + lx * z1, -hw + ly * z1, x1 - x0, hw * 2);
}

function vehicle(c: Ctx2D, look: Look, a: Agent, lx: number, ly: number): void {
  const L = a.len;
  const hl = L / 2;
  const hw = a.wid / 2;
  const H = a.ht;
  const paint = look.night ? shade(a.color, 0.62) : a.color;
  const wall = shade(paint, look.wall[0]);
  const glass = look.night ? GLASS_NIGHT : GLASS_DAY;
  const light = shade(paint, look.night ? 1.08 : 1.06);
  switch (a.kind) {
    case 'bus': {
      box(c, lx, ly, -hl, hl, hw, 0, H * 0.45, wall, wall);
      box(c, lx, ly, -hl, hl, hw, H * 0.45, H * 0.85, glass, glass);
      c.fillStyle = paint;
      c.fillRect(-hl + lx * H, -hw + ly * H, L, hw * 2);
      c.fillStyle = light;
      c.fillRect(-hl * 0.5 + lx * H, -hw * 0.6 + ly * H, hl * 0.6, hw * 1.2);
      return;
    }
    case 'truck': {
      const cab = hl - 5.5;
      box(
        c,
        lx,
        ly,
        -hl,
        cab - 0.8,
        hw,
        0,
        H,
        shade('#d8dbe0', look.night ? 0.42 : 0.86),
        look.night ? '#3a3d44' : '#eef0f3',
      );
      box(c, lx, ly, cab, hl, hw - 0.3, 0, H * 0.7, wall, paint);
      c.fillStyle = glass;
      c.fillRect(hl - 1.6 + lx * H * 0.7, -hw + 0.8 + ly * H * 0.7, 1.3, hw * 2 - 1.6);
      return;
    }
    case 'fire': {
      box(c, lx, ly, -hl, hl, hw, 0, H, wall, paint);
      // Ladder.
      c.strokeStyle = look.night ? '#8b9099' : '#d9dce1';
      c.lineWidth = 0.8;
      c.beginPath();
      for (const s of [-1.6, 1.6]) {
        c.moveTo(-hl + 2 + lx * H, s + ly * H);
        c.lineTo(hl - 5 + lx * H, s + ly * H);
      }
      for (let x = -hl + 3; x < hl - 5; x += 2.2) {
        c.moveTo(x + lx * H, -1.6 + ly * H);
        c.lineTo(x + lx * H, 1.6 + ly * H);
      }
      c.stroke();
      c.fillStyle = glass;
      c.fillRect(hl - 2.4 + lx * H, -hw + 0.8 + ly * H, 1.6, hw * 2 - 1.6);
      return;
    }
    case 'ambulance': {
      box(c, lx, ly, -hl, hl - 4, hw, 0, H, shade(paint, look.wall[0]), paint);
      box(c, lx, ly, hl - 4, hl, hw - 0.3, 0, H * 0.62, wall, paint);
      c.fillStyle = '#d4232b';
      c.fillRect(-hl + 2 + lx * H, -0.8 + ly * H, hl * 1.2, 1.6);
      return;
    }
    case 'tow': {
      box(c, lx, ly, hl - 6, hl, hw, 0, H, wall, paint);
      box(
        c,
        lx,
        ly,
        -hl,
        hl - 6,
        hw,
        0,
        2.2,
        shade('#555a62', look.night ? 0.6 : 1),
        look.night ? '#2c2f35' : '#6c727b',
      );
      c.fillStyle = glass;
      c.fillRect(hl - 2.4 + lx * H, -hw + 0.8 + ly * H, 1.6, hw * 2 - 1.6);
      if (a.carrying) {
        const g = look.night ? '#3a3d44' : '#9aa1ab';
        box(c, lx, ly, -hl + 0.5, hl - 7, hw - 0.6, 2.2, 5.6, shade(g, look.wall[0]), g);
      }
      return;
    }
    case 'works': {
      // Dug-up asphalt behind a striped barrier.
      c.fillStyle = look.night ? '#121418' : '#9a958c';
      c.fillRect(-hl, -hw, L, hw * 2);
      c.lineWidth = 1.1;
      for (let x = -hl; x < hl; x += 3) {
        const on = Math.floor((x + hl) / 3) % 2 === 0;
        c.strokeStyle = on
          ? look.night
            ? '#c45b17'
            : '#f97316'
          : look.night
            ? '#8d8f94'
            : '#ffffff';
        c.beginPath();
        for (const s of [-hw, hw]) {
          c.moveTo(x + lx * H, s + ly * H);
          c.lineTo(x + 3 + lx * H, s + ly * H);
        }
        c.stroke();
      }
      return;
    }
    case 'van': {
      box(c, lx, ly, -hl, hl - 2.4, hw, 0, H, wall, paint);
      box(c, lx, ly, hl - 2.4, hl, hw - 0.2, 0, H * 0.6, wall, paint);
      c.fillStyle = glass;
      c.fillRect(hl - 3.4 + lx * H * 0.9, -hw + 0.7 + ly * H * 0.9, 1.4, hw * 2 - 1.4);
      return;
    }
    default: {
      // Cars, taxis, police and racers: a body, a glass cabin and a roof.
      const body = H * 0.5;
      box(c, lx, ly, -hl, hl, hw, 0, body, wall, paint);
      const cab0 = a.kind === 'racer' ? -hl * 0.2 : -hl * 0.45;
      const cab1 = a.kind === 'racer' ? hl * 0.3 : hl * 0.32;
      box(c, lx, ly, cab0, cab1, hw - 0.5, body, H * 0.92, glass, glass);
      c.fillStyle = light;
      c.fillRect(cab0 + 1 + lx * H, -hw + 0.9 + ly * H, cab1 - cab0 - 2, hw * 2 - 1.8);
      if (a.kind === 'taxi') {
        c.fillStyle = look.night ? '#ffe6a0' : '#ffffff';
        c.fillRect(-0.6 + lx * (H + 0.8), -1.4 + ly * (H + 0.8), 1.4, 2.8);
      } else if (a.kind === 'police') {
        c.fillStyle = look.night ? '#14161b' : '#1e2633';
        c.fillRect(-hl + lx * body, -hw + ly * body, 2.4, hw * 2);
        c.fillRect(hl - 2.4 + lx * body, -hw + ly * body, 2.4, hw * 2);
      } else if (a.kind === 'racer') {
        c.fillStyle = look.night ? '#d8d8d8' : '#ffffff';
        c.fillRect(-hl + lx * body, -0.6 + ly * body, L, 1.2);
        c.fillStyle = wall;
        c.fillRect(-hl + lx * (body + 1.2), -hw + ly * (body + 1.2), 1.2, hw * 2);
      }
    }
  }
}

/** Roof height and the x of a light bar, for vehicles with sirens. */
function barOf(a: Agent): { x: number; z: number } {
  switch (a.kind) {
    case 'fire':
      return { x: a.len / 2 - 3.2, z: a.ht };
    case 'ambulance':
      return { x: a.len / 2 - 4.8, z: a.ht };
    default:
      return { x: -0.4, z: a.ht };
  }
}

/** Local lift vector (per unit of height) for a heading. */
function localLift(h: number): [number, number] {
  const cos = Math.cos(h);
  const sin = Math.sin(h);
  return [LIFT.x * cos + LIFT.y * sin, -LIFT.x * sin + LIFT.y * cos];
}

export function drawCarShadows(c: Ctx2D, look: Look, cars: readonly Agent[]): void {
  if (!look.shadow) return;
  const { x: sx, y: sy, color } = look.shadow;
  c.fillStyle = color;
  for (const a of cars) {
    if (a.kind === 'works') continue;
    const k = a.ht * 0.55;
    const x = a.x + LIFT.x * a.z + sx * k;
    const y = a.y + LIFT.y * a.z + sy * k;
    c.save();
    c.translate(x, y);
    c.rotate(a.heading);
    c.fillRect(-a.len / 2 + 0.4, -a.wid / 2 + 0.2, a.len, a.wid);
    c.restore();
  }
}

export function drawCars(c: Ctx2D, look: Look, cars: readonly Agent[], t: number): void {
  // Further up the screen first, so a car's roof covers the one behind it.
  const order = [...cars].sort((p, q) => p.y + LIFT.y * p.z - (q.y + LIFT.y * q.z));
  for (const a of order) {
    const [lx, ly] = localLift(a.heading);
    c.save();
    c.translate(a.x + LIFT.x * a.z, a.y + LIFT.y * a.z);
    c.rotate(a.heading);
    vehicle(c, look, a, lx, ly);
    if (a.siren || a.kind === 'police' || a.kind === 'ambulance' || a.kind === 'fire') {
      const { x, z } = barOf(a);
      const on = a.siren ? Math.floor(t * 6 + a.id) % 2 : -1;
      const hw = a.wid / 2 - 0.6;
      c.fillStyle = on === 0 ? '#ff4040' : look.night ? '#5a1d22' : '#c43a3a';
      c.fillRect(x - 0.8 + lx * (z + 0.6), -hw + ly * (z + 0.6), 1.6, hw);
      c.fillStyle = on === 1 ? '#4aa3ff' : look.night ? '#1b2d55' : '#3260c4';
      c.fillRect(x - 0.8 + lx * (z + 0.6), ly * (z + 0.6), 1.6, hw);
    }
    // Brake and tail lights.
    if (a.kind !== 'works') {
      const rear = -a.len / 2;
      const hw = a.wid / 2 - 0.9;
      const z = Math.min(a.ht * 0.4, 2);
      const lit = a.braking || look.night;
      if (lit || a.hazard) {
        c.fillStyle = a.braking ? '#ff2a2a' : '#c0262a';
        for (const s of [-hw, hw - 1]) c.fillRect(rear + lx * z, s + ly * z, 0.9, 1);
      }
    }
    c.restore();
  }
}

/** Night lights and every blinking light: beams, tail glow, sirens, hazards. */
export function drawCarLights(
  c: Ctx2D,
  look: Look,
  sprites: Sprites,
  cars: readonly Agent[],
  t: number,
): void {
  c.globalCompositeOperation = 'lighter';
  const beam = look.headlights ? sprites.headlights() : null;
  for (const a of cars) {
    const cos = Math.cos(a.heading);
    const sin = Math.sin(a.heading);
    const px = a.x + LIFT.x * a.z;
    const py = a.y + LIFT.y * a.z;
    const front = a.len / 2;
    const rear = -a.len / 2;
    const dead = a.role === 'wreck' || a.kind === 'works' || a.stalled;
    if (beam && !dead) {
      c.save();
      c.translate(px + cos * (front - 0.5), py + sin * (front - 0.5));
      c.rotate(a.heading);
      c.globalAlpha = 0.9;
      const len = a.kind === 'racer' ? 34 : 26;
      c.drawImage(beam, 0, -len * 0.33, len, len * 0.66);
      c.globalAlpha = 1;
      c.restore();
    }
    if (look.night && !dead && a.kind !== 'works') {
      const rx = px + cos * rear;
      const ry = py + sin * rear;
      glowAt(c, sprites, '255,40,40', rx, ry, a.braking ? 18 : 10, a.braking ? 0.75 : 0.4);
    } else if (a.braking && a.kind !== 'works') {
      glowAt(c, sprites, '255,40,40', px + cos * rear, py + sin * rear, 9, 0.35);
    }
    if (a.siren) {
      const { x, z } = barOf(a);
      const bx = px + cos * x + LIFT.x * z;
      const by = py + sin * x + LIFT.y * z;
      const on = Math.floor(t * 6 + a.id) % 2;
      const size = look.night ? 46 : 22;
      glowAt(c, sprites, on ? '70,150,255' : '255,50,50', bx, by, size, look.night ? 0.8 : 0.55);
    }
    if (a.hazard && Math.floor(t * 1.6 + a.id * 0.37) % 2 === 0) {
      for (const [fx, fy] of [
        [front, -1],
        [front, 1],
        [rear, -1],
        [rear, 1],
      ] as const) {
        const ox = cos * fx - sin * fy * (a.wid / 2 - 0.6);
        const oy = sin * fx + cos * fy * (a.wid / 2 - 0.6);
        glowAt(
          c,
          sprites,
          '255,170,30',
          px + ox,
          py + oy,
          look.night ? 12 : 8,
          look.night ? 0.8 : 0.6,
        );
      }
    }
  }
  c.globalCompositeOperation = 'source-over';
}

// ── traffic lights ─────────────────────────────────────────────────────────

export interface SignalHead {
  j: Junction;
  road: string;
  x: number;
  y: number;
}

/** Signal heads around the view, recomputed only once the view has moved on. */
export class SignalHeads {
  private heads: SignalHead[] = [];
  private at: Viewport | null = null;

  get(view: Viewport): SignalHead[] {
    const a = this.at;
    if (
      a &&
      Math.abs(a.left - view.left) < 120 &&
      Math.abs(a.top - view.top) < 120 &&
      a.width === view.width &&
      a.height === view.height
    ) {
      return this.heads;
    }
    this.at = { ...view };
    const m = 200;
    const { junctions } = net.near(
      view.left - m,
      view.top - m,
      view.left + view.width + m,
      view.top + view.height + m,
    );
    const out: SignalHead[] = [];
    for (const j of junctions) {
      if (j.control !== 'signal') continue;
      let widest = 0;
      for (const id of j.roads) {
        const o = net.road(id);
        if (o && !o.ped) widest = Math.max(widest, o.width);
      }
      for (const id of j.roads) {
        const r = net.road(id);
        if (!r || r.ped || layerOf(r) !== 0) continue;
        const atA = r.a === j.id;
        // Traffic arrives on this road heading into j unless it is one-way away from it.
        if (r.oneway && atA) continue;
        const d = widest / 2 + 2 + 3 + 9;
        if (d * 2 > r.line.len) continue;
        const p = walk(r.line, atA ? d : r.line.len - d);
        const tx = atA ? p.tx : -p.tx;
        const ty = atA ? p.ty : -p.ty;
        const half = r.width / 2 + 2.5;
        out.push({ j, road: r.id, x: p.x + ty * half, y: p.y - tx * half });
      }
    }
    this.heads = out;
    return out;
  }
}

export function drawSignals(
  c: Ctx2D,
  look: Look,
  sprites: Sprites,
  heads: readonly SignalHead[],
  traffic: Traffic,
  view: Viewport,
): void {
  const H = 9;
  for (const h of heads) {
    if (
      h.x < view.left - 20 ||
      h.x > view.left + view.width + 20 ||
      h.y < view.top - 20 ||
      h.y > view.top + view.height + 30
    )
      continue;
    const state = traffic.signal(h.j, h.road);
    const col =
      state === 'green' ? look.signal.go : state === 'amber' ? look.signal.wait : look.signal.stop;
    const tx = h.x + LIFT.x * H;
    const ty = h.y + LIFT.y * H;
    c.strokeStyle = look.night ? '#2a2e35' : '#5d636c';
    c.lineWidth = 1;
    c.beginPath();
    c.moveTo(h.x, h.y);
    c.lineTo(tx, ty);
    c.stroke();
    c.fillStyle = look.night ? '#111317' : '#2b2f36';
    c.fillRect(tx - 1.8, ty - 1.8, 3.6, 3.6);
    c.fillStyle = col;
    c.fillRect(tx - 1.1, ty - 1.1, 2.2, 2.2);
    if (look.night) {
      c.globalCompositeOperation = 'lighter';
      const rgb = state === 'green' ? '60,255,140' : state === 'amber' ? '255,190,60' : '255,70,60';
      glowAt(c, sprites, rgb, tx, ty, 16, 0.55);
      glowAt(c, sprites, rgb, h.x, h.y, 22, 0.16);
      c.globalCompositeOperation = 'source-over';
    }
  }
}

// ── street events ──────────────────────────────────────────────────────────

/** Debris and cones: on the road, under the cars. */
export function drawEventGround(c: Ctx2D, look: Look, events: readonly StreetEvent[]): void {
  for (const e of events) {
    for (const [n, p] of e.debris.entries()) {
      c.fillStyle =
        n % 3 === 0 ? (look.night ? '#8fa3b8' : '#ffffff') : look.night ? '#3b3f47' : '#6b717a';
      c.fillRect(p.x - 0.6, p.y - 0.6, 1.3, 1.2);
    }
    for (const p of e.cones) {
      c.fillStyle = look.night ? '#c4570f' : '#f97316';
      c.beginPath();
      c.moveTo(p.x - 1.6, p.y + 0.6);
      c.lineTo(p.x + 1.6, p.y + 0.6);
      c.lineTo(p.x + LIFT.x * 4.5, p.y + LIFT.y * 4.5);
      c.closePath();
      c.fill();
      c.fillStyle = look.night ? '#9a9da3' : '#ffffff';
      c.fillRect(p.x - 0.9 + LIFT.x * 2, p.y - 0.4 + LIFT.y * 2, 1.8, 0.8);
    }
  }
}

/** Fire, smoke and water: above the buildings. */
export function drawEventAir(
  c: Ctx2D,
  look: Look,
  sprites: Sprites,
  events: readonly StreetEvent[],
  t: number,
): void {
  for (const e of events) {
    const f = e.fire;
    if (f && f.level > 0.02) {
      const k = corners(f.rect);
      const lv = Math.min(1, f.level);
      const roofPts = k.map((p) => ({ x: p.x + LIFT.x * f.height, y: p.y + LIFT.y * f.height }));
      const roof = { x: f.rect.cx + LIFT.x * f.height, y: f.rect.cy + LIFT.y * f.height };
      // The roof scorched.
      c.fillStyle = `rgba(28,14,8,${0.2 + 0.35 * lv})`;
      c.beginPath();
      for (const [n, p] of roofPts.entries()) {
        if (n) c.lineTo(p.x, p.y);
        else c.moveTo(p.x, p.y);
      }
      c.closePath();
      c.fill();
      // The glow round it.
      c.globalCompositeOperation = look.night ? 'lighter' : 'source-over';
      const span = Math.max(f.rect.hw, f.rect.hh);
      glowAt(
        c,
        sprites,
        '255,110,30',
        roof.x,
        roof.y,
        (look.night ? 150 : 70) + span * 3 + lv * 70,
        (look.night ? 0.7 : 0.22) * lv,
      );
      if (look.night) glowAt(c, sprites, '255,150,60', roof.x, roof.y - 6, 60 + span * 2, 0.8 * lv);
      c.globalCompositeOperation = 'source-over';
      // Smoke: puffs rising up the screen and drifting with the wind, older ones bigger and fainter.
      for (let n = 0; n < 12; n += 1) {
        const age = (t * 0.3 + n / 12) % 1;
        const seed = hash(e.id, n, 31);
        const x = roof.x + (seed - 0.5) * span * 1.4 + age * 34 + Math.sin(t * 0.7 + n) * 3;
        const y = roof.y - 6 - age * 90 * (0.5 + lv * 0.5);
        const r = 5 + age * 20 * (0.6 + lv * 0.4);
        c.globalAlpha = (1 - age) * (look.night ? 0.4 : 0.55) * lv;
        c.fillStyle = look.night
          ? age < 0.25
            ? '#8a5a3c'
            : '#4a4442'
          : age < 0.15
            ? '#4a4a4e'
            : '#6e6f74';
        c.beginPath();
        c.arc(x, y, r, 0, Math.PI * 2);
        c.fill();
      }
      c.globalAlpha = 1;
      // Flames: along the roof edges and in the middle.
      const tongues: Pt[] = [];
      for (let n = 0; n < 4; n += 1) {
        const p = roofPts[n] as Pt;
        const q = roofPts[(n + 1) % 4] as Pt;
        const len = Math.hypot(q.x - p.x, q.y - p.y);
        const step = Math.max(0.12, 7 / (len || 1));
        for (let s = step / 2; s < 1; s += step)
          tongues.push({ x: p.x + (q.x - p.x) * s, y: p.y + (q.y - p.y) * s });
      }
      for (let n = 0; n < 5; n += 1) {
        tongues.push({
          x: roof.x + (hash(e.id, n, 41) - 0.5) * f.rect.hw,
          y: roof.y + (hash(e.id, n, 42) - 0.5) * f.rect.hh,
        });
      }
      tongues.sort((p, q) => p.y - q.y);
      for (const [n, p] of tongues.entries()) {
        const flick = 0.55 + 0.45 * Math.sin(t * 11 + n * 2.3);
        const h = (7 + lv * 15) * flick * (0.7 + hash(e.id, n, 43) * 0.6);
        const w = 2.6 + lv * 1.4;
        const sway = Math.sin(t * 7 + n) * 1.8;
        c.fillStyle = '#e8461a';
        c.beginPath();
        c.moveTo(p.x - w, p.y);
        c.quadraticCurveTo(p.x - w * 0.6, p.y - h * 0.6, p.x + sway, p.y - h);
        c.quadraticCurveTo(p.x + w * 0.6, p.y - h * 0.6, p.x + w, p.y);
        c.closePath();
        c.fill();
        c.fillStyle = '#ff9a2e';
        c.beginPath();
        c.moveTo(p.x - w * 0.65, p.y);
        c.quadraticCurveTo(p.x, p.y - h * 0.75, p.x + w * 0.65, p.y);
        c.closePath();
        c.fill();
        c.fillStyle = '#ffe27a';
        c.beginPath();
        c.moveTo(p.x - w * 0.3, p.y);
        c.quadraticCurveTo(p.x, p.y - h * 0.4, p.x + w * 0.3, p.y);
        c.closePath();
        c.fill();
      }
    }
    if (e.spray) {
      const from = e.spray.from;
      const to = f
        ? { x: f.rect.cx + LIFT.x * f.height, y: f.rect.cy + LIFT.y * f.height }
        : e.spray.to;
      const sx = from.x + LIFT.x * 9;
      const sy = from.y + LIFT.y * 9;
      const mx = (sx + to.x) / 2;
      const my = Math.min(sy, to.y) - 24;
      c.strokeStyle = look.night ? 'rgba(150,200,255,0.55)' : 'rgba(120,190,255,0.85)';
      c.lineWidth = 1.4;
      c.setLineDash([3, 2]);
      c.lineDashOffset = -t * 30;
      c.beginPath();
      c.moveTo(sx, sy);
      c.quadraticCurveTo(mx, my, to.x, to.y);
      c.stroke();
      c.setLineDash([]);
      c.lineDashOffset = 0;
      c.fillStyle = look.night ? 'rgba(170,210,255,0.5)' : 'rgba(255,255,255,0.85)';
      for (let n = 0; n < 6; n += 1) {
        const a = t * 5 + n;
        c.fillRect(
          to.x + Math.cos(a) * 4 * ((n % 3) + 1) * 0.5,
          to.y + Math.sin(a * 1.3) * 3,
          1.1,
          1.1,
        );
      }
    }
  }
}

// ── clouds ─────────────────────────────────────────────────────────────────

export function drawClouds(
  c: Ctx2D,
  look: Look,
  sprites: Sprites,
  clouds: readonly Cloud[],
  sun: { x: number; y: number },
  view: Viewport,
): void {
  const cl = look.cloud;
  if (!cl) return;
  const inView = (x: number, y: number, r: number): boolean =>
    x + r * 2.4 > view.left &&
    x - r * 2.4 < view.left + view.width &&
    y + r * 2.4 > view.top &&
    y - r * 2.4 < view.top + view.height;
  // Shadows first (they fall on everything), then the clouds.
  for (const cloud of cl.shadow > 0 ? clouds : []) {
    const o = shadowOffset(cloud, sun);
    const x = cloud.x + o.x;
    const y = cloud.y + o.y;
    if (!inView(x, y, cloud.r)) continue;
    const img = sprites.cloud(cloud.shape, '40,48,70', 1);
    if (!img) continue;
    const size = cloud.r * 5;
    c.globalAlpha = cl.shadow * cloud.alpha;
    c.drawImage(img, x - size / 2, y - size / 2, size, size);
  }
  for (const cloud of clouds) {
    if (!inView(cloud.x, cloud.y, cloud.r)) continue;
    const img = sprites.cloud(cloud.shape, cl.color, 1);
    if (!img) continue;
    const size = cloud.r * 5;
    c.globalAlpha = cl.alpha * cloud.alpha;
    c.drawImage(img, cloud.x - size / 2, cloud.y - size / 2, size, size);
  }
  c.globalAlpha = 1;
}
