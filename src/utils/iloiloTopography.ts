import * as THREE from 'three';
import { ILOILO_MAP_LGUS, IloiloMapLgu } from '../data/iloiloMapPaths';

// Map SVG coordinate space (0..800 x 0..720) -> Centered 3D world space (X right, Z south/down)
export const MAP_CENTER_X = 365;
export const MAP_CENTER_Y = 360;
export const MAP_WORLD_SCALE = 0.042;
export const BASE_LAND_Y = 0.14; // Coastal land shelf above sea level (y = 0)
export const SKIRT_BOTTOM_Y = -0.6;
export const MAX_RELIEF_HEIGHT = 2.65; // World units at highest peak (~1,950 m)
export const MAX_ELEVATION_METERS = 1950;

export function svgToWorldXZ(svgX: number, svgY: number): [number, number] {
  return [
    (svgX - MAP_CENTER_X) * MAP_WORLD_SCALE,
    (svgY - MAP_CENTER_Y) * MAP_WORLD_SCALE,
  ];
}

export function worldXZToSvg(wx: number, wz: number): [number, number] {
  return [
    wx / MAP_WORLD_SCALE + MAP_CENTER_X,
    wz / MAP_WORLD_SCALE + MAP_CENTER_Y,
  ];
}

// Deterministic 2D value noise + FBM for realistic mountain ridge micro-relief
function hash2D(ix: number, iy: number): number {
  const n = Math.sin(ix * 127.1 + iy * 311.7) * 43758.5453123;
  return n - Math.floor(n);
}

function valueNoise2D(x: number, y: number): number {
  const ix = Math.floor(x);
  const iy = Math.floor(y);
  const fx = x - ix;
  const fy = y - iy;
  const ux = fx * fx * (3 - 2 * fx);
  const uy = fy * fy * (3 - 2 * fy);

  const a = hash2D(ix, iy);
  const b = hash2D(ix + 1, iy);
  const c = hash2D(ix, iy + 1);
  const d = hash2D(ix + 1, iy + 1);

  return a + (b - a) * ux + (c - a) * uy + (a - b - c + d) * ux * uy;
}

function ridgedFbm(x: number, y: number): number {
  let sum = 0;
  let amp = 0.55;
  let freq = 1;
  for (let i = 0; i < 4; i++) {
    const n = valueNoise2D(x * freq, y * freq);
    const ridge = 1 - Math.abs(n * 2 - 1);
    sum += ridge * ridge * amp;
    freq *= 2.05;
    amp *= 0.48;
  }
  return sum;
}

interface TopographicPeak {
  x: number; // SVG X
  y: number; // SVG Y
  radiusX: number;
  radiusY: number;
  angleRad: number;
  meters: number; // Peak elevation contribution in meters
  sharpness?: number;
}

/**
 * Geographic elevation landmarks of Iloilo Province (Central Panay Mountain Range
 * on the west, Bucari/Napulak southern cordillera, Dingle limestone hills,
 * and Northern/5th District coastal highlands, with flat central alluvial plains).
 */
