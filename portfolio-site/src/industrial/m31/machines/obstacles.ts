import type { BuildingPartSpec, EnvironmentProp } from "../../../lib/destruction";
import { boundsXZ } from "./placement";
import type { BoundsXZ, MachinePoint } from "./types";

/** Read-only footprint projection. No changes to building/roads/agent systems. */
const BLOCKING_PROPS = new Set<EnvironmentProp["kind"]>([
  "building", "market", "tank", "stack", "fountain", "mountain", "fire-escape",
]);

export function machineObstacles(
  parts: readonly BuildingPartSpec[],
  props: readonly EnvironmentProp[],
): BoundsXZ[] {
  const boxes: BoundsXZ[] = [];
  for (const part of parts) {
    // Tiny decor, windows and doors are not tracked-vehicle footprint blockers.
    if (part.kind === "detail" || part.kind === "window" || part.kind === "door") continue;
    boxes.push({ ...boundsXZ(part.position as MachinePoint, part.scale as MachinePoint,
      part.rotation[1], .08), source: "target" });
  }
  for (const prop of props) {
    if (!BLOCKING_PROPS.has(prop.kind)) continue;
    boxes.push({ ...boundsXZ(prop.position as MachinePoint, prop.scale as MachinePoint,
      prop.rotation ?? 0, .3), source: "world" });
  }
  return boxes;
}
