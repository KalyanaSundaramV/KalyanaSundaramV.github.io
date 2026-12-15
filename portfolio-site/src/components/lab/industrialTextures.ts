/**
 * Tiny deterministic procedural materials for the Industrial Block visual pass.
 * No external images, network requests or image licensing requirements.
 * Canvas textures are cached, so destruction debris and street buildings share
 * a handful of GPU maps instead of allocating one texture for every part.
 */
import { CanvasTexture, RepeatWrapping, SRGBColorSpace } from "three";

export type IndustrialSurface = "brick" | "plaster" | "concrete" | "metal" | "paint";
const cache = new Map<IndustrialSurface, CanvasTexture>();

function randomGenerator(seed: number) {
  return () => {
    seed = (Math.imul(seed, 1664525) + 1013904223) >>> 0;
    return seed / 4294967296;
  };
}

export function industrialSurface(kind: IndustrialSurface): CanvasTexture | null {
  const existing = cache.get(kind);
  if (existing) return existing;
  if (typeof document === "undefined") return null;
  const canvas = document.createElement("canvas");
  canvas.width = canvas.height = 256;
  const context = canvas.getContext("2d");
  if (!context) return null;
  const rand = randomGenerator(kind.split("").reduce((n, c) => n * 31 + c.charCodeAt(0), 7) >>> 0);
  context.fillStyle =
    kind === "brick" ? "#eee5d9" :
    kind === "metal" ? "#e0d9cd" :
    kind === "paint" ? "#ece4da" : "#f4ede1";
  context.fillRect(0, 0, 256, 256);

  if (kind === "brick") {
    const rowHeight = 26;
    const brickWidth = 58;
    context.fillStyle = "#c5b7a7";
    for (let row = -1; row < 12; row++) {
      for (let column = -2; column < 7; column++) {
        const x = column * brickWidth + (row % 2 ? brickWidth / 2 : 0);
        const y = row * rowHeight;
        const shade = Math.round(223 + rand() * 27);
        context.fillStyle = `rgb(${shade},${Math.max(0, shade - 8)},${Math.max(0,shade - 18)})`;
        context.fillRect(x + 2, y + 2, brickWidth - 4, rowHeight - 4);
        context.fillStyle = `rgba(107,80,64,${(0.025 + rand() * 0.05).toFixed(3)})`;
        context.fillRect(x + 3, y + 3, brickWidth - 6, 3);
      }
    }
  } else if (kind === "metal") {
    for (let x = 0; x < 256; x += 12) {
      context.fillStyle = "rgba(77,75,69,.09)";
      context.fillRect(x + 1, 0, 3, 256);
      context.fillStyle = "rgba(255,255,249,.32)";
      context.fillRect(x + 6, 0, 3, 256);
      context.fillStyle = "rgba(125,73,45,.075)";
      context.fillRect(x + 10, 0, 1, 256);
    }
  } else {
    for (let stripe = 0; stripe < 12; stripe++) {
      const y = rand() * 256;
      context.fillStyle = kind === "plaster" ? "rgba(94,85,71,.035)" : "rgba(96,80,68,.06)";
      context.fillRect(0, y, 256, 1 + rand() * 4);
    }
  }

  for (let i = 0; i < 2400; i++) {
    const x = rand() * 256;
    const y = rand() * 256;
    const size = 0.3 + rand() * (kind === "concrete" ? 2.1 : 1.45);
    context.fillStyle = rand() > .5
      ? `rgba(255,255,255,${(0.04 + rand() * 0.13).toFixed(3)})`
      : `rgba(66,59,48,${(0.015 + rand() * 0.07).toFixed(3)})`;
    context.fillRect(x, y, size, size);
  }
  const texture = new CanvasTexture(canvas);
  texture.wrapS = texture.wrapT = RepeatWrapping;
  texture.colorSpace = SRGBColorSpace;
  texture.anisotropy = 4;
  cache.set(kind, texture);
  return texture;
}

export type EnvSurfaceTextureKind =
  | "asphalt"
  | "sidewalkConcrete"
  | "curbStone"
  | "roadPaint"
  | "paver"
  | "plazaStone"
  | "gravelTrack"
  | "groundTurf"
  | "railBallast"
  | "timberSleeper"
  | "waterSurface";

const envCache = new Map<EnvSurfaceTextureKind, CanvasTexture>();

function wrapFillRect(
  ctx: CanvasRenderingContext2D,
  x: number,
  y: number,
  w: number,
  h: number,
  size = 256,
) {
  for (const dx of [-size, 0, size]) {
    for (const dy of [-size, 0, size]) {
      const rx = x + dx;
      const ry = y + dy;
      if (rx + w < 0 || rx > size || ry + h < 0 || ry > size) continue;
      ctx.fillRect(rx, ry, w, h);
    }
  }
}

