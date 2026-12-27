import { BiomeType } from './types';

export const WORLD_HALF = 1750; // 3500m x 3500m playable continent
export const WORLD_SIZE = WORLD_HALF * 2;
export const WATER_LEVEL = 0;

export type RoadKind = 'highway' | 'coast' | 'mountain' | 'city' | 'drag' | 'dirt';

export interface RoadNode {
  x: number;
  z: number;
  y?: number;
}

export interface RoadSegment {
  ax: number;
  az: number;
  ay: number;
  bx: number;
  bz: number;
  by: number;
  lenSq: number;
  len: number;
  width: number;
  kind: RoadKind;
  roadId: string;
}

export interface RoadPath {
  id: string;
  kind: RoadKind;
  width: number;
  closed: boolean;
  points: { x: number; y: number; z: number }[];
}

export interface RoadInfo {
  distance: number;
  width: number;
  height: number;
  kind: RoadKind;
  roadId: string;
  onRoad: boolean;
  shoulderFactor: number; // 1 = road center, 0 = outside blend zone
  tangentX: number;
  tangentZ: number;
}

// Fast deterministic hash noise
function hash2(x: number, z: number): number {
  const s = Math.sin(x * 127.1 + z * 311.7) * 43758.5453123;
  return s - Math.floor(s);
}

function valueNoise(x: number, z: number): number {
  const xi = Math.floor(x);
  const zi = Math.floor(z);
  const xf = x - xi;
  const zf = z - zi;
  const u = xf * xf * (3 - 2 * xf);
  const v = zf * zf * (3 - 2 * zf);

  const a = hash2(xi, zi);
  const b = hash2(xi + 1, zi);
  const c = hash2(xi, zi + 1);
  const d = hash2(xi + 1, zi + 1);

  return a + (b - a) * u + (c - a) * v + (a - b - c + d) * u * v;
}

export function fbm(x: number, z: number, octaves = 4): number {
  let value = 0;
  let amp = 0.5;
  let freq = 1;
  for (let i = 0; i < octaves; i++) {
    value += amp * (valueNoise(x * freq, z * freq) * 2 - 1);
    freq *= 2.02;
    amp *= 0.5;
  }
  return value;
}

function smoothstep(edge0: number, edge1: number, x: number): number {
  const t = Math.max(0, Math.min(1, (x - edge0) / (edge1 - edge0)));
  return t * t * (3 - 2 * t);
}

