/**
 * W07-R01: original procedural art for the approved temperate-foothill farm.
 * The art kit consumes the FINAL createEnvironment() layout; never rescale it.
 * Reference imagery #25/#33/#41/#42 is inspiration, not a shipped asset.
 */
export type RuralQuality = "low" | "medium" | "high" | "ultra";

export const RURAL = {
  seed: 1103,
  palette: {
    soil: "#8f795b",
    freshSoil: "#7e7259",
    grain: "#c4ab62",
    sprout: "#7e9f55",
    straw: "#b8a276",
    track: "#a38f73",
    trackCrown: "#b29e80",
    trackEdge: "#8a775d",
    trackGravel: "#7f6e56",
    wheelRut: "#7e6e58",
    wheelRutDeep: "#6c5d49",
    grassBlend: "#9da87e",
    fence: "#78644e",
    beam: "#675343",
    cladding: "#b7a38c",
    stone: "#8d8779",
    roof: "#a06b4e",
    roofDark: "#705a4a",
    glazing: "#7c9693",
    foliage: "#6e8651",
    ridgeNear: "#879783",
    ridgeFar: "#a2ada0",
    grass: "#8e9b72",
  },
  lighting: {
    day: { ambient: 0.40, hemi: 0.78, sun: 2.15, bounce: 0.38 },
    night: { ambient: 0.14, hemi: 0.38, sun: 0.76, bounce: 0.16 },
    sky: "#e8d9c5",
    darkSky: "#394348",
    fogNear: 65,
    fogFar: 185,
  },
  crops: { low: 160, medium: 480, high: 960, ultra: 1440 },
  pathSamples: { low: 12, medium: 18, high: 26, ultra: 32 },
  cropStep: { low: 0.86, medium: 0.60, high: 0.43, ultra: 0.33 },
  terrainDetailBudget: { low: 8, medium: 16, high: 24, ultra: 32 },
  safe: {
    cropInset: 0.24,
    sideTrackWidth: 1.42,
    mainActorLaneWidth: 2.0,
    animalBuffer: 0.65,
    heroBuffer: 1.45,
    buildingBuffer: 0.65,
    rigBuffer: 1.0,
  },
} as const;

/** Stable per-ID integer hash (no Math.random/global RNG state). */
export function ruralHash(seed: number, id: string): number {
  let h = (seed | 0) ^ 0x811c9dc5;
  for (let i = 0; i < id.length; i += 1) {
    h = Math.imul(h ^ id.charCodeAt(i), 0x01000193);
  }
  h ^= h >>> 16;
  h = Math.imul(h, 0x7feb352d);
  h ^= h >>> 15;
  h = Math.imul(h, 0x846ca68b);
  h ^= h >>> 16;
  return h >>> 0;
}

export function ruralUnit(seed: number, id: string): number {
  return ruralHash(seed, id) / 0x100000000;
}
