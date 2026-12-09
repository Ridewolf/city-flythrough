/**
 * The two looks of the city, both in volume: day (the light theme) and night
 * (the dark theme). A look is plain data — colours, how strong the shadows are,
 * which lights are on — so a caller may pass its own.
 */
import type { District } from './land';
import type { BuildingKind } from './lots';

export interface Look {
  night: boolean;
  /** Bare ground between lots. */
  ground: string;
  /** Lot ground by district. */
  district: Record<District, string>;
  park: string;
  water: string;
  waterEdge: string;
  /** Paved squares, plazas and pedestrian streets. */
  paving: string;
  path: string;
  pitch: string;
  pitchLine: string;
  road: string;
  kerb: string;
  /** Lane dashes and edge lines. */
  mark: string;
  /** Centre lines of two-way roads. */
  centre: string;
  crossing: string;
  island: string;
  /** Viaducts. */
  deck: string;
  deckSide: string;
  pillar: string;
  barrier: string;
  /** Pavements along the roads. */
  sidewalk: string;
  /** Grass in yards and verges, under the trees. */
  lawn: string;
  /** Street lamp posts. */
  post: string;
  /** Roof colours by kind of building; each building picks one by its tone. */
  roof: Record<BuildingKind, string[]>;
  /** How much darker the walls are than the roof, facing away from the light / towards it. */
  wall: [number, number];
  roofEdge: string;
  /** Windows: by day a faint band per floor, by night lit ones. */
  window: string;
  windowLit: string | null;
  trees: string[];
  treeLight: string;
  /** Cast shadows: direction per unit of height, and colour; null for none. */
  shadow: { x: number; y: number; color: string } | null;
  /** Street lamps: the warm pool on the road (rgb), or null by day. */
  lamp: string | null;
  headlights: boolean;
  signal: { go: string; wait: string; stop: string };
  /** Clouds: colour and opacity, or null. */
  cloud: { color: string; alpha: number; shadow: number } | null;
  /** Under everything, while tiles are still being painted. */
  backdrop: string;
}

export const DAY: Look = {
  night: false,
  ground: '#e7e3da',
  district: {
    core: '#e4dfd6',
    mid: '#e6e1d8',
    homes: '#e3e6d6',
    works: '#dddbd5',
    green: '#d3e6c4',
  },
  park: '#c9e2b5',
  water: '#9ccbe8',
  waterEdge: '#84b9db',
  paving: '#eee8dc',
  path: '#f3eee2',
  pitch: '#9fd08a',
  pitchLine: 'rgba(255,255,255,0.85)',
  road: '#cfd2d6',
  kerb: '#bcc0c6',
  mark: 'rgba(255,255,255,0.95)',
  centre: '#f0c75a',
  crossing: 'rgba(255,255,255,0.95)',
  island: '#b9d9a6',
  deck: '#c4c8ce',
  deckSide: '#9da3ab',
  pillar: '#a9aeb5',
  barrier: '#e9ebee',
  sidewalk: '#f1eee8',
  lawn: '#d4e6c1',
  post: '#5f646d',
  roof: {
    tower: ['#a9c3da', '#8fb0cc', '#d9c3a3', '#c79a7a', '#e9edf2', '#7f9cb8', '#e3d6bf', '#b5c9b9'],
    block: ['#f1e6d6', '#e4cdb0', '#d9b394', '#e8ddd0', '#ccd4db', '#e3c7a1', '#d7a98a'],
    terrace: ['#e3b69a', '#d39a7c', '#c98b6e', '#e6c4a8', '#cfa58c'],
    house: ['#d9825f', '#c96f4d', '#b85f44', '#8e9aa5', '#a36a4f', '#e09a6f', '#7f8b96'],
    shed: ['#e7e9ec', '#b7cad8', '#a9bfa6', '#d5b49b', '#dad2c4', '#c9d3dc'],
    tank: ['#e9ebee', '#d9dde2'],
    kiosk: ['#f4e6c8', '#c8664c', '#4f7fa8', '#e2a04a', '#6f9a6a', '#e9d3a6'],
  },
  wall: [0.8, 0.9],
  roofEdge: 'rgba(60,64,72,0.22)',
  window: 'rgba(120,150,180,0.28)',
  windowLit: null,
  trees: ['#86b96f', '#78ad63', '#6aa25b', '#92c27c'],
  treeLight: 'rgba(255,255,255,0.18)',
  shadow: { x: 0.55, y: 0.32, color: 'rgba(58,62,84,0.2)' },
  lamp: null,
  headlights: false,
  signal: { go: '#1fb45a', wait: '#f2a31b', stop: '#e5483b' },
  cloud: { color: '255,255,255', alpha: 0.62, shadow: 0.09 },
  backdrop: '#e7e3da',
};