// Pure natural terrain height (before road leveling)
export function getNaturalHeight(x: number, z: number): number {
  const distFromCenter = Math.hypot(x, z);

  // Island mask drops cleanly below sea level near WORLD_HALF
  const islandFalloff = smoothstep(1180, 1620, distFromCenter);

  // Southern bay cutout under the coastal bridge
  const bayDist = Math.hypot((x - 940) * 0.9, (z + 320) * 1.15);
  const bayCarve = 1 - smoothstep(140, 290, bayDist);

  // Rolling countryside base
  let h = 11 + fbm(x * 0.0014 + 3.1, z * 0.0014 + 1.7, 4) * 16;

  // Northern Pine Forest hills
  const forestMask = smoothstep(180, 720, z) * (1 - smoothstep(680, 1180, Math.abs(x + 60)));
  h += forestMask * (18 + fbm(x * 0.0022, z * 0.0022, 3) * 24);

  // Northeast Mountain Peak Range (dramatic alpine silhouette)
  const mountainDist = Math.hypot((x - 920) * 0.85, (z - 640) * 0.92);
  const mMask = 1 - smoothstep(120, 780, mountainDist);
  const ridge = Math.abs(fbm(x * 0.0025 + 7.2, z * 0.0025 - 4.1, 4));
  h += mMask * mMask * (115 - ridge * 46);

  // Secondary western ridge behind desert
  const westMtn = 1 - smoothstep(90, 480, Math.hypot(x + 1260, z - 440));
  h += westMtn * westMtn * (58 + fbm(x * 0.003, z * 0.003, 3) * 20);

  // Southwest Desert Dunes (smooth wind-swept waves)
  const desertMask = smoothstep(180, 680, -x) * smoothstep(80, 600, -z);
  const dunes = Math.sin(x * 0.014 + z * 0.008 + fbm(x * 0.003, z * 0.003, 2) * 2.5) * 6.5;
  h = h * (1 - desertMask * 0.55) + (12 + dunes + Math.max(0, fbm(x * 0.002, z * 0.002, 2)) * 12) * (desertMask * 0.55);

  // Southern Beach / Coast gentle slope
  const beachMask = smoothstep(-620, -1040, z);
  h = h * (1 - beachMask * 0.68) + (5.5 + fbm(x * 0.003, z * 0.003, 2) * 2.5) * (beachMask * 0.68);

  // Flatten Modern City plateau
  const cityMask = 1 - smoothstep(230, 430, Math.hypot(x + 690, z - 190));
  h = h * (1 - cityMask * 0.92) + 12 * (cityMask * 0.92);

  // Flatten Solara Festival & Drag Strip corridor
  const festMask = 1 - smoothstep(180, 340, Math.hypot(x + 160, z - 120));
  h = h * (1 - festMask * 0.95) + 12 * (festMask * 0.95);
  const dragX = Math.abs(x + 160);
  const dragZ = z >= -340 && z <= 780 ? 0 : Math.min(Math.abs(z + 340), Math.abs(z - 780));
  const dragMask = 1 - smoothstep(32, 95, Math.hypot(dragX, dragZ));
  h = h * (1 - dragMask * 0.96) + 12 * (dragMask * 0.96);

  // Carve coastal bay under bridge
  h -= bayCarve * 22;

  // Apply island outer ocean dropoff
  h = h * (1 - islandFalloff) + -18 * islandFalloff;

  return h;
}

// Catmull-Rom spline sampler
function sampleSpline(nodes: RoadNode[], closed: boolean, stepsPerSeg: number): RoadNode[] {
  const n = nodes.length;
  const out: RoadNode[] = [];
  const count = closed ? n : n - 1;
  for (let i = 0; i < count; i++) {
    const p0 = nodes[(i - 1 + n) % n];
    const p1 = nodes[i];
    const p2 = nodes[(i + 1) % n];
    const p3 = nodes[(i + 2) % n];
    const sCount = i === count - 1 && !closed ? stepsPerSeg + 1 : stepsPerSeg;
    for (let s = 0; s < sCount; s++) {
      const t = s / stepsPerSeg;
      const t2 = t * t;
      const t3 = t2 * t;
      const x =
        0.5 *
        (2 * p1.x +
          (-p0.x + p2.x) * t +
          (2 * p0.x - 5 * p1.x + 4 * p2.x - p3.x) * t2 +
          (-p0.x + 3 * p1.x - 3 * p2.x + p3.x) * t3);
      const z =
        0.5 *
        (2 * p1.z +
          (-p0.z + p2.z) * t +
          (2 * p0.z - 5 * p1.z + 4 * p2.z - p3.z) * t2 +
          (-p0.z + 3 * p1.z - 3 * p2.z + p3.z) * t3);
      let y: number | undefined;
      if (p1.y !== undefined && p2.y !== undefined) {
        y = p1.y + (p2.y - p1.y) * t;
      }
      out.push({ x, z, y });
    }
  }
  return out;
}

// Build road network once at module load
export const ROAD_PATHS: RoadPath[] = [];
export const ROAD_SEGMENTS: RoadSegment[] = [];

