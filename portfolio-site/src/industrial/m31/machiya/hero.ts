import type { BuildingMaterial, BuildingPartSpec, PartShape, Vec3 } from "@/lib/destruction";
import type { FractureMaterial } from "../../m3/fracture/types";
import { MACHIYA } from "./config";

const CX = MACHIYA.hero.centerX;

export function createMachiyaHero(): BuildingPartSpec[] {
  const parts: BuildingPartSpec[] = [];
  let seq = 0;

  const add = (
    slug: string,
    kind: BuildingPartSpec["kind"],
    position: Vec3,
    scale: Vec3,
    color: string,
    material: BuildingMaterial,
    level: number,
    rotation: Vec3 = [0, 0, 0],
    shape: PartShape = "box",
    fragmentCount = 4,
  ) => {
    parts.push({
      id: `village-machiya-${slug}-${seq++}`,
      kind,
      shape,
      position: [CX + position[0], position[1], position[2]],
      scale,
      rotation,
      color,
      material,
      level,
      fragmentCount,
    });
  };

  const timber = MACHIYA.colors.timber;
  const warmWood = MACHIYA.colors.warmWood;
  const plaster = "#ded5c3";
  const plasterSide = "#d5cab6";
  const stone = "#8e887d";
  const roofTile = MACHIYA.colors.charcoalTile;
  const glassTint = "#dfd3ba";

  // Grounded stone plinth foundation
  add("foundation", "foundation", [0, 0.22, 0], [10.6, 0.44, 7.6], stone, "stone", 0, [0, 0, 0], "box", 6);

  // Two-storey timber post-and-beam frame (4 bays wide along X, front z=+3.48, rear z=-3.48)
  const postXs = [-5.0, -2.5, 0, 2.5, 5.0];
  for (const x of postXs) {
    // Ground floor posts
    add("col-g-f", "column", [x, 1.76, 3.48], [0.24, 2.66, 0.24], timber, "wood", 1, [0, 0, 0], "box", 3);
    add("col-g-r", "column", [x, 1.76, -3.48], [0.24, 2.66, 0.24], timber, "wood", 1, [0, 0, 0], "box", 3);
    // Upper floor posts
    add("col-u-f", "column", [x, 4.44, 3.48], [0.22, 2.48, 0.22], timber, "wood", 3, [0, 0, 0], "box", 3);
    add("col-u-r", "column", [x, 4.44, -3.48], [0.22, 2.48, 0.22], timber, "wood", 3, [0, 0, 0], "box", 3);
  }
  for (const x of [-5.0, 5.0]) {
    add("col-g-mid", "column", [x, 1.76, 0], [0.24, 2.66, 0.24], timber, "wood", 1, [0, 0, 0], "box", 3);
    add("col-u-mid", "column", [x, 4.44, 0], [0.22, 2.48, 0.22], timber, "wood", 3, [0, 0, 0], "box", 3);
  }
  // Interior spine columns
  for (const x of [-1.8, 1.8]) {
    add("col-int-g", "column", [x, 1.76, 0], [0.22, 2.66, 0.22], timber, "wood", 1, [0, 0, 0], "box", 3);
    add("col-int-u", "column", [x, 4.44, 0], [0.2, 2.48, 0.2], timber, "wood", 3, [0, 0, 0], "box", 3);
  }

  // Horizontal perimeter beams & second-storey floor slab
  add("beam-g-f", "beam", [0, 3.12, 3.48], [10.28, 0.24, 0.28], timber, "wood", 2, [0, 0, 0], "box", 4);
  add("beam-g-r", "beam", [0, 3.12, -3.48], [10.28, 0.24, 0.28], timber, "wood", 2, [0, 0, 0], "box", 4);
  add("slab-upper", "slab", [0, 3.12, 0], [9.84, 0.22, 6.72], "#99856d", "wood", 2, [0, 0, 0], "box", 5);
  add("beam-u-f", "beam", [0, 5.74, 3.48], [10.35, 0.24, 0.28], timber, "wood", 4, [0, 0, 0], "box", 4);
  add("beam-u-r", "beam", [0, 5.74, -3.48], [10.35, 0.24, 0.28], timber, "wood", 4, [0, 0, 0], "box", 4);
  add("slab-attic", "slab", [0, 5.72, 0], [9.84, 0.2, 6.72], "#8c7a64", "wood", 4, [0, 0, 0], "box", 5);

  // Ground-floor front storefront (koushi shoji windows + sliding timber door)
  const bayCenters = [-3.75, -1.25, 1.25, 3.75];
  for (const cx of bayCenters) {
    if (cx === -1.25) {
      add("door-front", "door", [cx, 1.62, 3.48], [1.42, 2.28, 0.12], warmWood, "wood", 1, [0, 0, 0], "box", 3);
      add("wall-gf-door-l", "wall", [cx - 0.98, 1.74, 3.48], [0.38, 2.6, 0.2], plaster, "wood", 1);
      add("wall-gf-door-r", "wall", [cx + 0.98, 1.74, 3.48], [0.38, 2.6, 0.2], plaster, "wood", 1);
      add("wall-gf-door-top", "wall", [cx, 2.9, 3.48], [1.5, 0.34, 0.2], plaster, "wood", 2);
    } else {
      add("wall-gf-sill", "wall", [cx, 0.78, 3.48], [2.26, 0.68, 0.2], plaster, "wood", 1);
      add("wall-gf-head", "wall", [cx, 2.86, 3.48], [2.26, 0.42, 0.2], plaster, "wood", 2);
      add("win-gf", "window", [cx, 1.88, 3.48], [2.18, 1.54, 0.08], glassTint, "glass", 1, [0, 0, 0], "glass", 5);
    }
    // Upper floor front shoji windows across all 4 bays
    add("wall-uf-sill", "wall", [cx, 3.56, 3.48], [2.26, 0.64, 0.2], plaster, "wood", 3);
    add("wall-uf-head", "wall", [cx, 5.44, 3.48], [2.26, 0.46, 0.2], plaster, "wood", 4);
    add("win-uf", "window", [cx, 4.54, 3.48], [2.18, 1.34, 0.08], glassTint, "glass", 3, [0, 0, 0], "glass", 5);

    // Rear wall panels
    add("wall-gr", "wall", [cx, 1.76, -3.48], [2.26, 2.62, 0.22], plasterSide, "wood", 1);
    add("wall-ur", "wall", [cx, 4.44, -3.48], [2.26, 2.44, 0.22], plasterSide, "wood", 3);
  }

  // Side elevations & gable triangles
  for (const side of [-1, 1]) {
    const x = side * 5.0;
    add("wall-gs-f", "wall", [x, 1.76, 1.74], [0.22, 2.62, 3.24], plasterSide, "wood", 1);
    add("wall-gs-r", "wall", [x, 1.76, -1.74], [0.22, 2.62, 3.24], plasterSide, "wood", 1);
    add("wall-us-f", "wall", [x, 4.44, 1.74], [0.22, 2.44, 3.24], plasterSide, "wood", 3);
    add("wall-us-r", "wall", [x, 4.44, -1.74], [0.22, 2.44, 3.24], plasterSide, "wood", 3);
    add("gable-low", "wall", [x, 6.26, 0], [0.22, 0.84, 5.3], plasterSide, "wood", 5);
    add("gable-top", "wall", [x, 7.04, 0], [0.22, 0.76, 2.6], plasterSide, "wood", 5);
  }

  // Storefront projecting hisashi eave (pent roof over ground floor)
  add("hisashi-eave", "roof", [0, 3.04, 4.18], [10.85, 0.16, 1.38], roofTile, "tile", 2, [0.24, 0, 0], "box", 5);

  // Main upper pitched kawara-tile gable roof + ridge beam
  add("ridge-beam", "beam", [0, 7.56, 0], [10.85, 0.24, 0.24], timber, "wood", 5, [0, 0, 0], "box", 4);
  add("roof-front", "roof", [0, 6.64, 2.02], [11.35, 0.24, 4.82], roofTile, "tile", 5, [0.44, 0, 0], "box", 6);
  add("roof-rear", "roof", [0, 6.64, -2.02], [11.35, 0.24, 4.82], roofTile, "tile", 5, [-0.44, 0, 0], "box", 6);

  return parts;
}

export function machiyaHeroMembers(parts: readonly BuildingPartSpec[]): BuildingPartSpec[] {
  return parts.filter((part) => part.id.startsWith("village-machiya-"));
}

export function machiyaFinish(part: BuildingPartSpec): FractureMaterial | undefined {
  if (part.kind === "wall" && part.material === "wood") return "plaster";
  if (part.kind === "roof") return "tile";
  if (part.kind === "foundation") return "stone";
  if (part.material === "glass") return "glass";
  if (part.material === "wood") return "wood";
  return undefined;
}
