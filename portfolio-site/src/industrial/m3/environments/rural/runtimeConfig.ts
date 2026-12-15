import type { BuildingPartSpec, SceneId } from "@/lib/destruction";
import type { FractureMaterial } from "../../fracture/types";

export function isRuralV14Frame(
  sceneId: SceneId,
  parts: readonly BuildingPartSpec[],
): boolean {
  return (
    sceneId === "homestead" &&
    parts.length > 0 &&
    parts.every((part) => part.id.startsWith("homestead-v14-"))
  );
}

export function ruralFinish(part: BuildingPartSpec): FractureMaterial | undefined {
  if (part.kind === "wall" && part.material === "wood") {
    const hex = part.color.toLowerCase();
    if (hex === "#e6decb" || hex === "#ddd3be" || hex === "#e2d9c6") {
      return "plaster";
    }
    return "wood";
  }
  if (part.kind === "roof") return "tile";
  if (part.kind === "foundation") return "stone";
  if (part.material === "glass") return "glass";
  if (part.material === "brick") return "brick";
  if (part.material === "wood") return "wood";
  return undefined;
}