const ILOILO_TOPO_FEATURES: TopographicPeak[] = [
  // Western Central Panay Mountain Range (Calinog - Lambunao - Mt. Baloy / Mt. Nangtud spine)
  { x: 208, y: 295, radiusX: 54, radiusY: 78, angleRad: -0.35, meters: 1620, sharpness: 1.3 },
  { x: 196, y: 345, radiusX: 46, radiusY: 62, angleRad: -0.22, meters: 1420, sharpness: 1.25 },
  { x: 256, y: 276, radiusX: 44, radiusY: 46, angleRad: 0.1, meters: 980, sharpness: 1.15 },
  { x: 220, y: 392, radiusX: 44, radiusY: 56, angleRad: -0.3, meters: 1180, sharpness: 1.2 },

  // Maasin Watershed & Bucari Highlands (Leon - Alimodian - Maasin)
  { x: 186, y: 454, radiusX: 46, radiusY: 54, angleRad: -0.45, meters: 1280, sharpness: 1.3 },
  { x: 214, y: 428, radiusX: 38, radiusY: 42, angleRad: -0.2, meters: 880, sharpness: 1.1 },

  // Southern Cordillera: Mt. Napulak / Mt. Opao / Igbaras - Tubungan - Miagao - San Joaquin
  { x: 142, y: 515, radiusX: 48, radiusY: 44, angleRad: -0.55, meters: 1320, sharpness: 1.35 },
  { x: 102, y: 548, radiusX: 44, radiusY: 40, angleRad: -0.5, meters: 1120, sharpness: 1.25 },
  { x: 64, y: 584, radiusX: 42, radiusY: 44, angleRad: -0.4, meters: 960, sharpness: 1.2 },

  // Interior Foothills: Bingawan, Passi North, San Enrique, Dingle (Bulabog Putian hills)
  { x: 332, y: 268, radiusX: 44, radiusY: 38, angleRad: 0.2, meters: 460, sharpness: 1.1 },
  { x: 398, y: 315, radiusX: 42, radiusY: 40, angleRad: 0.3, meters: 420, sharpness: 1.15 },
  { x: 404, y: 368, radiusX: 32, radiusY: 32, angleRad: 0.1, meters: 380, sharpness: 1.3 },

  // 5th District Uplands: San Rafael, Lemery, Barotac Viejo, Sara, Ajuy, Concepcion (Mt. Apiton)
  { x: 486, y: 292, radiusX: 52, radiusY: 46, angleRad: 0.35, meters: 620, sharpness: 1.2 },
  { x: 542, y: 256, radiusX: 48, radiusY: 42, angleRad: 0.25, meters: 580, sharpness: 1.2 },
  { x: 582, y: 212, radiusX: 44, radiusY: 40, angleRad: 0.4, meters: 520, sharpness: 1.15 },
  { x: 598, y: 282, radiusX: 36, radiusY: 34, angleRad: 0.15, meters: 540, sharpness: 1.3 },
  { x: 618, y: 174, radiusX: 36, radiusY: 44, angleRad: 0.2, meters: 440, sharpness: 1.2 },
  { x: 632, y: 112, radiusX: 36, radiusY: 38, angleRad: -0.2, meters: 360, sharpness: 1.15 },
];

// Broad lowland river basins (Jalaur / Tigum / Iloilo alluvial plains) that gently depress elevation
const ILOILO_BASINS = [
  { x: 344, y: 492, radiusX: 88, radiusY: 64, factor: 0.72 }, // Central Iloilo Plain (Pavia-Sta Barbara-Leganes-Zarraga-Iloilo City)
  { x: 416, y: 448, radiusX: 56, radiusY: 50, factor: 0.65 }, // Barotac Nuevo - Dumangas coastal delta
  { x: 252, y: 548, radiusX: 52, radiusY: 28, factor: 0.62 }, // Oton - Tigbauan - Guimbal coastal strip
];

/**
 * Returns realistic modeled terrain elevation in meters (roughly 12 m to 1,920 m)
 * at any SVG coordinate (svgX, svgY) in Iloilo Province.
 */
export function sampleIloiloElevationMeters(svgX: number, svgY: number): number {
  let elev = 28; // Gentle coastal base elevation

  for (const f of ILOILO_TOPO_FEATURES) {
    const dx = svgX - f.x;
    const dy = svgY - f.y;
    const cos = Math.cos(f.angleRad);
    const sin = Math.sin(f.angleRad);
    const rx = (dx * cos - dy * sin) / f.radiusX;
    const ry = (dx * sin + dy * cos) / f.radiusY;
    const d2 = rx * rx + ry * ry;
    if (d2 < 6.5) {
      const falloff = Math.exp(-d2 * (f.sharpness || 1.15));
      elev += f.meters * falloff;
    }
  }

  // Apply alluvial plain smoothing for river basins & coastal deltas
  for (const b of ILOILO_BASINS) {
    const rx = (svgX - b.x) / b.radiusX;
    const ry = (svgY - b.y) / b.radiusY;
    const d2 = rx * rx + ry * ry;
    if (d2 < 4.5) {
      const basinWeight = Math.exp(-d2 * 1.15) * b.factor;
      elev *= 1 - basinWeight;
    }
  }

  // Add subtle natural ridged terrain detail proportional to elevation
  const ridge = ridgedFbm(svgX * 0.022 + 3.1, svgY * 0.022 - 1.7);
  const fineNoise = valueNoise2D(svgX * 0.065, svgY * 0.065);
  elev += (elev * 0.22 + 18) * (ridge - 0.35) + fineNoise * 16;

  return Math.max(10, Math.min(MAX_ELEVATION_METERS, elev));
}

