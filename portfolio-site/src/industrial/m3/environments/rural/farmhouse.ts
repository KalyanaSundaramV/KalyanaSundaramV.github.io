import type { BuildingMaterial, BuildingPartSpec, PartShape, Vec3 } from "@/lib/destruction";

const CX = 3.2;

export function createRuralFarmhouse(): BuildingPartSpec[] {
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
      id: `homestead-v14-${slug}-${seq++}`,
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

  const timber = "#684f3a";
  const beamDark = "#5a4432";
  const plasterFront = "#e6decb";
  const plasterSide = "#ddd3be";
  const plasterBack = "#e2d9c6";
  const stonePlinth = "#9b9180";
  const porchDeck = "#9b7857";
  const roofTerracotta = "#a5694b";
  const roofDark = "#8c573d";
  const glassTint = "#759296";

  // Grounded stone foundation plinth + front porch deck & steps
  add("foundation-main", "foundation", [0, 0.28, -0.1], [10.4, 0.56, 6.6], stonePlinth, "stone", 0, [0, 0, 0], "box", 6);
  add("porch-deck", "foundation", [0, 0.24, 3.82], [9.6, 0.48, 1.48], porchDeck, "wood", 0, [0, 0, 0], "box", 5);
  add("porch-step-top", "detail", [-1.25, 0.22, 4.78], [2.15, 0.22, 0.48], stonePlinth, "stone", 0, [0, 0, 0], "box", 3);
  add("porch-step-bot", "detail", [-1.25, 0.08, 5.14], [2.25, 0.16, 0.44], "#a99f8d", "stone", 0, [0, 0, 0], "box", 3);

  // Structural ground timber posts (front, rear, and interior spine)
  const postXs = [-5.0, -2.5, 0, 2.5, 5.0];
  for (const x of postXs) {
    add("col-front", "column", [x, 1.98, 3.04], [0.24, 2.86, 0.24], timber, "wood", 1, [0, 0, 0], "box", 3);
    add("col-rear", "column", [x, 1.98, -3.24], [0.24, 2.86, 0.24], timber, "wood", 1, [0, 0, 0], "box", 3);
  }
  for (const x of [-5.0, 5.0]) {
    add("col-mid-side", "column", [x, 1.98, -0.1], [0.24, 2.86, 0.24], timber, "wood", 1, [0, 0, 0], "box", 3);
  }
  // Porch timber columns resting on porch deck
  for (const x of [-4.5, -2.15, 0.2, 2.5, 4.5]) {
    add("porch-col", "column", [x, 1.66, 4.38], [0.19, 2.36, 0.19], timber, "wood", 1, [0, 0, 0], "box", 3);
  }
  add("porch-beam", "beam", [0, 2.88, 4.38], [9.45, 0.2, 0.22], beamDark, "wood", 2, [0, 0, 0], "box", 4);
  add("porch-roof", "roof", [0, 3.08, 3.84], [9.85, 0.16, 1.72], roofDark, "tile", 2, [0.2, 0, 0], "box", 5);

  // Front facade wall bays with recessed doorway (bay -1) and three shuttered windows
  // Bay 0: [-5.0, -2.5] -> center -3.75 (window)
  // Bay 1: [-2.5, 0.0] -> center -1.25 (door)
  // Bay 2: [0.0, 2.5] -> center 1.25 (window)
  // Bay 3: [2.5, 5.0] -> center 3.75 (window)
  const frontBays: Array<{ cx: number; kind: "window" | "door" }> = [
    { cx: -3.75, kind: "window" },
    { cx: -1.25, kind: "door" },
    { cx: 1.25, kind: "window" },
    { cx: 3.75, kind: "window" },
  ];
  for (const bay of frontBays) {
    if (bay.kind === "door") {
      add("wall-front-door-l", "wall", [bay.cx - 0.85, 1.98, 3.04], [0.62, 2.84, 0.22], plasterFront, "wood", 1);
      add("wall-front-door-r", "wall", [bay.cx + 0.85, 1.98, 3.04], [0.62, 2.84, 0.22], plasterFront, "wood", 1);
      add("wall-front-door-head", "wall", [bay.cx, 3.08, 3.04], [1.14, 0.64, 0.22], plasterFront, "wood", 2);
      add("front-door", "door", [bay.cx, 1.66, 3.06], [1.06, 2.16, 0.12], "#465a44", "wood", 1, [0, 0, 0], "box", 3);
    } else {
      add("wall-front-sill", "wall", [bay.cx, 0.96, 3.04], [2.26, 0.8, 0.22], plasterFront, "wood", 1);
      add("wall-front-head", "wall", [bay.cx, 3.04, 3.04], [2.26, 0.72, 0.22], plasterFront, "wood", 2);
      add("wall-front-jamb-l", "wall", [bay.cx - 0.82, 2.02, 3.04], [0.62, 1.32, 0.22], plasterFront, "wood", 1);
      add("wall-front-jamb-r", "wall", [bay.cx + 0.82, 2.02, 3.04], [0.62, 1.32, 0.22], plasterFront, "wood", 1);
      add("win-front", "window", [bay.cx, 2.02, 3.06], [1.04, 1.24, 0.08], glassTint, "glass", 2, [0, 0, 0], "glass", 5);
    }
  }

  // Rear facade wall bays with two windows
  for (const cx of [-3.75, -1.25, 1.25, 3.75]) {
    const hasWindow = Math.abs(cx) > 2.0;
    if (hasWindow) {
      add("wall-rear-sill", "wall", [cx, 0.96, -3.24], [2.26, 0.8, 0.22], plasterBack, "wood", 1);
      add("wall-rear-head", "wall", [cx, 3.04, -3.24], [2.26, 0.72, 0.22], plasterBack, "wood", 2);
      add("wall-rear-jamb-l", "wall", [cx - 0.82, 2.02, -3.24], [0.62, 1.32, 0.22], plasterBack, "wood", 1);
      add("wall-rear-jamb-r", "wall", [cx + 0.82, 2.02, -3.24], [0.62, 1.32, 0.22], plasterBack, "wood", 1);
      add("win-rear", "window", [cx, 2.02, -3.26], [1.04, 1.24, 0.08], glassTint, "glass", 2, [0, 0, 0], "glass", 5);
    } else {
      add("wall-rear-solid", "wall", [cx, 1.98, -3.24], [2.26, 2.84, 0.22], plasterBack, "wood", 1);
    }
  }

  // Side walls (left x=-5.0, right x=+5.0)
  for (const side of [-1, 1]) {
    const x = side * 5.0;
    add("wall-side-f", "wall", [x, 1.98, 1.48], [0.22, 2.84, 2.9], plasterSide, "wood", 1);
    add("wall-side-b", "wall", [x, 1.98, -1.68], [0.22, 2.84, 2.9], plasterSide, "wood", 1);
    // Stepped gable infill triangles under pitched roof
    add("gable-low", "wall", [x, 3.98, -0.1], [0.22, 0.86, 5.1], plasterSide, "wood", 3);
    add("gable-mid", "wall", [x, 4.74, -0.1], [0.22, 0.72, 3.3], plasterSide, "wood", 3);
    add("gable-top", "wall", [x, 5.36, -0.1], [0.22, 0.56, 1.5], plasterSide, "wood", 4);
  }

  // Interior partition & floor/attic beams + attic slab
  add("interior-col-l", "column", [-1.6, 1.98, -0.1], [0.22, 2.86, 0.22], timber, "wood", 1, [0, 0, 0], "box", 3);
  add("interior-col-r", "column", [1.8, 1.98, -0.1], [0.22, 2.86, 0.22], timber, "wood", 1, [0, 0, 0], "box", 3);
  add("plate-front", "beam", [0, 3.46, 3.04], [10.28, 0.24, 0.26], beamDark, "wood", 2, [0, 0, 0], "box", 4);
  add("plate-rear", "beam", [0, 3.46, -3.24], [10.28, 0.24, 0.26], beamDark, "wood", 2, [0, 0, 0], "box", 4);
  add("attic-slab", "slab", [0, 3.52, -0.1], [9.84, 0.22, 6.08], "#8f7a60", "wood", 3, [0, 0, 0], "box", 5);
  add("ridge-beam", "beam", [0, 5.72, -0.1], [10.45, 0.24, 0.24], beamDark, "wood", 4, [0, 0, 0], "box", 4);

  // Two pitched box roof slopes (box shape so roofFracture works cleanly)
  add("roof-front", "roof", [0, 4.62, 1.66], [10.85, 0.24, 4.18], roofTerracotta, "tile", 4, [0.56, 0, 0], "box", 6);
  add("roof-rear", "roof", [0, 4.62, -1.86], [10.85, 0.24, 4.18], roofTerracotta, "tile", 4, [-0.56, 0, 0], "box", 6);

  // Brick chimney on rear right roof slope
  add("chimney", "detail", [3.65, 5.42, -1.55], [0.84, 2.25, 0.84], "#9d6249", "brick", 5, [0, 0, 0], "box", 4);
  add("chimney-cap", "detail", [3.65, 6.6, -1.55], [1.02, 0.16, 1.02], "#877c70", "stone", 5, [0, 0, 0], "box", 2);

  return parts;
}