export function envSurfaceTexture(kind: EnvSurfaceTextureKind): CanvasTexture | null {
  const existing = envCache.get(kind);
  if (existing) return existing;
  if (typeof document === "undefined") return null;

  const size = 256;
  const canvas = document.createElement("canvas");
  canvas.width = canvas.height = size;
  const ctx = canvas.getContext("2d");
  if (!ctx) return null;

  const seed = kind.split("").reduce((n, c) => (n * 33 + c.charCodeAt(0)) >>> 0, 97);
  const rand = randomGenerator(seed);

  const baseFill: Record<EnvSurfaceTextureKind, string> = {
    asphalt: "#e4e3df",
    sidewalkConcrete: "#efeae0",
    curbStone: "#ece7dc",
    roadPaint: "#f4f1e8",
    paver: "#efe8dc",
    plazaStone: "#f1ece3",
    gravelTrack: "#ede5d7",
    groundTurf: "#f3f4ef",
    railBallast: "#e3ded6",
    timberSleeper: "#e6dcd0",
    waterSurface: "#eef3f3",
  };

  ctx.fillStyle = baseFill[kind];
  ctx.fillRect(0, 0, size, size);

  if (kind === "asphalt") {
    // Isotropic weathered tarmac mottling + balanced micro-cracks + mineral aggregate.
    // Zero directional bands so horizontal roads, vertical roads, and curved junctions
    // (Industrial Block, Civic Square, Metro Core) never exhibit perpendicular striping.
    for (let p = 0; p < 24; p++) {
      const cx = rand() * size;
      const cy = rand() * size;
      const r = 16 + rand() * 32;
      const dark = rand() > 0.45;
      const alpha = (0.025 + rand() * 0.032).toFixed(3);
      for (const ox of [-size, 0, size]) {
        for (const oy of [-size, 0, size]) {
          const g = ctx.createRadialGradient(cx + ox, cy + oy, 1, cx + ox, cy + oy, r);
          g.addColorStop(0, dark ? `rgba(68,72,68,${alpha})` : `rgba(255,252,246,${alpha})`);
          g.addColorStop(1, "rgba(0,0,0,0)");
          ctx.fillStyle = g;
          ctx.fillRect(cx + ox - r, cy + oy - r, r * 2, r * 2);
        }
      }
    }
    // Delicate wrapped isotropic hairline tar cracks across varied angles.
    for (let c = 0; c < 6; c++) {
      let cx = rand() * size;
      let cy = rand() * size;
      let angle = (c / 6) * Math.PI * 2 + rand() * 0.6;
      ctx.fillStyle = "rgba(62,64,61,0.095)";
      for (let step = 0; step < 26; step++) {
        angle += (rand() - 0.5) * 0.65;
        cx += Math.cos(angle) * 3.8;
        cy += Math.sin(angle) * 3.8;
        wrapFillRect(ctx, cx, cy, 1.3, 1.3, size);
      }
    }
    for (let i = 0; i < 3600; i++) {
      const x = rand() * size;
      const y = rand() * size;
      const s = 0.6 + rand() * 1.45;
      ctx.fillStyle = rand() > 0.42
        ? `rgba(255,255,252,${(0.045 + rand() * 0.11).toFixed(3)})`
        : `rgba(54,58,55,${(0.045 + rand() * 0.095).toFixed(3)})`;
      wrapFillRect(ctx, x, y, s, s, size);
    }
  } else if (kind === "sidewalkConcrete" || kind === "plazaStone") {
    const cols = kind === "plazaStone" ? 4 : 2;
    const rows = kind === "plazaStone" ? 4 : 2;
    const cellW = size / cols;
    const cellH = size / rows;
    for (let r = 0; r < rows; r++) {
      const rowOffset = kind === "plazaStone" && r % 2 === 1 ? cellW * 0.5 : 0;
      for (let col = 0; col < cols; col++) {
        const bx = (col * cellW + rowOffset) % size;
        const by = r * cellH;
        const tint = Math.round(233 + (rand() - 0.5) * 16);
        ctx.fillStyle = `rgb(${tint},${tint - 3},${tint - 9})`;
        wrapFillRect(ctx, bx + 2, by + 2, cellW - 4, cellH - 4, size);
        // Subtle expansion seam shadow & highlight lip.
        ctx.fillStyle = "rgba(92,86,76,0.16)";
        wrapFillRect(ctx, bx, by, cellW, 2, size);
        wrapFillRect(ctx, bx, by, 2, cellH, size);
        ctx.fillStyle = "rgba(255,252,245,0.22)";
        wrapFillRect(ctx, bx + 2, by + 2, cellW - 4, 1.5, size);
      }
    }
    for (let i = 0; i < 2000; i++) {
      const x = rand() * size;
      const y = rand() * size;
      const s = 0.6 + rand() * 1.6;
      ctx.fillStyle = rand() > 0.5
        ? `rgba(255,255,250,${(0.03 + rand() * 0.08).toFixed(3)})`
        : `rgba(82,76,66,${(0.02 + rand() * 0.055).toFixed(3)})`;
      wrapFillRect(ctx, x, y, s, s, size);
    }
  } else if (kind === "curbStone") {
    const segs = 2;
    const segW = size / segs;
    for (let s = 0; s < segs; s++) {
      const bx = s * segW;
      ctx.fillStyle = "rgba(76,72,64,0.18)";
      wrapFillRect(ctx, bx, 0, 2, size, size);
      ctx.fillStyle = "rgba(255,253,246,0.22)";
      wrapFillRect(ctx, bx + 2, 0, 2, size, size);
    }
    for (let i = 0; i < 1800; i++) {
      const x = rand() * size;
      const y = rand() * size;
      const w = 1 + rand() * 3.5;
      const h = 0.8 + rand() * 1.4;
      ctx.fillStyle = rand() > 0.5
        ? `rgba(255,255,250,${(0.03 + rand() * 0.08).toFixed(3)})`
        : `rgba(74,69,60,${(0.025 + rand() * 0.07).toFixed(3)})`;
      wrapFillRect(ctx, x, y, w, h, size);
    }
  } else if (kind === "roadPaint") {
    // Weathered brush-rolled road paint with subtle asphalt aggregate flecks peeking through.
    for (let s = 0; s < 18; s++) {
      ctx.fillStyle = rand() > 0.5
        ? `rgba(255,255,252,${(0.06 + rand() * 0.08).toFixed(3)})`
        : `rgba(170,162,145,${(0.05 + rand() * 0.08).toFixed(3)})`;
      wrapFillRect(ctx, rand() * size, rand() * size, 12 + rand() * 36, 1.5 + rand() * 2.5, size);
    }
    for (let i = 0; i < 1600; i++) {
      const x = rand() * size;
      const y = rand() * size;
      const sz = 0.8 + rand() * 2.0;
      ctx.fillStyle = rand() > 0.28
        ? `rgba(255,254,249,${(0.04 + rand() * 0.08).toFixed(3)})`
        : `rgba(104,102,94,${(0.07 + rand() * 0.14).toFixed(3)})`;
      wrapFillRect(ctx, x, y, sz, sz, size);
    }
  } else if (kind === "paver") {
    // Handcrafted irregular stone paving with subtle chisel texture & warm mineral mottling.
    const rows = 4;
    const cols = 4;
    const cw = size / cols;
    const ch = size / rows;
    for (let r = 0; r < rows; r++) {
      const offset = r % 2 === 0 ? 0 : cw * 0.45;
      for (let col = 0; col < cols; col++) {
        const bx = (col * cw + offset) % size;
        const by = r * ch;
        const v = Math.round(230 + (rand() - 0.5) * 20);
        ctx.fillStyle = `rgb(${v},${v - 6},${v - 15})`;
        wrapFillRect(ctx, bx + 2.5, by + 2.5, cw - 5, ch - 5, size);
        // Dark earth/moss-hint mortar joint.
        ctx.fillStyle = "rgba(74,66,54,0.20)";
        wrapFillRect(ctx, bx, by, cw, 2.5, size);
        wrapFillRect(ctx, bx, by, 2.5, ch, size);
      }
    }
    for (let i = 0; i < 2200; i++) {
      const x = rand() * size;
      const y = rand() * size;
      const sz = 0.7 + rand() * 1.8;
      ctx.fillStyle = rand() > 0.48
        ? `rgba(255,251,243,${(0.03 + rand() * 0.09).toFixed(3)})`
        : `rgba(72,64,52,${(0.03 + rand() * 0.075).toFixed(3)})`;
      wrapFillRect(ctx, x, y, sz, sz, size);
    }
  } else if (kind === "gravelTrack" || kind === "railBallast") {
    const pebbleCount = kind === "railBallast" ? 2600 : 2100;
    for (let b = 0; b < 14; b++) {
      ctx.fillStyle = rand() > 0.5
        ? `rgba(112,96,74,${(0.03 + rand() * 0.045).toFixed(3)})`
        : `rgba(255,248,236,${(0.03 + rand() * 0.045).toFixed(3)})`;
      wrapFillRect(ctx, rand() * size, rand() * size, 12 + rand() * 28, 3 + rand() * 8, size);
    }
    for (let i = 0; i < pebbleCount; i++) {
      const x = rand() * size;
      const y = rand() * size;
      const w = 1.0 + rand() * (kind === "railBallast" ? 3.4 : 2.5);
      const h = 0.9 + rand() * (kind === "railBallast" ? 2.8 : 2.0);
      ctx.fillStyle = rand() > 0.45
        ? `rgba(255,250,240,${(0.04 + rand() * 0.11).toFixed(3)})`
        : `rgba(76,66,52,${(0.04 + rand() * 0.10).toFixed(3)})`;
      wrapFillRect(ctx, x, y, w, h, size);
    }
  } else if (kind === "groundTurf") {
    // Soft multi-scale radial washes wrapped across tile borders + delicate micro-grain.
    for (let p = 0; p < 28; p++) {
      const cx = rand() * size;
      const cy = rand() * size;
      const r = 18 + rand() * 38;
      const light = rand() > 0.48;
      const alpha = (0.016 + rand() * 0.022).toFixed(3);
      for (const ox of [-size, 0, size]) {
        for (const oy of [-size, 0, size]) {
          const g = ctx.createRadialGradient(cx + ox, cy + oy, 1, cx + ox, cy + oy, r);
          g.addColorStop(0, light ? `rgba(255,255,248,${alpha})` : `rgba(88,92,76,${alpha})`);
          g.addColorStop(1, "rgba(0,0,0,0)");
          ctx.fillStyle = g;
          ctx.fillRect(cx + ox - r, cy + oy - r, r * 2, r * 2);
        }
      }
    }
    for (let i = 0; i < 1400; i++) {
      const x = rand() * size;
      const y = rand() * size;
      const sz = 0.9 + rand() * 1.6;
      ctx.fillStyle = rand() > 0.5
        ? `rgba(255,255,248,${(0.018 + rand() * 0.036).toFixed(3)})`
        : `rgba(84,82,70,${(0.016 + rand() * 0.032).toFixed(3)})`;
      wrapFillRect(ctx, x, y, sz, sz, size);
    }
  } else if (kind === "timberSleeper") {
    for (let streak = 0; streak < 36; streak++) {
      ctx.fillStyle = rand() > 0.4
        ? `rgba(74,58,42,${(0.04 + rand() * 0.09).toFixed(3)})`
        : `rgba(255,246,232,${(0.04 + rand() * 0.07).toFixed(3)})`;
      wrapFillRect(ctx, 0, rand() * size, size, 1 + rand() * 3.5, size);
    }
  } else if (kind === "waterSurface") {
    for (let ripple = 0; ripple < 28; ripple++) {
      ctx.fillStyle = rand() > 0.4
        ? `rgba(255,255,255,${(0.05 + rand() * 0.09).toFixed(3)})`
        : `rgba(74,108,116,${(0.04 + rand() * 0.06).toFixed(3)})`;
      wrapFillRect(ctx, rand() * size, rand() * size, 18 + rand() * 44, 1.5 + rand() * 2.5, size);
    }
  }

  const texture = new CanvasTexture(canvas);
  texture.wrapS = texture.wrapT = RepeatWrapping;
  texture.colorSpace = SRGBColorSpace;
  texture.anisotropy = 4;
  envCache.set(kind, texture);
  return texture;
}

