import type { BuildingPartSpec } from "@/lib/destruction";
import { actualStructure } from "../../m3/structure/actualStructure";
import type { StructuralElement } from "../../m3/structure/types";

/** Structural bearing graph for the V14 Kyoto Machiya townhouse. */
export function createMachiyaStructure(
  parts: readonly BuildingPartSpec[],
): StructuralElement[] {
  const base = actualStructure(parts);
  const byId = new Map(parts.map((p) => [p.id, p]));
  const frontUpperBeam = parts.find((p) => p.id.includes("beam-u-f"))?.id;
  const rearUpperBeam = parts.find((p) => p.id.includes("beam-u-r"))?.id;
  const frontGroundBeam = parts.find((p) => p.id.includes("beam-g-f"))?.id;
  const ridgeBeam = parts.find((p) => p.id.includes("ridge-beam"))?.id;
  const atticSlab = parts.find((p) => p.id.includes("slab-attic"))?.id;

  return base.map((el) => {
    const part = byId.get(el.id);
    if (!part) return el;
    const supports = new Set(el.supports);

    if (part.id.includes("roof-front")) {
      if (frontUpperBeam) supports.add(frontUpperBeam);
      if (ridgeBeam) supports.add(ridgeBeam);
    } else if (part.id.includes("roof-rear")) {
      if (rearUpperBeam) supports.add(rearUpperBeam);
      if (ridgeBeam) supports.add(ridgeBeam);
    } else if (part.id.includes("hisashi-eave") && frontGroundBeam) {
      supports.add(frontGroundBeam);
    } else if (part.id.includes("ridge-beam")) {
      for (const p of parts) {
        if (p.id.includes("gable-top")) supports.add(p.id);
      }
    } else if (part.id.includes("gable-low") && atticSlab) {
      supports.add(atticSlab);
    }

    const capacity =
      el.kind === "foundation"
        ? el.capacity
        : el.kind === "column"
          ? Math.max(el.capacity, 3400)
          : el.kind === "beam"
            ? Math.max(el.capacity, 5200)
            : el.kind === "wall"
              ? Math.max(el.capacity, 2500)
              : el.capacity;

    return {
      ...el,
      supports: [...supports].filter((id) => id !== el.id),
      capacity,
    };
  });
}
