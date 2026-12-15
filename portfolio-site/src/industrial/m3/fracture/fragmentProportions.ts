import type { Vec3 } from "./types";

/** Preserve modeled volume while keeping floor/roof fragments slab-like.
 * The thickness axis of the shared slab/wedge geometry is its Y axis. */
export function slabFragmentSize(root: number, sourceThickness: number): Vec3 {
  const thickness = Math.max(0.06, Math.min(root * 0.50, Math.max(0.06, sourceThickness)));
  const lateral = Math.sqrt((root * root * root) / thickness);
  const aspect = 1.18;
  return [lateral * aspect, thickness, lateral / aspect];
}