export type RoadSurfaceRect = {
  readonly id: string;
  readonly kind: string;
  readonly position: readonly [number, number, number];
  readonly scale: readonly [number, number, number];
  readonly rotation: number;
};

export type RoadSegmentSpan = {
  readonly start: number;
  readonly end: number;
};

function subtractSpans(
  initialStart: number,
  initialEnd: number,
  gaps: readonly RoadSegmentSpan[],
  minLength: number,
): RoadSegmentSpan[] {
  if (gaps.length === 0) return [{ start: initialStart, end: initialEnd }];
  const sorted = [...gaps].sort((a, b) => a.start - b.start);
  const out: RoadSegmentSpan[] = [];
  let cursor = initialStart;
  for (const gap of sorted) {
    if (gap.end <= cursor) continue;
    if (gap.start >= initialEnd) break;
    if (gap.start - cursor >= minLength) {
      out.push({ start: cursor, end: gap.start });
    }
    cursor = Math.max(cursor, gap.end);
  }
  if (initialEnd - cursor >= minLength) {
    out.push({ start: cursor, end: initialEnd });
  }
  return out;
}

/**
 * Clips a road's lateral curb (on `side` = -1 or +1) against any perpendicular
 * intersecting roads so curbs stop cleanly at junction corners without overlap.
 */
