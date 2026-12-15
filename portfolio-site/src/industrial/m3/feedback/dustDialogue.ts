import type { Material } from "./contracts";

export type DustPalette = {
  readonly puffHex: string;
  readonly decalHex: string;
  readonly strengthScale: number;
};

const DUST_PALETTES: Record<string, DustPalette> = {
  brick: { puffHex: "#b89f8a", decalHex: "#a8917d", strengthScale: 1.0 },
  tile: { puffHex: "#b69c87", decalHex: "#a58e7a", strengthScale: 0.92 },
  concrete: { puffHex: "#aea597", decalHex: "#9d9486", strengthScale: 1.0 },
  "reinforced-concrete": { puffHex: "#aba294", decalHex: "#9b9284", strengthScale: 1.0 },
  stone: { puffHex: "#b4aba0", decalHex: "#a1988d", strengthScale: 0.95 },
  plaster: { puffHex: "#c4bcb0", decalHex: "#b1a99c", strengthScale: 1.05 },
  wood: { puffHex: "#b8a68a", decalHex: "#9e8e74", strengthScale: 0.52 },
};

const DUST_CALLOUTS = [
  "Look at all that dust!",
  "Grit everywhere — stay back!",
  "Watch the dust cloud!",
  "Cover your eyes — dust incoming!",
  "Plaster and dust all over the street!",
] as const;

const COLLAPSE_CALLOUTS = [
  "Stay back — it's coming down!",
  "That was close!",
  "Keep clear of the rubble!",
  "Watch out, debris falling!",
] as const;

export function isDustEmittingMaterial(material: string): boolean {
  return Object.prototype.hasOwnProperty.call(DUST_PALETTES, material);
}

export function toDustFeedbackMaterial(material: string): Material | null {
  if (material === "brick" || material === "tile") return "brick";
  if (
    material === "concrete" ||
    material === "reinforced-concrete" ||
    material === "stone" ||
    material === "plaster"
  ) {
    return "concrete";
  }
  if (material === "wood") return "wood";
  return null;
}

export function dustPaletteForMaterial(material: string): DustPalette {
  return DUST_PALETTES[material] ?? DUST_PALETTES.concrete;
}

export interface DemolitionNoticeSnapshot {
  serial: number;
  type: "dust" | "collapse";
  position: readonly [number, number, number];
  radius: number;
  severity: number;
  at: number;
}

export interface PedestrianDialogueState {
  serial: number;
  until: number;
  cooldown: number;
}

export interface PedestrianDialogueResult {
  triggered: boolean;
  line: string | null;
  noticeType: "dust" | "collapse" | null;
  nextState: PedestrianDialogueState;
}

/**
 * Pure deterministic selector for contextual pedestrian callouts.
 * Strictly reacts only to actual emitted dust or collapse notices within
 * spatial radius and freshness window, enforcing cooldown and line variety.
 */
export function resolvePedestrianDialogueEvent(params: {
  agentPosition: readonly [number, number, number];
  agentSeed: number;
  clock: number;
  state: PedestrianDialogueState;
  collapse?: DemolitionNoticeSnapshot;
  dust?: DemolitionNoticeSnapshot;
  maxAgeSeconds?: number;
  displaySeconds?: number;
  cooldownSeconds?: number;
}): PedestrianDialogueResult {
  const {
    agentPosition,
    agentSeed,
    clock,
    state,
    collapse,
    dust,
    maxAgeSeconds = 2.6,
    displaySeconds = 2.6,
    cooldownSeconds = 5.5,
  } = params;

  if (clock < state.cooldown) {
    return { triggered: false, line: null, noticeType: null, nextState: state };
  }

  const eligible = (notice: DemolitionNoticeSnapshot | undefined): notice is DemolitionNoticeSnapshot => {
    if (!notice) return false;
    if (notice.serial <= state.serial) return false;
    if (clock - notice.at > maxAgeSeconds) return false;
    if (notice.radius <= 0 || !Number.isFinite(notice.radius)) return false;
    const dist = Math.hypot(
      agentPosition[0] - notice.position[0],
      agentPosition[2] - notice.position[2],
    );
    return dist <= notice.radius;
  };

  const chosen = eligible(collapse) ? collapse : eligible(dust) ? dust : undefined;
  if (!chosen) {
    return { triggered: false, line: null, noticeType: null, nextState: state };
  }

  const pool = chosen.type === "dust" ? DUST_CALLOUTS : COLLAPSE_CALLOUTS;
  const pickIndex = Math.abs(Math.floor(agentSeed * 997) + chosen.serial) % pool.length;
  return {
    triggered: true,
    line: pool[pickIndex],
    noticeType: chosen.type,
    nextState: {
      serial: chosen.serial,
      until: clock + displaySeconds,
      cooldown: clock + cooldownSeconds,
    },
  };
}