function addRoad(
  id: string,
  kind: RoadKind,
  width: number,
  closed: boolean,
  controlNodes: RoadNode[],
  stepsPerSeg = 8
) {
  const sampled = sampleSpline(controlNodes, closed, stepsPerSeg);
  // Compute smooth heights along the road
  const rawHeights = sampled.map((pt) => {
    if (pt.y !== undefined) return pt.y;
    const h = getNaturalHeight(pt.x, pt.z);
    // Keep roads comfortably above water (bridges span bays!)
    if (kind === 'coast' || kind === 'highway') return Math.max(8.5, h);
    return Math.max(7.5, h);
  });

  // Multi-pass smoothing for silky road grades
  const smoothH = [...rawHeights];
  for (let pass = 0; pass < 4; pass++) {
    const prev = [...smoothH];
    for (let i = 0; i < prev.length; i++) {
      if (!closed && (i === 0 || i === prev.length - 1)) continue;
      const a = prev[(i - 1 + prev.length) % prev.length];
      const b = prev[i];
      const c = prev[(i + 1) % prev.length];
      smoothH[i] = a * 0.25 + b * 0.5 + c * 0.25;
    }
  }

  const points = sampled.map((pt, i) => ({
    x: pt.x,
    y: smoothH[i],
    z: pt.z,
  }));

  ROAD_PATHS.push({ id, kind, width, closed, points });

  const segCount = closed ? points.length : points.length - 1;
  for (let i = 0; i < segCount; i++) {
    const a = points[i];
    const b = points[(i + 1) % points.length];
    const dx = b.x - a.x;
    const dz = b.z - a.z;
    const lenSq = dx * dx + dz * dz;
    ROAD_SEGMENTS.push({
      ax: a.x,
      az: a.z,
      ay: a.y,
      bx: b.x,
      bz: b.z,
      by: b.y,
      lenSq,
      len: Math.sqrt(lenSq),
      width,
      kind,
      roadId: id,
    });
  }
}

// 1. Grand Horizon Loop (Coastal + Bridge + Mountain + Forest + West Highway)
addRoad(
  'grand_loop',
  'highway',
  18,
  true,
  [
    { x: -420, z: -960, y: 10 },
    { x: 0, z: -1025, y: 10 },
    { x: 460, z: -965, y: 11 },
    { x: 860, z: -690, y: 12 },
    { x: 985, z: -320, y: 18 }, // Suspension Bridge over bay
    { x: 1020, z: 120, y: 20 },
    { x: 930, z: 580, y: 42 }, // Mountain pass ascent
    { x: 740, z: 760, y: 34 },
    { x: 380, z: 920, y: 24 },
    { x: 40, z: 990, y: 21 }, // Redwood Forest ridge
    { x: -380, z: 910, y: 18 },
    { x: -720, z: 680, y: 15 },
    { x: -975, z: 160, y: 13 },
    { x: -930, z: -480, y: 14 },
    { x: -740, z: -800, y: 11 },
  ],
  10
);

// 2. Festival Straightaway & Drag Strip (perfectly flat at y=12)
addRoad(
  'festival_drag',
  'drag',
  20,
  false,
  [
    { x: -160, z: -960, y: 12 },
    { x: -160, z: -320, y: 12 },
    { x: -160, z: 120, y: 12 },
    { x: -160, z: 740, y: 12 },
    { x: -160, z: 970, y: 19 },
  ],
  6
);

// 3. Modern City Grid Avenues
addRoad(
  'city_ave_ew',
  'city',
  16,
  false,
  [
    { x: -965, z: 180, y: 12.2 },
    { x: -690, z: 180, y: 12.2 },
    { x: -420, z: 180, y: 12.2 },
    { x: -160, z: 180, y: 12.2 },
    { x: 180, z: 220, y: 13.5 },
    { x: 520, z: 220, y: 15 },
    { x: 860, z: 120, y: 19 },
    { x: 1020, z: 120, y: 20 },
  ],
  6
);

addRoad(
  'city_ave_ns',
  'city',
  15,
  false,
  [
    { x: -690, z: -260, y: 12.2 },
    { x: -690, z: 180, y: 12.2 },
    { x: -690, z: 540, y: 12.6 },
    { x: -690, z: 680, y: 14.8 },
  ],
  6
);

