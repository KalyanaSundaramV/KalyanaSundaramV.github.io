import type {
  BuildingMaterial,
  BuildingPartSpec,
  EnvironmentLayout,
  EnvironmentProp,
  EnvironmentSurface,
  PartShape,
  Vec3,
} from "@/lib/destruction";

const CX = 3.2;

/** Neoclassical limestone civic hall with grand columned portico and stepped plinth. */
export function createCivicBuilding(): BuildingPartSpec[] {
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
    shape: PartShape = "box",
    fragmentCount = 4,
  ) => {
    parts.push({
      id: `civic-${slug}-${seq++}`,
      kind,
      shape,
      position: [CX + position[0], position[1], position[2]],
      scale,
      rotation: [0, 0, 0],
      color,
      material,
      level,
      fragmentCount,
    });
  };

  const limestone = "#dfd7c6";
  const limestoneWarm = "#d5ccb9";
  const limestoneDark = "#c1b7a3";
  const stoneStep = "#cfc7b7";
  const glassTint = "#647f86";

  // Stepped podium foundation + monumental portico stairs
  add("foundation-main", "foundation", [0, 0.45, -0.3], [13.2, 0.9, 8.8], limestoneDark, "stone", 0, "box", 6);
  add("foundation-portico", "foundation", [0, 0.45, 4.75], [11.6, 0.9, 1.8], limestoneWarm, "stone", 0, "box", 5);
  add("step-1", "foundation", [0, 0.14, 6.45], [10.6, 0.28, 0.72], stoneStep, "stone", 0, "box", 4);
  add("step-2", "foundation", [0, 0.34, 5.95], [10.9, 0.42, 0.68], stoneStep, "stone", 0, "box", 4);
  add("step-3", "foundation", [0, 0.56, 5.52], [11.2, 0.52, 0.64], stoneStep, "stone", 0, "box", 4);

  // Six grand front portico limestone columns
  const porticoXs = [-4.6, -2.76, -0.92, 0.92, 2.76, 4.6];
  for (const x of porticoXs) {
    add("portico-col", "column", [x, 3.45, 5.05], [0.58, 5.1, 0.58], limestone, "stone", 2, "box", 4);
  }
  // Portico entablature beam + pediment
  add("entablature-front", "beam", [0, 6.26, 5.05], [11.4, 0.62, 1.08], limestoneWarm, "stone", 4, "box", 5);
  add("portico-tie-l", "beam", [-4.6, 6.26, 4.35], [0.68, 0.58, 1.5], limestoneWarm, "stone", 4, "box", 3);
  add("portico-tie-r", "beam", [4.6, 6.26, 4.35], [0.68, 0.58, 1.5], limestoneWarm, "stone", 4, "box", 3);
  add("pediment", "roof", [0, 7.45, 5.02], [11.65, 1.82, 0.72], limestone, "stone", 5, "pediment", 6);

  // Main civic hall perimeter pilasters & interior columns
  const hallXs = [-6.2, -3.1, 0, 3.1, 6.2];
  for (const x of hallXs) {
    add("col-front", "column", [x, 4.05, 3.68], [0.52, 6.3, 0.52], limestoneWarm, "stone", 2, "box", 4);
    add("col-rear", "column", [x, 4.05, -4.32], [0.52, 6.3, 0.52], limestoneWarm, "stone", 2, "box", 4);
  }
  for (const x of [-6.2, 6.2]) {
    add("col-side-m", "column", [x, 4.05, -0.32], [0.52, 6.3, 0.52], limestoneWarm, "stone", 2, "box", 4);
  }
  for (const x of [-2.4, 2.4]) {
    add("col-int", "column", [x, 4.05, -0.32], [0.46, 6.3, 0.46], limestoneDark, "concrete", 2, "box", 4);
  }

  // Front facade walls behind portico with central grand portal & flanking tall windows
  const frontBays = [-4.65, -1.55, 1.55, 4.65];
  for (const cx of frontBays) {
    add("wall-f-sill", "wall", [cx, 1.48, 3.68], [2.62, 1.18, 0.44], limestone, "stone", 1, "box", 4);
    add("wall-f-mid", "wall", [cx, 4.05, 3.68], [2.62, 1.04, 0.44], limestone, "stone", 2, "box", 4);
    add("wall-f-top", "wall", [cx, 6.45, 3.68], [2.62, 1.52, 0.44], limestoneWarm, "stone", 4, "box", 4);
    add("win-f-low", "window", [cx, 2.8, 3.7], [1.45, 1.55, 0.1], glassTint, "glass", 1, "glass", 5);
    add("win-f-up", "window", [cx, 5.15, 3.7], [1.45, 1.24, 0.1], glassTint, "glass", 3, "glass", 5);
    add("wall-f-jl", "wall", [cx - 1.02, 2.8, 3.68], [0.58, 1.56, 0.44], limestone, "stone", 1, "box", 3);
    add("wall-f-jr", "wall", [cx + 1.02, 2.8, 3.68], [0.58, 1.56, 0.44], limestone, "stone", 1, "box", 3);
    add("wall-f-ujl", "wall", [cx - 1.02, 5.15, 3.68], [0.58, 1.26, 0.44], limestone, "stone", 3, "box", 3);
    add("wall-f-ujr", "wall", [cx + 1.02, 5.15, 3.68], [0.58, 1.26, 0.44], limestone, "stone", 3, "box", 3);

    // Rear wall bays
    add("wall-r-low", "wall", [cx, 2.45, -4.32], [2.62, 3.12, 0.44], limestoneWarm, "stone", 1, "box", 4);
    add("wall-r-up", "wall", [cx, 5.6, -4.32], [2.62, 3.18, 0.44], limestoneWarm, "stone", 3, "box", 4);
  }
  add("main-door", "door", [0, 2.38, 3.74], [1.85, 2.95, 0.18], "#6b5442", "wood", 1, "box", 4);

  // Side walls with tall recessed windows
  for (const side of [-1, 1]) {
    const x = side * 6.2;
    for (const cz of [-2.32, 1.68]) {
      add("wall-s-low", "wall", [x, 1.55, cz], [0.44, 1.32, 3.5], limestoneWarm, "stone", 1, "box", 4);
      add("wall-s-mid", "wall", [x, 4.15, cz], [0.44, 0.96, 3.5], limestoneWarm, "stone", 2, "box", 4);
      add("wall-s-top", "wall", [x, 6.45, cz], [0.44, 1.52, 3.5], limestoneDark, "stone", 4, "box", 4);
      add("win-s-low", "window", [x + side * 0.02, 2.94, cz], [0.1, 1.55, 1.65], glassTint, "glass", 1, "glass", 5);
      add("win-s-up", "window", [x + side * 0.02, 5.18, cz], [0.1, 1.24, 1.65], glassTint, "glass", 3, "glass", 5);
      add("wall-s-jl", "wall", [x, 2.94, cz - 1.32], [0.44, 1.58, 0.86], limestoneWarm, "stone", 1, "box", 3);
      add("wall-s-jr", "wall", [x, 2.94, cz + 1.32], [0.44, 1.58, 0.86], limestoneWarm, "stone", 1, "box", 3);
      add("wall-s-ujl", "wall", [x, 5.18, cz - 1.32], [0.44, 1.28, 0.86], limestoneWarm, "stone", 3, "box", 3);
      add("wall-s-ujr", "wall", [x, 5.18, cz + 1.32], [0.44, 1.28, 0.86], limestoneWarm, "stone", 3, "box", 3);
    }
  }

  // Mezzanine floor slab, perimeter cornice beams, and flat stone roof deck (box shape for roof fracture)
  add("slab-mezz", "slab", [0, 4.05, -0.32], [11.9, 0.34, 7.5], "#b7afa0", "concrete", 2, "box", 6);
  add("entablature-cornice-f", "beam", [0, 7.36, 3.68], [13.15, 0.42, 0.66], limestone, "stone", 4, "box", 5);
  add("entablature-cornice-r", "beam", [0, 7.36, -4.32], [13.15, 0.42, 0.66], limestone, "stone", 4, "box", 5);
  add("roof-deck", "roof", [0, 7.72, -0.32], [13.2, 0.48, 8.65], "#a6977d", "stone", 5, "box", 7);
  add("parapet-f", "beam", [0, 8.18, 3.78], [12.9, 0.46, 0.34], limestoneWarm, "stone", 5, "box", 4);
  add("parapet-r", "beam", [0, 8.18, -4.42], [12.9, 0.46, 0.34], limestoneWarm, "stone", 5, "box", 4);

  return parts;
}