export function elevationMetersToWorldY(meters: number, reliefScale = 1): number {
  // Subtle non-linear curve so coastal lowlands stay clearly sculpted while western mountains soar
  const norm = Math.max(0, Math.min(1, meters / MAX_ELEVATION_METERS));
  const curved = Math.pow(norm, 0.88);
  return BASE_LAND_Y + curved * MAX_RELIEF_HEIGHT * reliefScale;
}

export function sampleWorldHeight(
  svgX: number,
  svgY: number,
  reliefScale = 1
): number {
  return elevationMetersToWorldY(sampleIloiloElevationMeters(svgX, svgY), reliefScale);
}

/**
 * Hypsometric topographic elevation color ramp (refined cartographic relief palette):
 * Sea-level lowland emerald -> fertile valley sage -> upland golden ochre ->
 * cordillera terracotta/sienna -> misty highland granite crest.
 */
const TOPO_STOPS: Array<{ m: number; color: THREE.Color }> = [
  { m: 0, color: new THREE.Color('#5fb896') },    // Coastal alluvial green
  { m: 90, color: new THREE.Color('#77c488') },   // Fertile valley green
  { m: 240, color: new THREE.Color('#b6d482') },  // Rolling foothills chartreuse-sage
  { m: 480, color: new THREE.Color('#dfcf84') },  // Upland plateau warm sand
  { m: 800, color: new THREE.Color('#d8a96c') },  // Lower cordillera ochre
  { m: 1180, color: new THREE.Color('#c3835b') }, // High ridge sienna
  { m: 1550, color: new THREE.Color('#a98c7c') }, // Alpine granite slope
  { m: 1950, color: new THREE.Color('#eae6df') }, // Mist-kissed summit crest
];

export function sampleHypsometricColor(meters: number, target = new THREE.Color()): THREE.Color {
  if (meters <= TOPO_STOPS[0].m) {
    return target.copy(TOPO_STOPS[0].color);
  }
  for (let i = 0; i < TOPO_STOPS.length - 1; i++) {
    const a = TOPO_STOPS[i];
    const b = TOPO_STOPS[i + 1];
    if (meters <= b.m) {
      const t = (meters - a.m) / Math.max(1, b.m - a.m);
      return target.copy(a.color).lerp(b.color, t);
    }
  }
  return target.copy(TOPO_STOPS[TOPO_STOPS.length - 1].color);
}

export type Point2D = [number, number];

/**
 * Parses official Iloilo SVG `M x,y L x,y ... Z` multi-polygon paths into closed 2D rings.
 */
export function parseSvgPolygonRings(pathStr: string): Point2D[][] {
  const rings: Point2D[][] = [];
  const subpaths = pathStr.split(/[Zz]/).map((s) => s.trim()).filter(Boolean);
  const coordRe = /(-?\d+(?:\.\d+)?),(-?\d+(?:\.\d+)?)/g;

  for (const sub of subpaths) {
    const pts: Point2D[] = [];
    coordRe.lastIndex = 0;
    let m: RegExpExecArray | null;
    while ((m = coordRe.exec(sub)) !== null) {
      const x = parseFloat(m[1]);
      const y = parseFloat(m[2]);
      if (pts.length > 0) {
        const prev = pts[pts.length - 1];
        if (Math.hypot(x - prev[0], y - prev[1]) < 0.05) continue;
      }
      pts.push([x, y]);
    }
    if (pts.length >= 3) {
      // Remove duplicate closing point if identical to first
      const first = pts[0];
      const last = pts[pts.length - 1];
      if (Math.hypot(first[0] - last[0], first[1] - last[1]) < 0.05) {
        pts.pop();
      }
      if (pts.length >= 3) {
        rings.push(pts);
      }
    }
  }
  return rings;
}

function signedArea(ring: Point2D[]): number {
  let area = 0;
  for (let i = 0; i < ring.length; i++) {
    const [x1, y1] = ring[i];
    const [x2, y2] = ring[(i + 1) % ring.length];
    area += x1 * y2 - x2 * y1;
  }
  return area * 0.5;
}