export function clipRoadSegmentsAtIntersections(
  surface: RoadSurfaceRect,
  side: -1 | 1,
  allSurfaces: readonly RoadSurfaceRect[],
): RoadSegmentSpan[] {
  const horizontal = surface.scale[0] >= surface.scale[2];
  const roadLength = horizontal ? surface.scale[0] : surface.scale[2];
  const roadWidth = horizontal ? surface.scale[2] : surface.scale[0];
  const halfLen = roadLength / 2;
  if (Math.abs(surface.rotation) > 0.01) {
    return [{ start: -halfLen, end: halfLen }];
  }

  const curbMargin = 0.24;
  const curbPerp =
    (horizontal ? surface.position[2] : surface.position[0]) +
    side * (roadWidth / 2 + 0.12);
  const centerAlong = horizontal ? surface.position[0] : surface.position[2];
  const gaps: RoadSegmentSpan[] = [];

  for (const other of allSurfaces) {
    if (other.id === surface.id || other.kind !== "road") continue;
    if (Math.abs(other.rotation) > 0.01) continue;
    const otherHorizontal = other.scale[0] >= other.scale[2];
    if (otherHorizontal === horizontal) continue;

    // Cross road runs perpendicular to `surface`, so its length lies along `curbPerp`'s axis.
    const otherCrossCenter = horizontal ? other.position[2] : other.position[0];
    const otherCrossHalfLen = (horizontal ? other.scale[2] : other.scale[0]) / 2;
    if (
      curbPerp < otherCrossCenter - otherCrossHalfLen - curbMargin ||
      curbPerp > otherCrossCenter + otherCrossHalfLen + curbMargin
    ) {
      continue;
    }

    const otherAlongCenter = horizontal ? other.position[0] : other.position[2];
    const otherAlongHalfWidth = (horizontal ? other.scale[0] : other.scale[2]) / 2;
    gaps.push({
      start: otherAlongCenter - otherAlongHalfWidth - curbMargin - centerAlong,
      end: otherAlongCenter + otherAlongHalfWidth + curbMargin - centerAlong,
    });
  }

  return subtractSpans(-halfLen, halfLen, gaps, 0.25);
}