/** Formal European Civic Square layout matching v14-civic reference. */
export function createCivicEnvironment(): EnvironmentLayout {
  const surfaces: EnvironmentSurface[] = [
    { id: "civic-plaza-main", kind: "plaza", position: [3.2, 0.032, 1.2], scale: [30.5, 0.06, 22.4], rotation: 0, color: "#d5ccb9" },
    { id: "civic-road-south", kind: "road", position: [3.2, 0.028, 15.8], scale: [360, 0.055, 6.2], rotation: 0, color: "#767b7b" },
    { id: "civic-road-west", kind: "road", position: [-15.8, 0.03, 0.4], scale: [6.0, 0.055, 340], rotation: 0, color: "#767b7b" },
    { id: "civic-road-east", kind: "road", position: [22.2, 0.03, 0.4], scale: [6.0, 0.055, 340], rotation: 0, color: "#767b7b" },
    { id: "civic-road-north", kind: "road", position: [3.2, 0.028, -14.2], scale: [360, 0.055, 5.6], rotation: 0, color: "#767b7b" },
  ];

  const props: EnvironmentProp[] = [];
  let idx = 0;
  const addProp = (input: Omit<EnvironmentProp, "id" | "delay" | "rotation"> & { rotation?: number; delay?: number }) => {
    props.push({
      ...input,
      id: `civic-prop-${idx++}`,
      rotation: input.rotation ?? 0,
      delay: input.delay ?? idx * 0.03,
    });
  };

  // West plaza fountain
  addProp({ kind: "fountain", position: [-8.4, 0.35, 4.2], scale: [4.2, 2.4, 4.2], color: "#8cb6b9" });

  // Formal avenue trees in stone planters framing the civic hall
  const treeCoords: Array<[number, number]> = [
    [-10.2, -3.2], [-10.2, 9.6],
    [16.2, -3.2], [16.2, 2.6], [16.2, 9.6],
  ];
  for (const [tx, tz] of treeCoords) {
    addProp({ kind: "tree", position: [tx, 0, tz], scale: [2.2, 3.6, 2.2], color: "#7c9656" });
  }

  // Plaza street lamps
  const lampCoords: Array<[number, number]> = [
    [-7.6, -1.5], [-7.6, 10.6], [14.2, -1.5], [14.2, 10.6], [-2.5, 11.4], [9.2, 11.4],
  ];
  for (const [lx, lz] of lampCoords) {
    addProp({ kind: "lamp", position: [lx, 0, lz], scale: [0.36, 4.0, 0.36], color: "#474d4f" });
  }

  // Plaza benches
  const benchSpecs: Array<[number, number, number]> = [
    [-7.2, 8.2, 0], [13.2, 1.2, -Math.PI / 2], [13.2, 4.8, -Math.PI / 2], [13.2, 8.4, -Math.PI / 2],
  ];
  for (const [bx, bz, rot] of benchSpecs) {
    addProp({ kind: "bench", position: [bx, 0.35, bz], scale: [1.55, 0.8, 0.55], rotation: rot, color: "#9c734e" });
  }

  // Bollards along front avenue kerb
  for (const x of [-9.5, -5.8, -2.0, 2.0, 5.8, 9.5, 13.5]) {
    addProp({ kind: "bollard", position: [x, 0, 12.1], scale: [0.24, 0.85, 0.24], color: "#4c5355" });
  }

  // Surrounding neoclassical district buildings around the square & outer avenues
  const buildings: Array<[number, number, number, number, number, number]> = [
    // North backdrop row
    [-24.2, -21.4, 9.0, 8.2, 6.8, 0],
    [-11.8, -21.2, 8.2, 7.6, 6.2, 0],
    [-2.4, -21.5, 8.6, 8.4, 6.4, 0],
    [7.4, -21.2, 8.8, 7.8, 6.2, 0],
    [16.8, -21.4, 8.4, 8.2, 6.2, 0],
    [30.2, -21.4, 9.2, 8.6, 6.8, 0],
    // West avenue flank (inner & second street row)
    [-24.2, -9.0, 7.8, 7.4, 6.4, Math.PI / 2],
    [-24.4, 1.8, 8.4, 8.0, 6.4, Math.PI / 2],
    [-24.2, 11.4, 7.6, 6.8, 6.2, Math.PI / 2],
    [-34.6, -8.6, 8.6, 8.0, 6.8, Math.PI / 2],
    [-34.8, 2.2, 8.8, 8.8, 6.8, Math.PI / 2],
    [-34.6, 12.2, 8.2, 7.4, 6.4, Math.PI / 2],
    // East avenue flank (inner & second street row)
    [30.2, -8.8, 8.2, 7.8, 6.4, -Math.PI / 2],
    [30.4, 2.2, 8.6, 8.2, 6.4, -Math.PI / 2],
    [30.2, 12.0, 7.8, 7.2, 6.2, -Math.PI / 2],
    [40.6, -8.6, 8.8, 8.4, 6.8, -Math.PI / 2],
    [40.8, 2.4, 8.6, 8.8, 6.8, -Math.PI / 2],
    [40.6, 12.4, 8.4, 7.6, 6.4, -Math.PI / 2],
    // South foreground buildings framing the avenue + corners
    [-24.2, 23.6, 9.2, 7.6, 7.0, Math.PI],
    [-8.8, 23.6, 10.2, 6.8, 7.2, Math.PI],
    [2.6, 23.8, 10.6, 7.2, 7.2, Math.PI],
    [14.2, 23.6, 10.2, 6.8, 7.2, Math.PI],
    [30.2, 23.6, 9.4, 7.8, 7.0, Math.PI],
  ];
  buildings.forEach(([x, z, w, h, d, rot], i) => {
    addProp({
      kind: "building",
      position: [x, h / 2, z],
      scale: [w, h, d],
      rotation: rot,
      color: i % 3 === 0 ? "#e2d4be" : i % 3 === 1 ? "#d8c6b0" : "#e6dac8",
      style: "civic",
    });
  });

  // Pedestrians strolling the square
  const walkerSpots: Array<[number, number, "x" | "z", number]> = [
    [-4.8, 9.6, "x", 4.2], [7.8, 9.8, "x", 4.4], [-9.2, 0.8, "z", 3.6],
    [12.0, 0.4, "z", 4.0], [1.6, 10.4, "x", 5.0], [-1.8, -7.2, "x", 4.6],
    [8.6, -7.0, "x", 4.2], [-10.8, 6.2, "z", 3.2], [15.0, 6.8, "z", 3.4],
  ];
  walkerSpots.forEach(([x, z, axis, dist], i) => {
    addProp({
      kind: "pedestrian",
      position: [x, 0, z],
      scale: [1, 1, 1],
      color: ["#586b7a", "#996656", "#747f5d", "#635c74"][i % 4],
      path: { axis, distance: dist, speed: 0.28 + (i % 3) * 0.04, direction: i % 2 === 0 ? 1 : -1 },
    });
  });

  // Moving vehicles along south & flanking avenues
  for (let i = 0; i < 4; i++) {
    addProp({
      kind: "vehicle",
      position: [3.2, 0.4, 15.8],
      scale: [1.85, 0.8, 0.98],
      color: ["#5b7080", "#8d5a4e", "#c99a4d", "#687867"][i],
      path: { axis: "x", distance: 26, speed: 0.68 + i * 0.05, direction: i % 2 === 0 ? 1 : -1 },
    });
  }
  for (const [vx, dir] of [[-15.8, 1], [22.2, -1]] as const) {
    addProp({
      kind: "vehicle",
      position: [vx, 0.4, 0.4],
      scale: [1.82, 0.78, 0.96],
      color: dir > 0 ? "#667985" : "#9c6753",
      path: { axis: "z", distance: 19, speed: 0.65, direction: dir },
    });
  }

  return { surfaces, props, overviewDistance: 58 };
}