function subdivideEdge(a: Point2D, b: Point2D, maxEdge: number): Point2D[] {
  const dist = Math.hypot(b[0] - a[0], b[1] - a[1]);
  if (dist <= maxEdge) return [a];
  const steps = Math.ceil(dist / maxEdge);
  const out: Point2D[] = [];
  for (let i = 0; i < steps; i++) {
    const t = i / steps;
    out.push([a[0] + (b[0] - a[0]) * t, a[1] + (b[1] - a[1]) * t]);
  }
  return out;
}

function subdivideRing(ring: Point2D[], maxEdge: number): Point2D[] {
  const out: Point2D[] = [];
  for (let i = 0; i < ring.length; i++) {
    const a = ring[i];
    const b = ring[(i + 1) % ring.length];
    const seg = subdivideEdge(a, b, maxEdge);
    for (const p of seg) out.push(p);
  }
  return out;
}

/**
 * Longest-edge recursive triangle bisection so large interior triangles
 * subdivide into smooth continuous 3D topographic terrain while preserving
 * exact shared boundary edges between neighboring municipalities.
 */
function subdivideTriangles(
  initialTris: Array<[Point2D, Point2D, Point2D]>,
  maxEdgeSvg: number,
  maxDepth = 5
): Array<[Point2D, Point2D, Point2D]> {
  const maxEdgeSq = maxEdgeSvg * maxEdgeSvg;
  const result: Array<[Point2D, Point2D, Point2D]> = [];
  const stack: Array<{ tri: [Point2D, Point2D, Point2D]; depth: number }> = initialTris.map(
    (tri) => ({ tri, depth: 0 })
  );

  while (stack.length > 0) {
    const item = stack.pop()!;
    const [p0, p1, p2] = item.tri;

    const d01 = (p1[0] - p0[0]) ** 2 + (p1[1] - p0[1]) ** 2;
    const d12 = (p2[0] - p1[0]) ** 2 + (p2[1] - p1[1]) ** 2;
    const d20 = (p0[0] - p2[0]) ** 2 + (p0[1] - p2[1]) ** 2;

    if (item.depth >= maxDepth || (d01 <= maxEdgeSq && d12 <= maxEdgeSq && d20 <= maxEdgeSq)) {
      result.push(item.tri);
      continue;
    }

    if (d01 >= d12 && d01 >= d20) {
      const m: Point2D = [(p0[0] + p1[0]) * 0.5, (p0[1] + p1[1]) * 0.5];
      stack.push({ tri: [p0, m, p2], depth: item.depth + 1 });
      stack.push({ tri: [m, p1, p2], depth: item.depth + 1 });
    } else if (d12 >= d01 && d12 >= d20) {
      const m: Point2D = [(p1[0] + p2[0]) * 0.5, (p1[1] + p2[1]) * 0.5];
      stack.push({ tri: [p1, m, p0], depth: item.depth + 1 });
      stack.push({ tri: [m, p2, p0], depth: item.depth + 1 });
    } else {
      const m: Point2D = [(p2[0] + p0[0]) * 0.5, (p2[1] + p0[1]) * 0.5];
      stack.push({ tri: [p2, m, p1], depth: item.depth + 1 });
      stack.push({ tri: [m, p0, p1], depth: item.depth + 1 });
    }
  }

  return result;
}

export interface BuiltLguRelief {
  lgu: IloiloMapLgu;
  geometry: THREE.BufferGeometry;
  borderGeometry: THREE.BufferGeometry;
  worldCenter: THREE.Vector3;
  worldBounds: THREE.Box3;
  avgElevationMeters: number;
  peakElevationMeters: number;
}

/**
 * Builds a complete watertight 3D sculpted topographic relief mesh + terrain-hugging
 * boundary line for a single Iloilo LGU.
 */
