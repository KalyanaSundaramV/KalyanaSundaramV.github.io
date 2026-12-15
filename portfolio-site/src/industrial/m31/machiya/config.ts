/** Original M3.1-H visual data. Existing Rapier/camera/traffic systems are authoritative. */
export const MACHIYA = {
  id: "village",
  hero: { centerX: 3.2, facadeZ: 4.478, clearanceZ: 4.55 },
  district: { xMin: -120, xMax: 120, zMin: -120, zMax: 120 },
  roads: { laneZ: 9.796, laneHalfWidth: 1.7775, crossLaneX: -13.232 },
  colors: {
    timber: "#453d36", warmWood: "#75604b", paper: "#e8d8b9",
    plaster: "#bdb09a", charcoalTile: "#44484a", tileHighlight: "#636466",
    copper: "#ab6546", moss: "#74816a", garden: "#526a51",
    paving: "#b2a695", pavingTones: ["#b7ab9a", "#a69a88", "#9c907f", "#c0b4a2", "#918575"],
    grout: "#665e52", gutter: "#92897c", gutterEdge: "#7c7468", curbWear: "#887e70",
    joint: "#7a7061", lantern: "#f4d9a1",
  },
  lighting: {
    day: { ambient: 0.47, hemi: 1.02, sun: 2.45, bounce: 0.55 },
    dark: { ambient: 0.32, hemi: 0.8, sun: 1.34, bounce: 0.48 },
  },
  budgets: {
    low: { pavers: 180, lanterns: 12, gardenStones: 8 },
    medium: { pavers: 300, lanterns: 18, gardenStones: 14 },
    high: { pavers: 420, lanterns: 24, gardenStones: 22 },
    ultra: { pavers: 420, lanterns: 24, gardenStones: 22 },
  },
} as const;

export type MachiyaQuality = keyof typeof MACHIYA.budgets;
export type Vec3 = readonly [number, number, number];
export type BoxInstance = {
  readonly position: Vec3;
  readonly scale: Vec3;
  readonly yaw?: number;
  readonly pitch?: number;
  readonly roll?: number;
  readonly color?: string;
};