addRoad(
  'city_loop_link',
  'city',
  14,
  false,
  [
    { x: -690, z: -120, y: 12.2 },
    { x: -420, z: -120, y: 12.2 },
    { x: -160, z: -120, y: 12.2 },
    { x: 220, z: -240, y: 12.5 },
    { x: 580, z: -320, y: 13.5 },
    { x: 850, z: -180, y: 15 },
    { x: 960, z: 60, y: 19.5 },
  ],
  6
);

// 4. Desert Baja Dirt Rally Trail
addRoad(
  'desert_trail',
  'dirt',
  13,
  false,
  [
    { x: -420, z: -420 },
    { x: -640, z: -560 },
    { x: -860, z: -640 },
    { x: -1060, z: -480 },
    { x: -1100, z: -140 },
    { x: -960, z: 120 },
  ],
  7
);

// Spatial grid hash for ultra-fast road queries (O(1) instead of O(N))
const GRID_CELL = 100;
const GRID_OFFSET = Math.ceil(WORLD_HALF / GRID_CELL) + 2;
const segGrid = new Map<number, RoadSegment[]>();

function gridKey(gx: number, gz: number): number {
  return (gx + GRID_OFFSET) * 256 + (gz + GRID_OFFSET);
}

for (const seg of ROAD_SEGMENTS) {
  const pad = seg.width * 0.5 + 36;
  const minX = Math.floor((Math.min(seg.ax, seg.bx) - pad) / GRID_CELL);
  const maxX = Math.floor((Math.max(seg.ax, seg.bx) + pad) / GRID_CELL);
  const minZ = Math.floor((Math.min(seg.az, seg.bz) - pad) / GRID_CELL);
  const maxZ = Math.floor((Math.max(seg.az, seg.bz) + pad) / GRID_CELL);
  for (let gx = minX; gx <= maxX; gx++) {
    for (let gz = minZ; gz <= maxZ; gz++) {
      const k = gridKey(gx, gz);
      let list = segGrid.get(k);
      if (!list) {
        list = [];
        segGrid.set(k, list);
      }
      list.push(seg);
    }
  }
}

export function getRoadInfo(x: number, z: number): RoadInfo {
  const gx = Math.floor(x / GRID_CELL);
  const gz = Math.floor(z / GRID_CELL);
  const list = segGrid.get(gridKey(gx, gz));

  let bestDist = Infinity;
  let bestHeight = 0;
  let bestWidth = 0;
  let bestKind: RoadKind = 'highway';
  let bestId = '';
  let bestTx = 1;
  let bestTz = 0;

  if (list) {
    for (let i = 0; i < list.length; i++) {
      const s = list[i];
      const apx = x - s.ax;
      const apz = z - s.az;
      const abx = s.bx - s.ax;
      const abz = s.bz - s.az;
      let t = s.lenSq > 0.0001 ? (apx * abx + apz * abz) / s.lenSq : 0;
      if (t < 0) t = 0;
      else if (t > 1) t = 1;
      const cx = s.ax + abx * t;
      const cz = s.az + abz * t;
      const d = Math.hypot(x - cx, z - cz);
      // Slight priority for paved roads over dirt
      if (d < bestDist) {
        bestDist = d;
        bestHeight = s.ay + (s.by - s.ay) * t;
        bestWidth = s.width;
        bestKind = s.kind;
        bestId = s.roadId;
        const invLen = s.len > 0.0001 ? 1 / s.len : 1;
        bestTx = abx * invLen;
        bestTz = abz * invLen;
      }
    }
  }

  const halfW = bestWidth * 0.5;
  const blendOut = halfW + 26;
  const shoulderFactor =
    bestDist < Infinity ? 1 - smoothstep(halfW + 1.5, blendOut, bestDist) : 0;

  return {
    distance: bestDist,
    width: bestWidth,
    height: bestHeight,
    kind: bestKind,
    roadId: bestId,
    onRoad: bestDist <= halfW + 0.6,
    shoulderFactor,
    tangentX: bestTx,
    tangentZ: bestTz,
  };
}