export function buildLguReliefGeometry(
  lgu: IloiloMapLgu,
  maxEdgeSvg = 10.5
): BuiltLguRelief {
  const rawRings = parseSvgPolygonRings(lgu.path);
  const topPositions: number[] = [];
  const topColors: number[] = [];
  const borderPositions: number[] = [];

  const tmpColor = new THREE.Color();
  const skirtColor = new THREE.Color('#6b7a89');
  const skirtBottomColor = new THREE.Color('#3b4a58');

  let minX = Infinity;
  let maxX = -Infinity;
  let minZ = Infinity;
  let maxZ = -Infinity;
  let minY = SKIRT_BOTTOM_Y;
  let maxY = BASE_LAND_Y;
  let elevSum = 0;
  let elevSamples = 0;
  let peakMeters = 0;

  for (const rawRing of rawRings) {
    // Normalize ring winding so Three.js top faces point +Y upward
    const area = signedArea(rawRing);
    // In SVG (+Y down), clockwise in screen space has positive signedArea;
    // when mapped to Three.js (X, Z) with +Y up, CCW in XZ has negative signedArea in (x, z).
    const orderedRing = area > 0 ? [...rawRing].reverse() : rawRing;
    const fineRing = subdivideRing(orderedRing, maxEdgeSvg);
    if (fineRing.length < 3) continue;

    // 1. Triangulate 2D contour and subdivide interior for smooth 3D topography
    const contourVecs = fineRing.map(([x, y]) => new THREE.Vector2(x, y));
    const triIndices = THREE.ShapeUtils.triangulateShape(contourVecs, []);
    const baseTris: Array<[Point2D, Point2D, Point2D]> = triIndices.map(([a, b, c]) => [
      fineRing[a],
      fineRing[b],
      fineRing[c],
    ]);
    const fineTris = subdivideTriangles(baseTris, maxEdgeSvg, 5);

    // Emit top terrain triangles (wound CCW when viewed from +Y)
    for (const [p0, p1, p2] of fineTris) {
      const [x0, z0] = svgToWorldXZ(p0[0], p0[1]);
      const [x1, z1] = svgToWorldXZ(p1[0], p1[1]);
      const [x2, z2] = svgToWorldXZ(p2[0], p2[1]);

      const m0 = sampleIloiloElevationMeters(p0[0], p0[1]);
      const m1 = sampleIloiloElevationMeters(p1[0], p1[1]);
      const m2 = sampleIloiloElevationMeters(p2[0], p2[1]);

      const y0 = elevationMetersToWorldY(m0, 1);
      const y1 = elevationMetersToWorldY(m1, 1);
      const y2 = elevationMetersToWorldY(m2, 1);

      if (m0 > peakMeters) peakMeters = m0;
      if (m1 > peakMeters) peakMeters = m1;
      if (m2 > peakMeters) peakMeters = m2;
      elevSum += (m0 + m1 + m2) / 3;
      elevSamples++;

      // Ensure upward normal ((v1 - v0) x (v2 - v0)).y > 0
      const crossY = (z1 - z0) * (x2 - x0) - (x1 - x0) * (z2 - z0);
      const verts: Array<[number, number, number, number]> =
        crossY >= 0
          ? [
              [x0, y0, z0, m0],
              [x1, y1, z1, m1],
              [x2, y2, z2, m2],
            ]
          : [
              [x0, y0, z0, m0],
              [x2, y2, z2, m2],
              [x1, y1, z1, m1],
            ];

      for (const [vx, vy, vz, vm] of verts) {
        topPositions.push(vx, vy, vz);
        sampleHypsometricColor(vm, tmpColor);
        topColors.push(tmpColor.r, tmpColor.g, tmpColor.b);
        if (vx < minX) minX = vx;
        if (vx > maxX) maxX = vx;
        if (vz < minZ) minZ = vz;
        if (vz > maxZ) maxZ = vz;
        if (vy > maxY) maxY = vy;
      }
    }

    // 2. Emit solid coastal/geological skirt walls around the ring perimeter + elevated border line
    for (let i = 0; i < fineRing.length; i++) {
      const a = fineRing[i];
      const b = fineRing[(i + 1) % fineRing.length];
      const [ax, az] = svgToWorldXZ(a[0], a[1]);
      const [bx, bz] = svgToWorldXZ(b[0], b[1]);
      const ma = sampleIloiloElevationMeters(a[0], a[1]);
      const mb = sampleIloiloElevationMeters(b[0], b[1]);
      const ya = elevationMetersToWorldY(ma, 1);
      const yb = elevationMetersToWorldY(mb, 1);

      // Terrain-hugging border segment
      borderPositions.push(ax, ya + 0.024, az, bx, yb + 0.024, bz);

      // Skirt quad (2 triangles facing outward)
      // Triangle 1: (aTop, bTop, bBot)
      topPositions.push(
        ax, ya, az,
        bx, yb, bz,
        bx, SKIRT_BOTTOM_Y, bz
      );
      topColors.push(
        skirtColor.r, skirtColor.g, skirtColor.b,
        skirtColor.r, skirtColor.g, skirtColor.b,
        skirtBottomColor.r, skirtBottomColor.g, skirtBottomColor.b
      );

      // Triangle 2: (aTop, bBot, aBot)
      topPositions.push(
        ax, ya, az,
        bx, SKIRT_BOTTOM_Y, bz,
        ax, SKIRT_BOTTOM_Y, az
      );
      topColors.push(
        skirtColor.r, skirtColor.g, skirtColor.b,
        skirtBottomColor.r, skirtBottomColor.g, skirtBottomColor.b,
        skirtBottomColor.r, skirtBottomColor.g, skirtBottomColor.b
      );
    }
  }

  const geometry = new THREE.BufferGeometry();
  geometry.setAttribute('position', new THREE.Float32BufferAttribute(topPositions, 3));
  geometry.setAttribute('color', new THREE.Float32BufferAttribute(topColors, 3));
  geometry.computeVertexNormals();
  geometry.computeBoundingBox();
  geometry.computeBoundingSphere();

  const borderGeometry = new THREE.BufferGeometry();
  borderGeometry.setAttribute('position', new THREE.Float32BufferAttribute(borderPositions, 3));
  borderGeometry.computeBoundingSphere();

  const [lx, lz] = svgToWorldXZ(lgu.labelX, lgu.labelY);
  const labelElev = sampleWorldHeight(lgu.labelX, lgu.labelY, 1);

  const worldBounds = new THREE.Box3(
    new THREE.Vector3(
      Number.isFinite(minX) ? minX : lx - 0.5,
      minY,
      Number.isFinite(minZ) ? minZ : lz - 0.5
    ),
    new THREE.Vector3(
      Number.isFinite(maxX) ? maxX : lx + 0.5,
      maxY,
      Number.isFinite(maxZ) ? maxZ : lz + 0.5
    )
  );

  return {
    lgu,
    geometry,
    borderGeometry,
    worldCenter: new THREE.Vector3(lx, labelElev, lz),
    worldBounds,
    avgElevationMeters: elevSamples > 0 ? Math.round(elevSum / elevSamples) : 45,
    peakElevationMeters: Math.round(peakMeters || 45),
  };
}

