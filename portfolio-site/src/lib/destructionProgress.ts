import type { BuildingPartSpec } from "./destruction";

/**
 * A structural-shell progress signal, not a score based on broken windows or
 * loose decorative pieces. Debris can still be moving after the shell is gone.
 */
export type DemolitionProgress = {
  total: number;
  remaining: number;
  upperRemaining: number;
  baseRemaining: number;
  percent: number;
  phase: "intact" | "partial" | "upper-cleared" | "shell-cleared";
};

const STRUCTURAL = new Set<BuildingPartSpec["kind"]>([
  "foundation", "wall", "column", "beam", "slab", "roof",
]);

export function assessDemolitionProgress(
  parts: BuildingPartSpec[],
  failed: ReadonlySet<string>,
): DemolitionProgress {
  const structural = parts.filter(p => STRUCTURAL.has(p.kind));
  const standing = structural.filter(p => !failed.has(p.id));
  const upperRemaining = standing.filter(p =>
    p.level > 0 && p.kind !== "foundation"
  ).length;
  const baseRemaining = standing.filter(p =>
    p.kind === "foundation" ||
    (p.kind === "column" && p.level === 0)
  ).length;
  const remaining = standing.length;
  const phase: DemolitionProgress["phase"] =
    remaining === 0 ? "shell-cleared" :
    upperRemaining === 0 && remaining < structural.length
      ? "upper-cleared" :
    remaining === structural.length ? "intact" : "partial";
  return {
    total: structural.length,
    remaining,
    upperRemaining,
    baseRemaining,
    percent: structural.length
      ? Math.round((structural.length - remaining) / structural.length * 100)
      : 0,
    phase,
  };
}
