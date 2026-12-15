import type { BuildingMaterial, BuildingPartSpec } from "@/lib/destruction";
import type { FractureMaterial, FracturePart } from "./types";

/** Baseline box/glass parts only: special roofs, spheres, cylinders retain their renderer. */
export function isFractureEligiblePart(part: BuildingPartSpec): boolean {
  return (part.shape === "box" || part.shape === "glass")
    && ["wall", "beam", "slab", "foundation", "column", "window", "door"].includes(part.kind);
}

/** Industrial's existing flat box roof can fracture without changing special
 * roof shapes or the legacy eligibility rules in any other environment. */
export function isIndustrialFractureEligiblePart(part: BuildingPartSpec): boolean {
  return isFractureEligiblePart(part) || (part.kind === "roof" && part.shape === "box");
}

/** Explicit override supports reinforced concrete and plaster not present in V4_M2_10. */
export function toFracturePart(
  part: BuildingPartSpec,
  materialOverride?: FractureMaterial,
  allowIndustrialBoxRoof = false,
): FracturePart {
  if (!(allowIndustrialBoxRoof ? isIndustrialFractureEligiblePart(part) : isFractureEligiblePart(part)))
    throw new Error(`Cannot create local fracture geometry for ${part.shape} (${part.id})`);
  const shape: "box" | "glass" = part.shape === "glass" ? "glass" : "box";
  const material: FractureMaterial = materialOverride ?? (part.material as BuildingMaterial);
  return {
    id: part.id, kind: part.kind, shape, material,
    position: [...part.position], scale: [...part.scale],
    rotation: [...part.rotation], color: part.color,
  };
}