function pointInRing(px: number, py: number, ring: Point2D[]): boolean {
  let inside = false;
  for (let i = 0, j = ring.length - 1; i < ring.length; j = i++) {
    const xi = ring[i][0];
    const yi = ring[i][1];
    const xj = ring[j][0];
    const yj = ring[j][1];
    const intersect =
      yi > py !== yj > py && px < ((xj - xi) * (py - yi)) / (yj - yi + 1e-12) + xi;
    if (intersect) inside = !inside;
  }
  return inside;
}

/**
 * Generates crisp 3D topographic elevation contour lines (Marching Squares)
 * clipped precisely to the Iloilo landmass so contour rings drape over mountains and valleys.
 */
export function buildIloiloContourLinesGeometry(
  levelsMeters: number[] = [120, 260, 440, 680, 960, 1280, 1600]
): THREE.BufferGeometry {
  // Pre-parse all LGU rings with bounding boxes for fast land-mask tests
  const ringEntries: Array<{
    ring: Point2D[];
    minX: number;
    maxX: number;
    minY: number;
    maxY: number;
  }> = [];

  for (const lgu of ILOILO_MAP_LGUS) {
    const rings = parseSvgPolygonRings(lgu.path);
    for (const ring of rings) {
      let minX = Infinity;
      let maxX = -Infinity;
      let minY = Infinity;
      let maxY = -Infinity;
      for (const [x, y] of ring) {
        if (x < minX) minX = x;
        if (x > maxX) maxX = x;
        if (y < minY) minY = y;
        if (y > maxY) maxY = y;
      }
      ringEntries.push({ ring, minX, maxX, minY, maxY });
    }
  }

  const isInsideIloilo = (x: number, y: number): boolean => {
    for (const entry of ringEntries) {
      if (x < entry.minX || x > entry.maxX || y < entry.minY || y > entry.maxY) continue;
      if (pointInRing(x, y, entry.ring)) return true;
    }
    return false;
  };

  const startX = 25;
  const endX = 685;
  const startY = 45;
  const endY = 655;
  const step = 6;
  const cols = Math.ceil((endX - startX) / step) + 1;
  const rows = Math.ceil((endY - startY) / step) + 1;

  const gridElev = new Float32Array(cols * rows);
  const gridLand = new Uint8Array(cols * rows);

  for (let r = 0; r < rows; r++) {
    const sy = startY + r * step;
    for (let c = 0; c < cols; c++) {
      const sx = startX + c * step;
      const idx = r * cols + c;
      const onLand = isInsideIloilo(sx, sy);
      gridLand[idx] = onLand ? 1 : 0;
      gridElev[idx] = onLand ? sampleIloiloElevationMeters(sx, sy) : -100;
    }
  }

  const positions: number[] = [];

  const interp = (
    x1: number,
    y1: number,
    v1: number,
    x2: number,
    y2: number,
    v2: number,
    iso: number
  ): Point2D => {
    const denom = v2 - v1;
    const t = Math.abs(denom) < 1e-6 ? 0.5 : Math.max(0, Math.min(1, (iso - v1) / denom));
    return [x1 + (x2 - x1) * t, y1 + (y2 - y1) * t];
  };

  for (const iso of levelsMeters) {
    const worldY = elevationMetersToWorldY(iso, 1) + 0.028;

    for (let r = 0; r < rows - 1; r++) {
      const y0 = startY + r * step;
      const y1 = y0 + step;
      for (let c = 0; c < cols - 1; c++) {
        const i00 = r * cols + c;
        const i10 = i00 + 1;
        const i11 = i00 + cols + 1;
        const i01 = i00 + cols;

        // Require all 4 cell corners on land so contours stay neatly inside coastlines
        if (
          gridLand[i00] === 0 ||
          gridLand[i10] === 0 ||
          gridLand[i11] === 0 ||
          gridLand[i01] === 0
        ) {
          continue;
        }

        const v00 = gridElev[i00];
        const v10 = gridElev[i10];
        const v11 = gridElev[i11];
        const v01 = gridElev[i01];

        const x0 = startX + c * step;
        const x1 = x0 + step;

        const crossings: Point2D[] = [];
        if ((v00 >= iso) !== (v10 >= iso)) crossings.push(interp(x0, y0, v00, x1, y0, v10, iso));
        if ((v10 >= iso) !== (v11 >= iso)) crossings.push(interp(x1, y0, v10, x1, y1, v11, iso));
        if ((v11 >= iso) !== (v01 >= iso)) crossings.push(interp(x1, y1, v11, x0, y1, v01, iso));
        if ((v01 >= iso) !== (v00 >= iso)) crossings.push(interp(x0, y1, v01, x0, y0, v00, iso));

        if (crossings.length === 2) {
          const [ax, az] = svgToWorldXZ(crossings[0][0], crossings[0][1]);
          const [bx, bz] = svgToWorldXZ(crossings[1][0], crossings[1][1]);
          positions.push(ax, worldY, az, bx, worldY, bz);
        } else if (crossings.length === 4) {
          const [ax, az] = svgToWorldXZ(crossings[0][0], crossings[0][1]);
          const [bx, bz] = svgToWorldXZ(crossings[1][0], crossings[1][1]);
          const [cx, cz] = svgToWorldXZ(crossings[2][0], crossings[2][1]);
          const [dx, dz] = svgToWorldXZ(crossings[3][0], crossings[3][1]);
          positions.push(ax, worldY, az, bx, worldY, bz, cx, worldY, cz, dx, worldY, dz);
        }
      }
    }
  }

  const geo = new THREE.BufferGeometry();
  geo.setAttribute('position', new THREE.Float32BufferAttribute(positions, 3));
  geo.computeBoundingSphere();
  return geo;
}
