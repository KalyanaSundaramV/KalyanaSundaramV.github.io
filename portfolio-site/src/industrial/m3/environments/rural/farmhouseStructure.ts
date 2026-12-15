import type { BuildingPartSpec } from "@/lib/destruction";
import { actualStructure } from "../../structure/actualStructure";
import type { StructuralElement } from "../../structure/types";

/** Calibrated timber-frame structural graph for the V14 Rural farmhouse. */
export function ruralFarmhouseStructure(
  parts: readonly BuildingPartSpec[],
): StructuralElement[] {
  const base = actualStructure(parts);
  const byId = new Map(parts.map((p) => [p.id, p]));
  const plateIds = parts
    .filter((p) => p.kind === "beam" && p.id.includes("plate-"))
    .map((p) => p.id);
  const ridgeId = parts.find((p) => p.id.includes("ridge-beam"))?.id;
  const porchBeamId = parts.find((p) => p.id.includes("porch-beam"))?.id;
  const atticSlabId = parts.find((p) => p.id.includes("attic-slab"))?.id;
  const frontWallPlateId = parts.find((p) => p.id.includes("plate-front"))?.id;
  const rearRoofId = parts.find((p) => p.id.includes("roof-rear"))?.id;

  return base.map((el) => {
    const part = byId.get(el.id);
    if (!part) return el;
    const supports = new Set(el.supports);

    // Ensure pitched roof slopes clearly bear on their wall plates & ridge beam
    if (part.id.includes("roof-front")) {
      if (frontWallPlateId) supports.add(frontWallPlateId);
      if (ridgeId) supports.add(ridgeId);
    } else if (part.id.includes("roof-rear")) {
      for (const pid of plateIds) {
        if (pid.includes("plate-rear")) supports.add(pid);
      }
      if (ridgeId) supports.add(ridgeId);
    } else if (part.id.includes("porch-roof")) {
      if (porchBeamId) supports.add(porchBeamId);
      if (frontWallPlateId) supports.add(frontWallPlateId);
    } else if (part.id.includes("ridge-beam")) {
      for (const p of parts) {
        if (p.id.includes("gable-top") || p.id.includes("gable-mid")) {
          supports.add(p.id);
        }
      }
    } else if (part.id.includes("gable-low") && atticSlabId) {
      supports.add(atticSlabId);
    } else if (part.id.includes("chimney") && !part.id.includes("cap") && rearRoofId) {
      supports.add(rearRoofId);
    }

    // Calibrate timber member capacity so intact house is solid yet buckles when posts are knocked out
    const capacity =
      el.kind === "foundation"
        ? el.capacity
        : el.kind === "column"
          ? Math.max(el.capacity, 3200)
          : el.kind === "wall"
            ? Math.max(el.capacity, 2400)
            : el.kind === "beam"
              ? Math.max(el.capacity, 4800)
              : el.capacity;

    return {
      ...el,
      supports: [...supports].filter((id) => id !== el.id),
      capacity,
    };
  });
}