// Final unified terrain height used by mesh generator, cars, props, trees, and physics
export function getTerrainHeight(x: number, z: number): number {
  const nat = getNaturalHeight(x, z);
  const road = getRoadInfo(x, z);
  if (road.shoulderFactor <= 0.0001) return nat;
  // Slightly carve terrain underneath roads so the road ribbon always sits cleanly on top
  const target = road.onRoad ? road.height - 0.16 : road.height - 0.18;
  // Keep coastal bridge area carved as water underneath!
  const bayDist = Math.hypot((x - 940) * 0.9, (z + 320) * 1.15);
  if (bayDist < 175 && road.roadId === 'grand_loop') {
    return nat;
  }
  return nat * (1 - road.shoulderFactor) + target * road.shoulderFactor;
}

// Surface height for vehicles (accounts for bridge deck over the bay!)
export function getDriveSurfaceHeight(x: number, z: number): {
  height: number;
  surface: 'Asphalt' | 'Dirt' | 'Sand' | 'Grass' | 'Rock' | 'Snow';
  gripMult: number;
  isBridge: boolean;
} {
  const road = getRoadInfo(x, z);
  if (road.onRoad) {
    const bayDist = Math.hypot((x - 940) * 0.9, (z + 320) * 1.15);
    const isBridge = road.roadId === 'grand_loop' && bayDist < 195;
    if (road.kind === 'dirt') {
      return { height: road.height, surface: 'Dirt', gripMult: 0.78, isBridge: false };
    }
    return { height: road.height, surface: 'Asphalt', gripMult: 1.0, isBridge };
  }
  const h = getTerrainHeight(x, z);
  const biome = getBiomeAt(x, z, h);
  if (h < 3.6 || biome === 'Desert') {
    return { height: Math.max(h, WATER_LEVEL + 0.1), surface: 'Sand', gripMult: 0.68, isBridge: false };
  }
  if (h > 64) {
    return { height: h, surface: 'Snow', gripMult: 0.58, isBridge: false };
  }
  if (h > 36 || biome === 'Mountain') {
    return { height: h, surface: 'Rock', gripMult: 0.74, isBridge: false };
  }
  return { height: Math.max(h, WATER_LEVEL + 0.1), surface: 'Grass', gripMult: 0.76, isBridge: false };
}

export function getSurfaceNormal(x: number, z: number, sampleDist = 1.6): { x: number; y: number; z: number } {
  const hL = getDriveSurfaceHeight(x - sampleDist, z).height;
  const hR = getDriveSurfaceHeight(x + sampleDist, z).height;
  const hD = getDriveSurfaceHeight(x, z - sampleDist).height;
  const hU = getDriveSurfaceHeight(x, z + sampleDist).height;
  const nx = hL - hR;
  const ny = 2 * sampleDist;
  const nz = hD - hU;
  const inv = 1 / Math.hypot(nx, ny, nz);
  return { x: nx * inv, y: ny * inv, z: nz * inv };
}

export function getBiomeAt(x: number, z: number, height?: number): BiomeType {
  const h = height ?? getTerrainHeight(x, z);
  if (h < WATER_LEVEL + 0.25) return 'Ocean';
  if (Math.hypot(x + 160, z - 120) < 220) return 'Festival';
  if (Math.hypot(x + 690, z - 190) < 310) return 'City';
  if (z < -760 || h < 5.0) return 'Coast';
  if (x > 520 && z > 280) return 'Mountain';
  if (x < -360 && z < -220) return 'Desert';
  if (z > 420) return 'Forest';
  return 'Countryside';
}
