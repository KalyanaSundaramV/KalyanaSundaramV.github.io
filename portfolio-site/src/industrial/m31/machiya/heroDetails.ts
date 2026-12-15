import type { BuildingPartSpec } from "@/lib/destruction";
import type { BoxInstance, MachiyaQuality } from "./config";

export type AccentMaterial =
  | "timber"
  | "wood"
  | "roofEdge"
  | "roof"
  | "red"
  | "paper"
  | "lantern";

export type MachiyaAccent = BoxInstance & {
  readonly material: AccentMaterial;
  readonly ownerId: string;
};

/** Owner-bound architectural accents for the hero machiya; remove immediately on owner damage. */
export function heroOwnedAccents(
  parts: readonly BuildingPartSpec[],
  fractures: Readonly<Record<string, unknown>>,
  revisions: Readonly<Record<string, number>>,
  quality: MachiyaQuality,
): MachiyaAccent[] {
  const out: MachiyaAccent[] = [];
  const intact = (p: BuildingPartSpec) =>
    !fractures[p.id] && (revisions[p.id] ?? 0) === 0;

  for (const part of parts) {
    if (!intact(part)) continue;
    const [x, y, z] = part.position;
    const [w, h, d] = part.scale;

    if (part.kind === "window" && z > 2.8) {
      // Shoji lattice mullions and warm paper backing
      const front = z + d / 2 + 0.028;
      const cols = quality === "low" ? 3 : 5;
      for (let i = 0; i <= cols; i++) {
        out.push({
          ownerId: part.id,
          material: "timber",
          position: [x - w / 2 + (w * i) / cols, y, front],
          scale: [0.032, h, 0.032],
        });
      }
      for (let j = 0; j <= 3; j++) {
        out.push({
          ownerId: part.id,
          material: "timber",
          position: [x, y - h / 2 + (h * j) / 3, front],
          scale: [w, 0.03, 0.032],
        });
      }
      out.push({
        ownerId: part.id,
        material: "paper",
        position: [x, y, z + d / 2 + 0.008],
        scale: [w * 0.96, h * 0.94, 0.014],
      });
      // Upper balcony wooden rail on central bays
      if (part.level >= 3 && Math.abs(x - 3.2) < 2.2) {
        const railZ = front + 0.22;
        out.push({
          ownerId: part.id,
          material: "wood",
          position: [x, y - h / 2 + 0.34, railZ],
          scale: [w * 1.04, 0.06, 0.06],
        });
        out.push({
          ownerId: part.id,
          material: "wood",
          position: [x, y - h / 2 + 0.06, railZ],
          scale: [w * 1.04, 0.05, 0.06],
        });
        for (let b = 0; b <= 4; b++) {
          out.push({
            ownerId: part.id,
            material: "wood",
            position: [x - w / 2 + (w * b) / 4, y - h / 2 + 0.2, railZ],
            scale: [0.045, 0.32, 0.045],
          });
        }
      }
    } else if (part.kind === "door") {
      const front = z + d / 2 + 0.03;
      // Vertical cedar slats on sliding entry door + noren curtain lintel
      for (let i = 1; i < 6; i++) {
        out.push({
          ownerId: part.id,
          material: "timber",
          position: [x - w / 2 + (w * i) / 6, y, front],
          scale: [0.032, h * 0.94, 0.026],
        });
      }
      out.push({
        ownerId: part.id,
        material: "red",
        position: [x, y + h / 2 - 0.18, front + 0.06],
        scale: [w * 0.96, 0.32, 0.035],
      });
      out.push({
        ownerId: part.id,
        material: "lantern",
        position: [x + w * 0.56, y + h * 0.26, front + 0.14],
        scale: [0.22, 0.32, 0.22],
      });
    } else if (part.kind === "roof") {
      // Standing kawara tile ribs along pitched roof slopes
      const pitch = part.rotation[0];
      const ribCount = quality === "low" ? 10 : quality === "medium" ? 16 : 22;
      const cosP = Math.cos(pitch);
      const sinP = Math.sin(pitch);
      const liftY = (h / 2 + 0.035) * cosP;
      const liftZ = (h / 2 + 0.035) * sinP;
      for (let i = 0; i < ribCount; i++) {
        const rx = x - w / 2 + ((i + 0.5) * w) / ribCount;
        out.push({
          ownerId: part.id,
          material: i % 2 === 0 ? "roofEdge" : "roof",
          position: [rx, y + liftY, z + liftZ],
          scale: [0.08, 0.06, d * 0.98],
          pitch,
        });
      }
    } else if (part.id.includes("ridge-beam")) {
      out.push({
        ownerId: part.id,
        material: "roofEdge",
        position: [x, y + 0.18, z],
        scale: [w * 1.03, 0.16, 0.34],
      });
    }
  }

  return out;
}
