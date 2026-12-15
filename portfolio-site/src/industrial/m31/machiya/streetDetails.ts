import type { EnvironmentProp } from "@/lib/destruction";
import { MACHIYA, type BoxInstance, type MachiyaQuality } from "./config";
import { clearsLegacyProps } from "./geometry";

export type StreetFinish =
  | "timber"
  | "wood"
  | "roofEdge"
  | "paper"
  | "red"
  | "moss"
  | "lantern"
  | "stone";

/** Procedural Machiya village street props (planters, wooden benches, signboards, stone curbs). */
export function machiyaStreetDetails(
  props: readonly EnvironmentProp[],
  quality: MachiyaQuality,
): Record<StreetFinish, BoxInstance[]> {
  const out: Record<StreetFinish, BoxInstance[]> = {
    timber: [],
    wood: [],
    roofEdge: [],
    paper: [],
    red: [],
    moss: [],
    lantern: [],
    stone: [],
  };

  const planterXs = quality === "low" ? [-19, 14] : [-22, -16, -5.5, 13.5, 20.5];
  for (const x of planterXs) {
    const z = MACHIYA.roads.laneZ - 2.55;
    if (!clearsLegacyProps([x, 0, z], props, 0.65)) continue;
    out.wood.push({ position: [x, 0.24, z], scale: [0.78, 0.44, 0.52] });
    out.moss.push({ position: [x, 0.54, z], scale: [0.64, 0.34, 0.42] });
    out.stone.push({ position: [x, 0.03, z], scale: [0.88, 0.06, 0.62], color: MACHIYA.colors.paving });
  }

  const benchXs = quality === "low" ? [-8.5, 16.5] : [-9.0, 11.4, 17.6];
  for (const x of benchXs) {
    const z = MACHIYA.roads.laneZ + 2.65;
    if (!clearsLegacyProps([x, 0, z], props, 0.7)) continue;
    out.wood.push({ position: [x, 0.42, z], scale: [1.35, 0.09, 0.44] });
    out.timber.push(
      { position: [x - 0.52, 0.21, z], scale: [0.1, 0.42, 0.38] },
      { position: [x + 0.52, 0.21, z], scale: [0.1, 0.42, 0.38] },
    );
  }

  if (quality !== "low") {
    const signXs = [-20.2, 10.6];
    for (const x of signXs) {
      const z = MACHIYA.roads.laneZ - 2.5;
      if (!clearsLegacyProps([x, 0, z], props, 0.55)) continue;
      out.timber.push({ position: [x, 0.62, z], scale: [0.08, 1.24, 0.08] });
      out.paper.push({ position: [x, 0.92, z + 0.06], scale: [0.46, 0.58, 0.04] });
      out.roofEdge.push({ position: [x, 1.26, z + 0.04], scale: [0.58, 0.08, 0.24] });
    }
  }

  return out;
}