export const NIGHT: Look = {
  night: true,
  ground: '#0c0e12',
  district: {
    core: '#101217',
    mid: '#0f1116',
    homes: '#0e1310',
    works: '#101114',
    green: '#0b150e',
  },
  park: '#0b170e',
  water: '#06111e',
  waterEdge: '#123250',
  paving: '#16171c',
  path: '#14161a',
  pitch: '#0f2214',
  pitchLine: 'rgba(200,220,200,0.18)',
  road: '#1b1e24',
  kerb: '#23272e',
  mark: 'rgba(235,225,205,0.28)',
  centre: 'rgba(240,190,90,0.42)',
  crossing: 'rgba(235,225,205,0.3)',
  island: '#0f1d12',
  deck: '#22262d',
  deckSide: '#14171c',
  pillar: '#1a1d22',
  barrier: '#33373f',
  sidewalk: '#16181d',
  lawn: '#0d1a10',
  post: '#3a3d44',
  roof: {
    tower: ['#1d2129', '#202733', '#252b36', '#1b2230'],
    block: ['#221f24', '#2a2629', '#2b2420', '#20232a'],
    terrace: ['#2a1f1b', '#30231e', '#2b2120'],
    house: ['#33211a', '#2d1d17', '#262a30', '#3a261c'],
    shed: ['#1c1f24', '#22262c'],
    tank: ['#22262c', '#2c3038'],
    kiosk: ['#2a2419', '#352d1f'],
  },
  wall: [0.62, 0.78],
  roofEdge: 'rgba(150,170,210,0.14)',
  window: 'rgba(255,255,255,0.03)',
  windowLit: '#ffcf8a',
  trees: ['#10241a', '#132a1d', '#0e2016', '#163020'],
  treeLight: 'rgba(160,190,255,0.05)',
  shadow: null,
  lamp: '255,176,92',
  headlights: true,
  signal: { go: '#3dff8f', wait: '#ffc23d', stop: '#ff4d3d' },
  // Thin moonlit cloud: it drifts over the lights without hiding them, and casts no shadow.
  cloud: { color: '205,215,240', alpha: 0.2, shadow: 0 },
  backdrop: '#0c0e12',
};

// ── colour helpers ─────────────────────────────────────────────────────────

function channels(color: string): [number, number, number] {
  if (color.startsWith('#')) {
    const n = Number.parseInt(color.slice(1), 16);
    return [(n >> 16) & 255, (n >> 8) & 255, n & 255];
  }
  const m = color.match(/\d+(\.\d+)?/g) ?? [];
  return [Number(m[0] ?? 0), Number(m[1] ?? 0), Number(m[2] ?? 0)];
}

/** Between two colours, `t` of the way from `a` to `b`. */
export function mix(a: string, b: string, t: number): string {
  const x = channels(a);
  const y = channels(b);
  const f = (k: 0 | 1 | 2): number => Math.round(x[k] + (y[k] - x[k]) * t);
  return `rgb(${f(0)},${f(1)},${f(2)})`;
}

/** A colour scaled towards black (k < 1) or white (k > 1). */
export function shade(color: string, k: number): string {
  const c = channels(color);
  const f = (v: number): number => Math.round(k <= 1 ? v * k : v + (255 - v) * (k - 1));
  return `rgb(${f(c[0])},${f(c[1])},${f(c[2])})`;
}

/** The same colour with an alpha. */
export function alpha(color: string, a: number): string {
  const c = channels(color);
  return `rgba(${c[0]},${c[1]},${c[2]},${a})`;
}