/**
 * Returns local travel offsets for road center dashes, skipping dashes that
 * land inside an intersecting perpendicular road junction.
 */
export function computeRoadDashOffsets(
  surface: RoadSurfaceRect,
  allSurfaces: readonly RoadSurfaceRect[],
  dashLength = 1.25,
  spacing = 2.7,
): number[] {
  const horizontal = surface.scale[0] >= surface.scale[2];
  const roadLength = horizontal ? surface.scale[0] : surface.scale[2];
  const dashCount = Math.max(2, Math.floor(roadLength / spacing));
  const halfDash = dashLength / 2;
  const centerAlong = horizontal ? surface.position[0] : surface.position[2];
  const centerPerp = horizontal ? surface.position[2] : surface.position[0];

  const blockedIntervals: RoadSegmentSpan[] = [];
  if (Math.abs(surface.rotation) <= 0.01) {
    for (const other of allSurfaces) {
      if (other.id === surface.id || other.kind !== "road") continue;
      if (Math.abs(other.rotation) > 0.01) continue;
      const otherHorizontal = other.scale[0] >= other.scale[2];
      if (otherHorizontal === horizontal) continue;

      const otherCrossCenter = horizontal ? other.position[2] : other.position[0];
      const otherCrossHalfLen = (horizontal ? other.scale[2] : other.scale[0]) / 2;
      if (
        centerPerp < otherCrossCenter - otherCrossHalfLen ||
        centerPerp > otherCrossCenter + otherCrossHalfLen
      ) {
        continue;
      }

      const otherAlongCenter = horizontal ? other.position[0] : other.position[2];
      const otherAlongHalfWidth = (horizontal ? other.scale[0] : other.scale[2]) / 2;
      blockedIntervals.push({
        start: otherAlongCenter - otherAlongHalfWidth - 0.35 - centerAlong,
        end: otherAlongCenter + otherAlongHalfWidth + 0.35 - centerAlong,
      });
    }
  }

  const offsets: number[] = [];
  for (let i = 0; i < dashCount; i++) {
    const travel = -roadLength / 2 + ((i + 0.5) / dashCount) * roadLength;
    const overlaps = blockedIntervals.some(
      (gap) => travel + halfDash > gap.start && travel - halfDash < gap.end,
    );
    if (!overlaps) offsets.push(travel);
  }
  return offsets;
}
