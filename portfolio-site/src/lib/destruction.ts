import { createRuralFarmhouse } from "../industrial/m3/environments/rural/farmhouse";
import { createMachiyaHero } from "../industrial/m31/machiya/hero";
import { createCivicBuilding, createCivicEnvironment } from "../industrial/m3/environments/civic/content";
import { createMetroHero } from "../industrial/m3/environments/metro/hero";
import { metroDistrictLayout } from "../industrial/m3/environments/metro/district";
export type SceneId =
  "homestead" | "village" | "industrial" | "civic" | "metro";

export type ToolId =
  "hammer" | "wrecking-ball" | "dynamite" | "crusher" | "plasma";

export type Vec3 = [number, number, number];

export type PartShape =
  "box" | "cylinder" | "roof" | "glass" | "sphere" | "pediment";

export type BuildingMaterial =
  "wood" | "brick" | "concrete" | "glass" | "steel" | "stone" | "tile";

export type BuildingPartSpec = {
  id: string;
  kind:
    | "foundation"
    | "wall"
    | "window"
    | "door"
    | "column"
    | "beam"
    | "roof"
    | "slab"
    | "detail";
  shape: PartShape;
  position: Vec3;
  scale: Vec3;
  rotation: Vec3;
  color: string;
  material: BuildingMaterial;
  level: number;
  fragmentCount: number;
};

export type MovingPath = {
  axis: "x" | "z";
  distance: number;
  speed: number;
  direction: 1 | -1;
};

export type DebrisHazard = {
  id: string;
  x: number;
  z: number;
  radius: number;
};

export type GroundPosition = {
  x: number;
  z: number;
};

export function steerAroundDebris(
  position: GroundPosition,
  hazards: Iterable<DebrisHazard>,
  pathAxis: MovingPath["axis"] | undefined,
  sideSeed: number,
  actorRadius = 0.3,
): GroundPosition {
  const result = { ...position };
  const preferredSide = sideSeed >= 0.5 ? 1 : -1;

  for (const hazard of hazards) {
    const clearance = Math.max(0.2, hazard.radius) + actorRadius;
    let dx = result.x - hazard.x;
    let dz = result.z - hazard.z;

    if (pathAxis) {
      const longitudinal = pathAxis === "x" ? dx : dz;
      const lateral = pathAxis === "x" ? dz : dx;
      const approach = clearance + 1.35;
      if (
        Math.abs(longitudinal) < approach &&
        Math.abs(lateral) < clearance + 0.6
      ) {
        const influence = 1 - Math.abs(longitudinal) / approach;
        const detour = Math.sin((influence * Math.PI) / 2) * (clearance + 0.18);
        const side =
          Math.abs(lateral) > 0.08 ? Math.sign(lateral) : preferredSide;
        if (Math.abs(lateral) < detour) {
          if (pathAxis === "x") result.z = hazard.z + side * detour;
          else result.x = hazard.x + side * detour;
        }
      }
    }

    dx = result.x - hazard.x;
    dz = result.z - hazard.z;
    const distance = Math.hypot(dx, dz);
    if (distance >= clearance) continue;

    if (distance > 0.001) {
      result.x = hazard.x + (dx / distance) * clearance;
      result.z = hazard.z + (dz / distance) * clearance;
    } else if (pathAxis === "x") {
      result.z = hazard.z + preferredSide * clearance;
    } else {
      result.x = hazard.x + preferredSide * clearance;
    }
  }

  return result;
}

/**
 * True when stepping from `from` to `to` pushes an actor into an obstacle
 * ahead of it, so it should wait instead. The actor reaches `halfLength`
 * forward and `halfWidth` sideways, so a car stops for rubble in its own lane
 * only. Moving away is always allowed, so an actor caught by fresh debris can
 * still leave.
 */
export function blockedAhead(
  from: GroundPosition,
  to: GroundPosition,
  obstacles: Iterable<DebrisHazard>,
  halfLength: number,
  halfWidth = halfLength,
): boolean {
  const length = Math.hypot(to.x - from.x, to.z - from.z);
  if (length < 1e-6) return false;
  const forwardX = (to.x - from.x) / length;
  const forwardZ = (to.z - from.z) / length;
  for (const obstacle of obstacles) {
    const x = obstacle.x - to.x;
    const z = obstacle.z - to.z;
    const ahead = x * forwardX + z * forwardZ;
    const side = Math.abs(x * forwardZ - z * forwardX);
    if (
      ahead > 0 &&
      Math.hypot(ahead, side) < obstacle.radius + halfLength - 0.02 &&
      side < obstacle.radius + halfWidth - 0.02
    ) {
      return true;
    }
  }
  return false;
}

export type EnvironmentProp = {
  id: string;
  kind:
    | "building"
    | "tree"
    | "lamp"
    | "field"
    | "vehicle"
    | "pedestrian"
    | "animal"
    | "market"
    | "tank"
    | "stack"
    | "fence"
    | "bench"
    | "fountain"
    | "train"
    | "crate"
    | "utility-pole"
    | "mountain"
    | "fire-escape"
    | "bollard";
  position: Vec3;
  scale: Vec3;
  rotation: number;
  color: string;
  delay: number;
  path?: MovingPath;
  style?: "farm" | "machiya" | "industrial" | "civic" | "metro";
  roadAccess?: {
    surfaceId: string;
    facing: "north" | "east" | "south" | "west";
  };
};

export type EnvironmentSurface = {
  id: string;
  kind: "road" | "rail" | "water" | "plaza" | "path";
  position: Vec3;
  scale: Vec3;
  rotation: number;
  color: string;
};

export type EnvironmentLayout = {
  surfaces: EnvironmentSurface[];
  props: EnvironmentProp[];
  overviewDistance: number;
};

export type ScenePreset = {
  id: SceneId;
  label: string;
  structure: string;
  environment: string;
  description: string;
  defaultTool: ToolId;
  seed: number;
  sky: string;
  ground: string;
  accent: string;
};

export const scenePresets: ScenePreset[] = [
  {
    id: "homestead",
    label: "Rural homestead",
    structure: "Timber gabled farmhouse",
    environment: "Barns, fields, fences, livestock, and gravel lanes",
    description: "A weathered timber homestead set inside working farmland.",
    defaultTool: "hammer",
    seed: 1103,
    sky: "#dce8ee",
    ground: "#a3ad82",
    accent: "#8c9b67",
  },
  {
    id: "village",
    label: "Machiya village",
    structure: "Timber machiya house",
    environment: "Tiled roofs, narrow lanes, poles, trees, and foothills",
    description:
      "A compact timber village framed by tiled roofs and mountains.",
    defaultTool: "crusher",
    seed: 2207,
    sky: "#eef2e8",
    ground: "#b4c19a",
    accent: "#c4834d",
  },
  {
    id: "industrial",
    label: "Industrial block",
    structure: "Converted brick warehouse and corner storefront",
    environment: "Roadside warehouses, footpaths, fire escapes, rail and traffic",
    description: "A cinematic mixed-use industrial street around a destructible orange-accented warehouse.",
    defaultTool: "wrecking-ball",
    seed: 3301,
    sky: "#b6c4c9",
    ground: "#929d99",
    accent: "#d96a1f",
  },
  {
    id: "civic",
    label: "Civic square",
    structure: "Neoclassical limestone civic hall",
    environment: "Stone plaza, formal avenues, lamps, and civic buildings",
    description:
      "A formal civic hall with masonry mass and a columned portico.",
    defaultTool: "dynamite",
    seed: 4409,
    sky: "#ede9e3",
    ground: "#c6c2b7",
    accent: "#bd714f",
  },
  {
    id: "metro",
    label: "Metro core",
    structure: "Setback glass office tower",
    environment: "Paved plazas, organized traffic, transit, and glass towers",
    description: "A bright commercial core built around a curtain-wall tower.",
    defaultTool: "plasma",
    seed: 5501,
    sky: "#dfe7ea",
    ground: "#aab5b8",
    accent: "#4b91a4",
  },
];

const BUILDING_X = 3.2;

const seeded = (seed: number) => {
  let state = seed >>> 0;
  return () => {
    state = (state * 1664525 + 1013904223) >>> 0;
    return state / 4294967296;
  };
};

type PartInput = Omit<
  BuildingPartSpec,
  "id" | "position" | "rotation" | "material"
> & {
  position: Vec3;
  rotation?: Vec3;
  material?: BuildingMaterial;
};

const defaultMaterial = (
  scene: ScenePreset,
  input: PartInput,
): BuildingMaterial => {
  if (input.shape === "glass" || input.kind === "window") return "glass";
  if (input.kind === "foundation" || input.kind === "slab") return "concrete";
  if (input.kind === "roof") {
    return scene.id === "homestead" || scene.id === "village"
      ? "tile"
      : scene.id === "industrial"
        ? "steel"
        : "stone";
  }
  if (scene.id === "homestead" || scene.id === "village") return "wood";
  if (scene.id === "industrial" || scene.id === "civic") return "brick";
  return input.kind === "column" || input.kind === "beam"
    ? "steel"
    : "concrete";
};

const part = (
  parts: BuildingPartSpec[],
  scene: ScenePreset,
  input: PartInput,
) => {
  parts.push({
    ...input,
    id: `${scene.id}-part-${parts.length}`,
    material: input.material ?? defaultMaterial(scene, input),
    position: [
      input.position[0] + BUILDING_X,
      input.position[1],
      input.position[2],
    ],
    rotation: input.rotation ?? [0, 0, 0],
  });
};

const wall = (
  parts: BuildingPartSpec[],
  scene: ScenePreset,
  position: Vec3,
  scale: Vec3,
  level: number,
  color = "#dedfdc",
  material?: BuildingMaterial,
) =>
  part(parts, scene, {
    kind: "wall",
    shape: "box",
    position,
    scale,
    color,
    material,
    level,
    fragmentCount: 4,
  });

const beam = (
  parts: BuildingPartSpec[],
  scene: ScenePreset,
  position: Vec3,
  scale: Vec3,
  level: number,
  color = "#687174",
  material?: BuildingMaterial,
) =>
  part(parts, scene, {
    kind: "beam",
    shape: "box",
    position,
    scale,
    color,
    material,
    level,
    fragmentCount: 3,
  });

const pane = (
  parts: BuildingPartSpec[],
  scene: ScenePreset,
  position: Vec3,
  scale: Vec3,
  level: number,
  rotation?: Vec3,
) =>
  part(parts, scene, {
    kind: "window",
    shape: "glass",
    position,
    scale,
    rotation,
    color: "#7395a0",
    material: "glass",
    level,
    fragmentCount: 6,
  });

function farmhouse(scene: ScenePreset) {
  const parts: BuildingPartSpec[] = [];
  part(parts, scene, {
    kind: "foundation",
    shape: "box",
    position: [0, 0.24, 0],
    scale: [7.8, 0.48, 5.6],
    color: "#8f8a80",
    material: "stone",
    level: 0,
    fragmentCount: 5,
  });

  [-2.85, -1.42, 0, 1.42, 2.85].forEach((x) => {
    const doorway = Math.abs(x) < 0.1;
    if (!doorway)
      wall(
        parts,
        scene,
        [x, 1.15, 2.52],
        [1.24, 1.72, 0.24],
        1,
        "#b5aea1",
        "wood",
      );
    wall(
      parts,
      scene,
      [x, 2.55, 2.52],
      [1.24, 0.92, 0.24],
      2,
      "#b5aea1",
      "wood",
    );
    wall(
      parts,
      scene,
      [x, 1.2, -2.52],
      [1.24, 1.8, 0.24],
      1,
      "#a9a397",
      "wood",
    );
    wall(
      parts,
      scene,
      [x, 2.58, -2.52],
      [1.24, 0.86, 0.24],
      2,
      "#a9a397",
      "wood",
    );
  });

  [-3.48, 3.48].forEach((x) => {
    [-1.65, -0.5, 0.65, 1.8].forEach((z) =>
      wall(parts, scene, [x, 1.72, z], [0.24, 2.9, 0.92], 1, "#afa89c", "wood"),
    );
  });

  [-2.05, 2.05].forEach((x) => {
    pane(parts, scene, [x, 1.72, 2.66], [0.84, 1.02, 0.07], 1);
    pane(parts, scene, [x, 1.72, -2.66], [0.84, 1.02, 0.07], 1);
  });
  part(parts, scene, {
    kind: "door",
    shape: "box",
    position: [0, 1.25, 2.67],
    scale: [0.94, 2.05, 0.12],
    color: "#584a3f",
    material: "wood",
    level: 1,
    fragmentCount: 3,
  });

  [-1.45, 0, 1.45].forEach((z) =>
    beam(parts, scene, [0, 3.2, z], [7.25, 0.38, 0.3], 3, "#6c6054", "wood"),
  );

  [-1.28, 1.28].forEach((z, index) =>
    part(parts, scene, {
      kind: "roof",
      shape: "roof",
      position: [0, 3.82, z],
      scale: [8.15, 0.24, 3.2],
      rotation: [index === 0 ? -0.6 : 0.6, 0, 0],
      color: "#5c6261",
      material: "steel",
      level: 3,
      fragmentCount: 6,
    }),
  );

  [-0.78, 0.78].forEach((x, index) =>
    part(parts, scene, {
      kind: "roof",
      shape: "roof",
      position: [-1.45 + x, 4.05, 2.64],
      scale: [2.15, 0.2, 2.8],
      rotation: [0, 0, index === 0 ? 0.68 : -0.68],
      color: "#51595a",
      material: "steel",
      level: 4,
      fragmentCount: 4,
    }),
  );

  part(parts, scene, {
    kind: "detail",
    shape: "box",
    position: [2.15, 4.35, -0.65],
    scale: [0.64, 2.1, 0.64],
    color: "#81654f",
    material: "brick",
    level: 4,
    fragmentCount: 3,
  });

  [-2.85, 2.85].forEach((x) =>
    part(parts, scene, {
      kind: "column",
      shape: "cylinder",
      position: [x, 1.42, 3.35],
      scale: [0.2, 2.45, 0.2],
      color: "#d7d0c4",
      material: "wood",
      level: 1,
      fragmentCount: 3,
    }),
  );
  beam(parts, scene, [0, 2.68, 3.35], [6.2, 0.22, 0.32], 2, "#d7d0c4", "wood");
  part(parts, scene, {
    kind: "slab",
    shape: "box",
    position: [0, 0.52, 3.3],
    scale: [6.7, 0.18, 1.25],
    color: "#756754",
    material: "wood",
    level: 0,
    fragmentCount: 5,
  });

  [0.88, 1.24, 1.6, 1.96, 2.32, 2.68].forEach((y) => {
    part(parts, scene, {
      kind: "detail",
      shape: "box",
      position: [0, y, 2.69],
      scale: [7.05, 0.075, 0.055],
      color: "#887d70",
      material: "wood",
      level: Math.floor(y),
      fragmentCount: 5,
    });
  });
  return parts;
}

function villageShop(scene: ScenePreset) {
  const parts: BuildingPartSpec[] = [];
  part(parts, scene, {
    kind: "foundation",
    shape: "box",
    position: [0, 0.22, 0],
    scale: [7.5, 0.44, 5.4],
    color: "#8d8980",
    material: "stone",
    level: 0,
    fragmentCount: 5,
  });

  [-2.85, -1.43, 0, 1.43, 2.85].forEach((x) => {
    if (Math.abs(x) > 0.25) {
      pane(parts, scene, [x, 1.22, 2.66], [1.05, 1.5, 0.07], 1);
      pane(parts, scene, [x, 3.18, 2.66], [0.9, 0.92, 0.07], 3);
    }
    wall(
      parts,
      scene,
      [x, 2.25, 2.52],
      [1.16, 0.48, 0.28],
      2,
      "#c8bda9",
      "wood",
    );
    wall(
      parts,
      scene,
      [x, 4.02, 2.52],
      [1.16, 0.54, 0.28],
      4,
      "#c8bda9",
      "wood",
    );
    wall(
      parts,
      scene,
      [x, 2.2, -2.52],
      [1.18, 3.8, 0.28],
      2,
      "#bdb29f",
      "wood",
    );
  });
  [-3.5, 3.5].forEach((x) => {
    [-1.75, -0.6, 0.55, 1.7].forEach((z) =>
      wall(parts, scene, [x, 2.2, z], [0.28, 3.8, 0.92], 2, "#c2b6a2", "wood"),
    );
  });
  part(parts, scene, {
    kind: "door",
    shape: "box",
    position: [0, 1.2, 2.68],
    scale: [0.94, 2.02, 0.12],
    color: "#3f342d",
    material: "wood",
    level: 1,
    fragmentCount: 3,
  });

  [-3.55, -2.15, -0.72, 0.72, 2.15, 3.55].forEach((x) =>
    part(parts, scene, {
      kind: "beam",
      shape: "box",
      position: [x, 2.28, 2.72],
      scale: [0.16, 4.05, 0.16],
      color: "#493b31",
      material: "wood",
      level: 2,
      fragmentCount: 3,
    }),
  );
  [2.18, 4.15].forEach((y) =>
    beam(
      parts,
      scene,
      [0, y, 2.72],
      [7.35, 0.18, 0.18],
      Math.round(y),
      "#493b31",
      "wood",
    ),
  );
  [0.92, 1.28, 1.64, 2.86, 3.2, 3.54].forEach((y) =>
    beam(
      parts,
      scene,
      [0, y, 2.73],
      [7.25, 0.055, 0.08],
      Math.floor(y),
      "#685447",
      "wood",
    ),
  );

  [-1.34, 1.34].forEach((z, index) =>
    part(parts, scene, {
      kind: "roof",
      shape: "roof",
      position: [0, 4.78, z],
      scale: [8.15, 0.28, 3.4],
      rotation: [index === 0 ? -0.64 : 0.64, 0, 0],
      color: "#4b4b48",
      material: "tile",
      level: 5,
      fragmentCount: 7,
    }),
  );
  [-3, -2, -1, 0, 1, 2, 3].forEach((x) =>
    part(parts, scene, {
      kind: "detail",
      shape: "box",
      position: [x, 4.98, 0],
      scale: [0.12, 0.12, 6.1],
      color: "#373b3b",
      material: "tile",
      level: 5,
      fragmentCount: 3,
    }),
  );
  beam(parts, scene, [0, 5.12, 0], [8.2, 0.2, 0.22], 6, "#363a39", "wood");
  return parts;
}

function warehouse(scene: ScenePreset) {
  // V4 M1 shell: all facade openings have masonry returns, the rear and side
  // elevations close continuously, and each window has recessed inner backing.
  // Keep these as ordinary destructible building parts for the existing game;
  // support-aware clusters are deliberately deferred until M3.
  const parts: BuildingPartSpec[] = [];
  const clay = "#a46b52";
  const brick = "#b27a60";
  const plaster = "#d0bda5";
  const trim = "#b5a994";
  const steel = "#414d50";
  const orange = "#d96a1f";
  const fadedOrange = "#b85e29";
  const front = 3.14;
  const side = 5.04;
  const levelHeight = 1.51;
  const base = 0.54;
  const add = (
    kind: BuildingPartSpec["kind"], position: Vec3, scale: Vec3,
    color: string, material: BuildingMaterial = "brick", level = 0,
    shape: PartShape = "box",
  ) => part(parts, scene, {
    kind, shape, position, scale, color, material, level,
    fragmentCount: kind === "detail" || kind === "window" ? 2 : 3,
  });

  add("foundation", [0, 0.2, 0], [10.65, 0.4, 6.65], "#696c68", "concrete");
  // Four levels of destructible floor plates provide genuine cavity edges
  // when the facade is punched through.
  for (let floor = 0; floor < 4; floor++) {
    const y = base + floor * levelHeight;
    add("slab", [0, y, 0], [10.18, 0.19, 6.17],
      "#7a7972", "concrete", floor);

    // Rear and both side elevations are a closed masonry shell. Precisely
    // spaced segments meet at their ends rather than leaving hairline slits.
    [-3.78, -1.26, 1.26, 3.78].forEach((x, bay) => {
      // Uniform back masonry prevents alternating tinted bays from
      // looking like coplanar flickering panels; pilasters supply variation.
      add("wall", [x, y + 0.77, -front], [2.52, 1.35, 0.29],
        brick, "brick", floor + 1);
    });
    [-2.08, 0, 2.08].forEach((z, bay) => {
      [-1, 1].forEach((sign) => {
        add("wall", [sign * side, y + 0.77, z], [0.30, 1.35, 2.08],
          bay === 1 && floor > 0 ? "#b59a84" : clay,
          bay === 1 && floor > 0 ? "concrete" : "brick", floor + 1);
      });
    });

    if (floor === 0) {
      // Ground floor openings are intentionally measured and fully framed:
      // left shop [-4.285,-1.635], service [-1.165,-0.135],
      // right loading shutter [1.905,4.255].
      // Every intervening interval is filled with proper masonry, not a
      // floating masking block or an invisible collider.
      const piers: Array<[number, number]> = [
        [-5.10, -4.285],
        [-1.635, -1.165],
        [-0.135, 1.905],
        [4.255, 5.10],
      ];
      piers.forEach(([left, right], index) => {
        add("wall", [(left + right) / 2, y + 0.76, front],
          [right - left + 0.04, 1.35, 0.31],
          index === 2 ? plaster : brick,
          index === 2 ? "concrete" : "brick", 1);
      });
      add("beam", [0, 2.08, front],
        [10.22, 0.33, 0.45], "#a7a092", "concrete", 1);
    } else {
      // Each upper bay has its own window, both vertical masonry returns,
      // a lower spandrel, a header and a shaded interior-facing closure.
      // The previous V3 version omitted both vertical returns entirely.
      [-3.78, -1.26, 1.26, 3.78].forEach((x, bay) => {
        const wallColor = bay % 2 ? brick : clay;
        add("wall", [x, y + 0.24, front], [2.52, 0.40, 0.30],
          wallColor, "brick", floor + 1);
        add("wall", [x, y + 1.31, front], [2.52, 0.34, 0.30],
          wallColor, "brick", floor + 1);
        // Seal both sides of a 1.22m pane within the 2.52m bay.
        [-1, 1].forEach((sign) => {
          add("wall", [x + sign * 0.935, y + 0.78, front],
            [0.65, 0.80, 0.30], wallColor, "brick", floor + 1);
        });
        // A recess behind every breakable pane prevents the player looking
        // straight into empty space. Floor slabs and side walls are still
        // visible behind outer masonry after an actual breach.
        add("detail", [x, y + 0.78, front - 0.26],
          [1.23, 0.79, 0.09], "#354043", "steel", floor + 1);
        add("window", [x, y + 0.78, front + 0.005],
          [1.22, 0.78, 0.115], "#516d74", "glass", floor + 1, "glass");
        add("detail", [x, y + 0.36, front + 0.17],
          [1.50, 0.12, 0.40], plaster, "concrete", floor + 1);
        add("detail", [x, y + 1.17, front + 0.13],
          [1.48, 0.11, 0.32], trim, "concrete", floor + 1);
        add("detail", [x, y + 0.79, front + 0.105],
          [0.05, 0.76, 0.08], steel, "steel", floor + 1);
      });
    }
  }

  // Continuous front columns and corner closures meet the wall envelope,
  // but project forward as an intentional masonry frame.
  [-4.99, -2.51, 0, 2.51, 4.99].forEach((x, i) => {
    add("column", [x, 3.50, front + 0.17], [0.34, 6.25, 0.34],
      i === 0 || i === 4 ? plaster : clay,
      i === 0 || i === 4 ? "concrete" : "brick", 3);
  });
  [-4.99, 4.99].forEach((x) =>
    // Pull rear pilasters outward: their previous front faces were just
    // 0.015m from rear masonry, producing depth-buffer z-fighting.
    add("column", [x, 3.5, -front - 0.31], [0.32, 6.25, 0.32],
      clay, "brick", 3));
  for (const x of [-side, side]) {
    for (const z of [-front, front]) {
      // Corners wrap the ends of both masonry wall planes.
      // Step both axes outward for an intentionally raised corner pier.
      add("column", [x + Math.sign(x) * 0.30, 3.50,
        z + Math.sign(z) * 0.30], [0.32, 6.25, 0.32],
        "#bda791", "concrete", 3);
    }
  }

  // A compact interior load-bearing grid becomes visible when outer panels
  // fail. These columns have collision and participate in existing gameplay.
  // The future M3 cluster graph will assign structural load capacity.
  [-2.55, 2.55].forEach((x) => {
    [-1.65, 1.65].forEach((z) =>
      add("column", [x, 3.44, z], [0.24, 6.13, 0.24],
        "#7d7c76", "concrete", 3));
  });

  // Ground-level inner shop recess: dark backing sits behind dusty glass.
  add("detail", [-2.96, 1.32, front - 0.26],
    [2.67, 1.27, 0.09], "#303b40", "steel", 1);
  add("window", [-2.96, 1.32, front + 0.08],
    [2.65, 1.27, 0.12], "#54747a", "glass", 1, "glass");
  add("door", [-0.65, 1.30, front + 0.15],
    [1.03, 1.36, 0.15], "#56666a", "steel", 1);
  add("door", [3.08, 1.30, front + 0.15],
    [2.35, 1.38, 0.17], "#8b8479", "steel", 1);
  for (let i = 0; i < 5; i++) {
    add("detail", [3.08, 0.81 + i * 0.24, front + 0.25],
      [2.21, 0.045, 0.06], "#686f6c", "steel", 1);
  }
  // V3's intentionally restrained weathered safety-orange wayfinding.
  add("detail", [-2.75, 2.48, front + 0.38],
    [3.58, 0.36, 0.13], fadedOrange, "steel", 1);
  add("detail", [-2.75, 2.25, front + 0.67],
    [3.65, 0.12, 0.96], orange, "steel", 1);
  [-4.25, -1.25].forEach((x) => {
    add("detail", [x, 2.02, front + 0.25],
      [0.075, 0.65, 0.075], "#77736d", "steel", 1);
  });
  add("detail", [4.25, 1.4, front + 0.29],
    [0.16, 1.35, 0.08], fadedOrange, "steel", 1);
  add("detail", [3.08, 0.39, front + 0.79],
    [2.85, 0.28, 1.2], "#8b857a", "concrete", 1);

  // Corner overcladding is seated flush against the upper masonry.
  add("wall", [-4.76, 4.66, front + 0.07],
    [0.62, 2.48, 0.14], "#c4b59e", "concrete", 3);
  add("beam", [0, 6.48, front + 0.05],
    [10.48, 0.25, 0.42], plaster, "concrete", 4);

  // Sealed roof deck, parapets and corner caps; each roof prop sits on a
  // corresponding plinth rather than hovering above the waterproofing.
  add("roof", [0, 6.65, 0],
    [10.55, 0.35, 6.54], "#676c69", "concrete", 5);
  [-4.94, 4.94].forEach((x) => {
    add("beam", [x, 7.05, 0],
      [0.26, 0.67, 6.1], brick, "brick", 6);
  });
  [-2.97, 2.97].forEach((z) => {
    add("beam", [0, 7.05, z],
      [9.9, 0.67, 0.25], brick, "brick", 6);
  });
  for (const x of [-4.94, 4.94]) {
    for (const z of [-2.97, 2.97]) {
      add("beam", [x, 7.05, z],
        [0.38, 0.67, 0.38], brick, "brick", 6);
    }
  }
  add("detail", [-3.76, 7.42, -1.66],
    [2.05, 1.33, 2.34], "#bdab96", "concrete", 6);
  add("detail", [-3.76, 8.14, -1.66],
    [2.34, 0.17, 2.62], "#6b6d67", "steel", 6);
  add("detail", [1.94, 6.94, -1.15],
    [2.12, 0.24, 1.56], "#8d8c81", "concrete", 6);
  add("detail", [1.94, 7.37, -1.15],
    [1.70, 0.64, 1.2], "#73817e", "steel", 6);
  add("detail", [1.94, 7.72, -1.15],
    [1.86, 0.08, 1.33], "#69716e", "steel", 6);
  add("detail", [0.18, 7.0, 1.54],
    [0.84, 0.18, 0.84], "#969184", "concrete", 6);
  add("detail", [0.18, 7.39, 1.54],
    [0.65, 0.64, 0.65], "#6b7778", "steel", 6, "cylinder");
  add("detail", [0.18, 7.77, 1.54],
    [0.8, 0.12, 0.8], "#454d50", "steel", 6, "cylinder");

  [2.15, 3.68, 5.21].forEach((y, index) => {
    add("detail", [side + 0.52, y, 0.15],
      [1.02, 0.14, 2.18], "#515c60", "steel", index + 2);
    [-0.76, 0.76].forEach((z) => {
      add("detail", [side + 0.38, y - 0.43, z],
        [0.13, 0.87, 0.13], "#51595c", "steel", index + 2);
    });
    [-0.76, 0.76].forEach((z) => {
      // Real rail stanchions touch both the landing and handrail.
      add("beam", [side + 0.99, y + 0.18, z],
        [0.10, 0.55, 0.10], "#555f62", "steel", index + 2);
    });
    add("detail", [side + 0.99, y + 0.40, 0.15],
      [0.09, 0.08, 2.1], "#555f62", "steel", index + 2);
  });
  add("detail", [side + 0.34, 3.68, -0.80],
    [0.08, 3.08, 0.08], "#50585b", "steel", 3);
  add("detail", [side + 0.34, 3.68, -0.52],
    [0.08, 3.08, 0.08], "#50585b", "steel", 3);
  add("detail", [-4.48, 3.25, front + 0.30],
    [0.11, 5.85, 0.11], "#667378", "steel", 3, "cylinder");
  [1.3, 3.1, 5.15].forEach((y) =>
    add("detail", [-4.48, y, front + 0.20],
      [0.25, 0.12, 0.26], "#7a7971", "steel", 3));

  // M2 silhouette pass: an offset masonry crown breaks up the old flat
  // warehouse profile. Each tier intersects its support rather than hovering.
  // The corner element is intentionally asymmetric to distinguish the hero.
  add("beam", [-3.78, 7.49, 3.03],
    [2.30, 0.62, 0.36], "#ba896d", "brick", 6);
  add("beam", [-3.78, 7.84, 3.04],
    [2.52, 0.14, 0.51], "#d3c0a9", "concrete", 6);
  add("beam", [-1.87, 7.30, 3.03],
    [1.44, 0.27, 0.33], "#ac765c", "brick", 6);
  add("beam", [-1.87, 7.45, 3.03],
    [1.66, 0.13, 0.45], "#d2bfaa", "concrete", 6);
  add("beam", [3.73, 7.25, 3.03],
    [1.70, 0.22, 0.34], "#ad765d", "brick", 6);
  add("beam", [3.73, 7.39, 3.03],
    [1.84, 0.10, 0.41], "#cbb9a6", "concrete", 6);
  // Secondary rooftop water cistern on a concrete plinth, not a floating tank.
  add("detail", [3.59, 6.95, -2.06],
    [1.48, 0.27, 1.46], "#9e9e95", "concrete", 6);
  add("detail", [3.59, 7.51, -2.06],
    [1.12, 0.90, 1.12], "#6c7774", "steel", 6, "cylinder");
  add("detail", [3.59, 7.99, -2.06],
    [1.26, 0.12, 1.25], "#505d60", "steel", 6, "cylinder");
  for (const x of [3.15, 3.59, 4.03]) {
    add("detail", [x, 7.17, -2.72],
      [0.075, 0.52, 0.075], "#5c6060", "steel", 6);
  }

  return parts;
}
function townHall(scene: ScenePreset) {
  const parts: BuildingPartSpec[] = [];
  [0.16, 0.38, 0.6].forEach((height, index) =>
    part(parts, scene, {
      kind: "foundation",
      shape: "box",
      position: [0, height / 2, 3.4 - index * 0.55],
      scale: [9.2 - index * 0.5, height, 1.3 + index * 0.8],
      color: "#bbb5aa",
      material: "stone",
      level: 0,
      fragmentCount: 4,
    }),
  );
  part(parts, scene, {
    kind: "foundation",
    shape: "box",
    position: [0, 0.28, 0],
    scale: [9.5, 0.56, 6.2],
    color: "#99958e",
    material: "stone",
    level: 0,
    fragmentCount: 6,
  });
  [-3.8, -2.5, -1.2, 0, 1.2, 2.5, 3.8].forEach((x) => {
    wall(
      parts,
      scene,
      [x, 2.45, -2.65],
      [1.05, 4.2, 0.36],
      2,
      "#844b3e",
      "brick",
    );
    if (Math.abs(x) > 0.4)
      pane(parts, scene, [x, 2.55, 2.78], [0.66, 1.05, 0.08], 2);
    if (Math.abs(x) > 0.4) {
      wall(
        parts,
        scene,
        [x, 1.22, 2.64],
        [1.04, 1.2, 0.32],
        1,
        "#8b4f41",
        "brick",
      );
      wall(
        parts,
        scene,
        [x, 3.75, 2.64],
        [1.04, 1.05, 0.32],
        3,
        "#8b4f41",
        "brick",
      );
    }
  });
  [-4.35, 4.35].forEach((x) =>
    wall(parts, scene, [x, 2.45, 0], [0.36, 4.2, 5.2], 2, "#81493c", "brick"),
  );
  [-3.35, -2.02, -0.68, 0.68, 2.02, 3.35].forEach((x) =>
    part(parts, scene, {
      kind: "column",
      shape: "cylinder",
      position: [x, 2.5, 3.2],
      scale: [0.34, 4.2, 0.34],
      color: "#dedbd2",
      material: "stone",
      level: 2,
      fragmentCount: 5,
    }),
  );
  beam(parts, scene, [0, 4.65, 3.2], [8.05, 0.45, 0.58], 4, "#d8d4cb", "stone");
  beam(parts, scene, [0, 4.98, 3.12], [8.5, 0.22, 0.74], 4, "#c7c1b6", "stone");
  part(parts, scene, {
    kind: "roof",
    shape: "pediment",
    position: [0, 5.62, 3.18],
    scale: [8.05, 1.35, 0.48],
    color: "#c9c3b8",
    material: "stone",
    level: 5,
    fragmentCount: 6,
  });
  part(parts, scene, {
    kind: "roof",
    shape: "box",
    position: [0, 4.85, -0.25],
    scale: [9.6, 0.38, 6.5],
    color: "#77736d",
    material: "stone",
    level: 5,
    fragmentCount: 7,
  });
  part(parts, scene, {
    kind: "door",
    shape: "box",
    position: [0, 1.55, 2.86],
    scale: [1.25, 2.5, 0.14],
    color: "#645044",
    material: "wood",
    level: 1,
    fragmentCount: 4,
  });
  [-4.15, 4.15].forEach((x) =>
    part(parts, scene, {
      kind: "detail",
      shape: "box",
      position: [x, 5.25, 0],
      scale: [0.3, 0.9, 5.85],
      color: "#bcb5aa",
      material: "stone",
      level: 5,
      fragmentCount: 4,
    }),
  );
  return parts;
}

function metroTower(scene: ScenePreset) {
  const parts: BuildingPartSpec[] = [];
  part(parts, scene, {
    kind: "foundation",
    shape: "box",
    position: [0, 0.24, 0],
    scale: [7.4, 0.48, 6.4],
    color: "#777d7f",
    material: "concrete",
    level: 0,
    fragmentCount: 7,
  });
  for (let floor = 0; floor < 11; floor += 1) {
    const setback = floor >= 8 ? 0.6 : floor >= 5 ? 0.3 : 0;
    const width = 6.7 - setback * 2;
    const depth = 5.7 - setback * 1.4;
    const y = 0.62 + floor * 0.62;
    part(parts, scene, {
      kind: "slab",
      shape: "box",
      position: [0, y, 0],
      scale: [width, 0.16, depth],
      color: floor % 3 === 0 ? "#626b6e" : "#858d90",
      material: "concrete",
      level: floor,
      fragmentCount: 5,
    });
    [-width / 2 + 0.28, width / 2 - 0.28].forEach((x) => {
      [-depth / 2 + 0.24, depth / 2 - 0.24].forEach((z) =>
        part(parts, scene, {
          kind: "column",
          shape: "box",
          position: [x, y + 0.3, z],
          scale: [0.18, 0.58, 0.18],
          color: "#434c50",
          material: "steel",
          level: floor,
          fragmentCount: 2,
        }),
      );
    });
    [-width / 3, 0, width / 3].forEach((x) => {
      pane(
        parts,
        scene,
        [x, y + 0.3, depth / 2],
        [width / 3.2, 0.48, 0.06],
        floor,
      );
      pane(
        parts,
        scene,
        [x, y + 0.3, -depth / 2],
        [width / 3.2, 0.48, 0.06],
        floor,
      );
    });
    [-depth / 3, 0, depth / 3].forEach((z) => {
      pane(
        parts,
        scene,
        [width / 2, y + 0.3, z],
        [0.06, 0.48, depth / 3.2],
        floor,
      );
      pane(
        parts,
        scene,
        [-width / 2, y + 0.3, z],
        [0.06, 0.48, depth / 3.2],
        floor,
      );
    });
  }
  part(parts, scene, {
    kind: "wall",
    shape: "box",
    position: [0, 3.75, -0.2],
    scale: [1.3, 6.9, 1.5],
    color: "#737b7d",
    material: "concrete",
    level: 5,
    fragmentCount: 7,
  });
  part(parts, scene, {
    kind: "roof",
    shape: "box",
    position: [0, 7.56, 0],
    scale: [4.9, 0.35, 4.25],
    color: "#485357",
    material: "steel",
    level: 12,
    fragmentCount: 6,
  });
  part(parts, scene, {
    kind: "detail",
    shape: "cylinder",
    position: [0, 8.62, 0],
    scale: [0.12, 2.05, 0.12],
    color: scene.accent,
    material: "steel",
    level: 13,
    fragmentCount: 3,
  });
  return parts;
}

export function createBuilding(scene: ScenePreset): BuildingPartSpec[] {
  switch (scene.id) {
    case "homestead": return createRuralFarmhouse();
    case "village": return createMachiyaHero();
    case "civic": return createCivicBuilding();
    case "metro": return createMetroHero();
    default: return createLegacyBuilding(scene);
  }
}

/** V14 generator preserved for legacy fixtures and layout anchoring. */
export function createLegacyBuilding(scene: ScenePreset): BuildingPartSpec[] {
  let parts: BuildingPartSpec[];
  switch (scene.id) {
    case "homestead":
      parts = farmhouse(scene);
      break;
    case "village":
      parts = villageShop(scene);
      break;
    case "industrial":
      parts = warehouse(scene);
      break;
    case "civic":
      parts = townHall(scene);
      break;
    case "metro":
      parts = metroTower(scene);
      break;
  }

  const grandeur: Record<SceneId, Vec3> = {
    homestead: [1.45, 1.45, 1.4],
    village: [1.5, 1.6, 1.45],
    industrial: [1.55, 1.75, 1.5],
    civic: [1.6, 1.8, 1.55],
    metro: [1.6, 2.2, 1.6],
  };
  const [scaleX, scaleY, scaleZ] = grandeur[scene.id];
  const scaled = parts.map((buildingPart): BuildingPartSpec => {
    const closesStructuralSeam =
      buildingPart.kind !== "window" &&
      buildingPart.kind !== "door" &&
      buildingPart.kind !== "detail";
    const seam = closesStructuralSeam ? 0.14 : 0;
    return {
      ...buildingPart,
      position: [
        BUILDING_X + (buildingPart.position[0] - BUILDING_X) * scaleX,
        buildingPart.position[1] * scaleY,
        buildingPart.position[2] * scaleZ,
      ],
      scale: [
        buildingPart.scale[0] * scaleX + seam,
        buildingPart.scale[1] * scaleY + seam * 0.7,
        buildingPart.scale[2] * scaleZ + seam,
      ],
    };
  });
  return weldFacades(scaled);
}

// Largest gap closed between neighbouring panels of one wall plane. Wider
// openings (doorways, arcades) stay open.
const WELD_TOLERANCE: Partial<Record<BuildingPartSpec["kind"], number>> = {
  wall: 0.65,
  window: 0.45,
};

/**
 * Makes each facade read as one surface: neighbouring wall (or window)
 * panels in the same plane are moved to meet exactly at the midpoint of the
 * gap or overlap between them. Gaps showed the building's insides; overlaps
 * put two coplanar faces in the same place, which z-fought into jagged
 * stripes at every joint.
 */
export function weldFacades(parts: BuildingPartSpec[]): BuildingPartSpec[] {
  type Box = { min: Vec3; max: Vec3 };
  const original: Box[] = parts.map((p) => ({
    min: [0, 1, 2].map((i) => p.position[i] - p.scale[i] / 2) as Vec3,
    max: [0, 1, 2].map((i) => p.position[i] + p.scale[i] / 2) as Vec3,
  }));
  const welded: Box[] = original.map((box) => ({
    min: [...box.min] as Vec3,
    max: [...box.max] as Vec3,
  }));
  const longAxis = (p: BuildingPartSpec) => (p.scale[0] >= p.scale[2] ? 0 : 2);
  const overlap = (a: Box, b: Box, axis: number) =>
    Math.min(a.max[axis], b.max[axis]) - Math.max(a.min[axis], b.min[axis]);

  parts.forEach((a, i) => {
    const tolerance = WELD_TOLERANCE[a.kind];
    if (!tolerance || a.rotation.some((angle) => angle !== 0)) return;
    const axis = longAxis(a);
    const depth = axis === 0 ? 2 : 0;
    // Nearest neighbour along the wall (axis) and above it (1).
    for (const direction of [axis, 1]) {
      const across = direction === 1 ? axis : 1;
      let best = -1;
      let bestGap = Infinity;
      parts.forEach((b, j) => {
        if (
          i === j ||
          b.kind !== a.kind ||
          longAxis(b) !== axis ||
          b.rotation.some((angle) => angle !== 0) ||
          Math.abs(a.position[depth] - b.position[depth]) > 0.05 ||
          b.position[direction] <= a.position[direction] ||
          overlap(original[i], original[j], across) <
            0.5 * Math.min(a.scale[across], b.scale[across])
        ) {
          return;
        }
        const gap = original[j].min[direction] - original[i].max[direction];
        if (Math.abs(gap) < tolerance && gap < bestGap) {
          best = j;
          bestGap = gap;
        }
      });
      if (best < 0) continue;
      const joint =
        (original[i].max[direction] + original[best].min[direction]) / 2;
      welded[i].max[direction] = joint;
      welded[best].min[direction] = joint;
    }
  });

  return parts.map((part, i) => {
    const { min, max } = welded[i];
    return {
      ...part,
      position: [0, 1, 2].map((k) => (min[k] + max[k]) / 2) as Vec3,
      scale: [0, 1, 2].map((k) => max[k] - min[k]) as Vec3,
    };
  });
}

const surface = (
  surfaces: EnvironmentSurface[],
  scene: ScenePreset,
  kind: EnvironmentSurface["kind"],
  position: Vec3,
  scale: Vec3,
  color: string,
  rotation = 0,
) =>
  surfaces.push({
    id: `${scene.id}-surface-${surfaces.length}`,
    kind,
    position,
    scale,
    rotation,
    color,
  });

type PropInput = Omit<EnvironmentProp, "id" | "delay" | "rotation"> & {
  delay?: number;
  rotation?: number;
};

const prop = (props: EnvironmentProp[], scene: ScenePreset, input: PropInput) =>
  props.push({
    ...input,
    id: `${scene.id}-prop-${props.length}`,
    delay: input.delay ?? props.length * 0.035,
    rotation: input.rotation ?? 0,
  });

const alignRailsToTrainRoutes = (
  surfaces: EnvironmentSurface[],
  props: EnvironmentProp[],
) => {
  props
    .filter((item) => item.kind === "train" && item.path)
    .forEach((train) => {
      const path = train.path!;
      const routeAxis = path.axis === "x" ? 0 : 2;
      const crossAxis = path.axis === "x" ? 2 : 0;
      const rail = surfaces.find(
        (item) =>
          item.kind === "rail" &&
          Math.abs(item.position[crossAxis] - train.position[crossAxis]) <=
            Math.max(item.scale[2] / 2 + train.scale[2] / 2 + 0.6, 2.2),
      );
      if (!rail) return;

      const routeLength = path.distance * 2 + train.scale[0] + 2;
      const railPosition = [...rail.position] as Vec3;
      railPosition[routeAxis] = train.position[routeAxis];
      railPosition[crossAxis] = train.position[crossAxis];
      rail.position = railPosition;
      rail.rotation = path.axis === "x" ? 0 : Math.PI / 2;
      rail.scale = [
        Math.max(rail.scale[0], routeLength),
        rail.scale[1],
        Math.max(rail.scale[2], train.scale[2] + 0.55),
      ];
    });
};

function homesteadEnvironment(scene: ScenePreset) {
  const surfaces: EnvironmentSurface[] = [];
  const props: EnvironmentProp[] = [];
  const rand = seeded(scene.seed + 19);
  surface(
    surfaces,
    scene,
    "path",
    [1, 0.035, 6.2],
    [240, 0.06, 1.85],
    "#9b8a71",
    -0.035,
  );
  [-12.5, -7.5, 12.5, 17.5].forEach((x, index) =>
    surface(
      surfaces,
      scene,
      "path",
      [x, 0.026, index % 2 ? -5.5 : -0.5],
      [4.6, 0.04, 8.5],
      "#9e9465",
    ),
  );
  [-12.5, -7.5, 12.5, 17.5].forEach((x, index) =>
    prop(props, scene, {
      kind: "field",
      position: [x, 0.05, index % 2 ? -5.5 : -0.5],
      scale: [4.5, 0.08, 8.1],
      color: index % 2 ? "#b69d57" : "#83975e",
    }),
  );
  for (let index = 0; index < 18; index += 1) {
    prop(props, scene, {
      kind: "tree",
      position: [
        -15 + (index % 9) * 1.45,
        0,
        -10 + Math.floor(index / 9) * 1.9,
      ],
      scale: [0.75 + rand() * 0.25, 0.85 + rand() * 0.4, 0.75 + rand() * 0.25],
      color: rand() > 0.5 ? "#667c55" : "#82905f",
    });
  }
  prop(props, scene, {
    kind: "building",
    position: [14.5, 1.9, -7.8],
    scale: [7.2, 3.8, 5.2],
    color: "#81756b",
    style: "farm",
  });
  prop(props, scene, {
    kind: "building",
    position: [-12.5, 1.45, -7],
    scale: [5.2, 2.9, 4.3],
    color: "#a59a8c",
    style: "farm",
  });
  prop(props, scene, {
    kind: "building",
    position: [-15.8, 1.75, 12.6],
    scale: [6.4, 3.5, 4.8],
    rotation: 0.14,
    color: "#967d66",
    style: "farm",
  });
  prop(props, scene, {
    kind: "building",
    position: [15.4, 1.55, 12.4],
    scale: [5.6, 3.1, 4.4],
    rotation: -0.12,
    color: "#b4a38c",
    style: "farm",
  });
  prop(props, scene, {
    kind: "building",
    position: [-2.2, 1.6, -13.4],
    scale: [6.0, 3.2, 4.6],
    rotation: 0.05,
    color: "#8c7f72",
    style: "farm",
  });
  [-16, -8, 9, 17].forEach((x, index) =>
    prop(props, scene, {
      kind: "fence",
      position: [x, 0.4, index % 2 ? -2.4 : 2.8],
      scale: [4.2, 0.8, 0.1],
      rotation: index % 2 ? 0.05 : -0.04,
      color: "#75634d",
    }),
  );
  [
    [-8, "#6f8755", 1],
    [5, "#9b6848", -1],
  ].forEach(([x, color, direction]) =>
    prop(props, scene, {
      kind: "vehicle",
      position: [x as number, 0.38, 6.2],
      scale: [1.75, 0.78, 0.95],
      color: color as string,
      path: {
        axis: "x",
        distance: 34,
        speed: 0.42,
        direction: direction as 1 | -1,
      },
    }),
  );
  for (let index = 0; index < 6; index += 1) {
    prop(props, scene, {
      kind: "animal",
      position: [-13 + rand() * 6, 0.3, -5 + rand() * 5],
      scale: [0.7, 0.7, 0.7],
      color: index % 2 ? "#e5e0d3" : "#746354",
      path: {
        axis: index % 2 ? "x" : "z",
        distance: 1.4,
        speed: 0.25,
        direction: index % 2 ? 1 : -1,
      },
    });
  }
  [-18, -8, 7, 18].forEach((x, index) =>
    prop(props, scene, {
      kind: "mountain",
      position: [x, 0, -18 - (index % 2) * 2],
      scale: [9, 5 + (index % 3), 4],
      color: index % 2 ? "#8c998e" : "#97a49a",
    }),
  );
  return { surfaces, props, overviewDistance: 30 };
}

function villageEnvironment(scene: ScenePreset) {
  const surfaces: EnvironmentSurface[] = [];
  const props: EnvironmentProp[] = [];
  const rand = seeded(scene.seed + 23);
  surface(
    surfaces,
    scene,
    "path",
    [1, 0.035, 6.2],
    [240, 0.06, 2.25],
    "#a39788",
  );
  surface(surfaces, scene, "path", [-7.2, 0.038, -2], [2.1, 0.06, 230], "#9b9183");
  surface(
    surfaces,
    scene,
    "plaza",
    [-4.0, 0.042, 3.5],
    [4.1, 0.07, 2.8],
    "#b9b0a3",
  );
  for (let index = 0; index < 16; index += 1) {
    const left = index % 2 === 0;
    const outerTier = index >= 12;
    prop(props, scene, {
      kind: "building",
      position: [
        outerTier
          ? (left ? -18.5 - rand() * 3.5 : 18.5 + rand() * 3.5)
          : (left ? -11.5 - rand() * 4 : 11.5 + rand() * 4),
        1.5 + rand() * 0.9,
        outerTier ? (-12 + (index - 12) * 7.2) : (-9 + rand() * 15),
      ],
      scale: [3.2 + rand() * 2.2, 3 + rand() * 1.8, 3 + rand() * 1.8],
      color: ["#aa9c8b", "#897969", "#c0b3a0"][index % 3],
      rotation: left ? 0.08 : -0.08,
      style: "machiya",
    });
  }
  // Additional south-of-lane & rear-lane machiyas framing the village outskirts
  [
    [-16.2, 12.2, 4.6, 3.6, 3.8, 0.06],
    [-1.8, 12.4, 4.8, 3.9, 4.0, -0.04],
    [13.4, 12.2, 4.5, 3.5, 3.7, -0.08],
    [3.8, -11.8, 5.2, 4.1, 4.2, 0.03],
  ].forEach(([x, z, w, h, d, rot], idx) => {
    prop(props, scene, {
      kind: "building",
      position: [x, h / 2, z],
      scale: [w, h, d],
      rotation: rot,
      color: ["#b9ac99", "#9b8c7b", "#c4b8a5"][idx % 3],
      style: "machiya",
    });
  });
  for (let index = 0; index < 3; index += 1) {
    prop(props, scene, {
      kind: "market",
      position: [-5.06 + index * 1.08, 0.6, 3.1],
      scale: [1.45, 1.1, 1.2],
      color: index % 2 ? "#9b5d45" : "#c6a04e",
    });
  }
  for (let index = 0; index < 10; index += 1) {
    const northSidewalk = index % 2 === 0;
    prop(props, scene, {
      kind: "pedestrian",
      position: [
        -9.5 + (index * 2.1) + rand() * 1.1,
        0,
        northSidewalk ? 4.35 + rand() * 0.55 : 7.85 + rand() * 0.55,
      ],
      scale: [1, 1, 1],
      color: ["#586f7b", "#855849", "#68745b"][index % 3],
      path: {
        axis: "x",
        distance: 2.2 + (index % 3) * 0.85,
        speed: 0.24 + (index % 4) * 0.035,
        direction: index % 2 ? 1 : -1,
      },
    });
  }
  for (let index = 0; index < 4; index += 1) {
    prop(props, scene, {
      kind: "vehicle",
      position: [0, 0.38, 6.2],
      scale: index === 0 ? [1.8, 0.76, 0.92] : [1.42, 0.68, 0.84],
      color: ["#7e5048", "#536e7b", "#9a814c", "#62715a"][index],
      path: {
        axis: "x",
        distance: 34,
        speed: 0.62,
        direction: index % 2 ? -1 : 1,
      },
    });
  }
  for (let index = 0; index < 8; index += 1) {
    prop(props, scene, {
      kind: "tree",
      position: [-10 + index * 2.9, 0, index % 2 ? 8.8 : -7.8],
      scale: [0.75, 0.9, 0.75],
      color: index % 2 ? "#647955" : "#75865e",
    });
  }
  [-60, -52, -44, -36, -28, -20, -12, -4, 4, 12, 20, 28, 36, 44, 52, 60].forEach((x) =>
    prop(props, scene, {
      kind: "utility-pole",
      position: [x, 0, 8.25],
      scale: [12.8, 4.3, 1],
      color: "#51483f",
    }),
  );
  [-18, -9, 0, 10, 19].forEach((x, index) =>
    prop(props, scene, {
      kind: "mountain",
      position: [x, 0, -21 - (index % 2)],
      scale: [10, 6 + (index % 3), 4],
      color: index % 2 ? "#84918a" : "#93a097",
    }),
  );
  return { surfaces, props, overviewDistance: 31 };
}

function industrialEnvironment(scene: ScenePreset) {
  const surfaces: EnvironmentSurface[] = [];
  const props: EnvironmentProp[] = [];
  const rand = seeded(scene.seed + 29);
  // A connected industrial street grid around, never through, the
  // destructible factory. Roads continue to the edge of the district so
  // traffic does not appear to drive into a building or reach a dead end.
  const asphalt = "#747672";
  [-15.8, 6.4, 17.8].forEach((z) =>
    surface(surfaces, scene, "road", [0.3, 0.035, z], [49, 0.07, 3.2], asphalt),
  );
  [-19.6, -8.4, 15.6].forEach((x) =>
    surface(surfaces, scene, "road", [x, 0.038, 0.6], [3.0, 0.07, 39], asphalt),
  );
  surface(
    surfaces,
    scene,
    "rail",
    [10, 0.07, -6.2],
    [30, 0.09, 1.6],
    "#665f58",
    0.02,
  );
  for (let index = 0; index < 7; index += 1) {
    prop(props, scene, {
      kind: "building",
      position: [
        index % 2 ? -13.5 : 14.5,
        2.4 + rand() * 1.9,
        -10 + index * 2.8,
      ],
      scale: [5 + rand() * 2.2, 4.8 + rand() * 3.8, 4 + rand() * 2],
      color: ["#d5b4a0", "#c58e76", "#ddc0a9", "#ad7968",
        "#d8c3ab", "#c49775", "#dac8b6"][index],
      style: "industrial",
    });
  }
  for (let index = 0; index < 4; index += 1) {
    prop(props, scene, {
      kind: index % 2 ? "stack" : "tank",
      position: [6.8 + index * 1.7, 1.6 + index * 0.15, -10.8],
      scale: [0.8 + index * 0.1, 3.2 + index * 0.4, 0.8 + index * 0.1],
      color: index % 2 ? "#6d7475" : "#a1a7a4",
    });
  }
  prop(props, scene, {
    kind: "train",
    position: [0, 0, -6.2],
    scale: [4.5, 1.2, 1.3],
    color: "#9c6849",
    path: { axis: "x", distance: 19, speed: 0.55, direction: 1 },
  });
  for (let index = 0; index < 8; index += 1) {
    prop(props, scene, {
      kind: "vehicle",
      position: [0.3, 0.42, 6.4],
      scale: index % 2 ? [1.8, 0.8, 0.95] : [2.4, 1.05, 1.1],
      color: ["#c27b3f", "#657d88", "#9f4f42"][index % 3],
      path: {
        axis: "x",
        distance: 15,
        speed: 0.68,
        direction: index % 2 ? 1 : -1,
      },
    });
  }
  // Each collector street has its own actual moving traffic route, not
  // decorative parked cars. The original debris-aware mover stays in charge.
  [-15.8, 17.8].forEach((z, street) => {
    for (let index = 0; index < 4; index += 1) {
      prop(props, scene, {
        kind: "vehicle",
        position: [0.3, 0.42, z],
        scale: index % 3 === 0 ? [2.35, 0.95, 1.02] : [1.75, 0.77, 0.94],
        color: ["#9e5847", "#a58e67", "#536b70", "#cf9254"][(index + street) % 4],
        path: {
          axis: "x",
          distance: 21,
          speed: 0.55 + index * 0.04,
          direction: index % 2 ? -1 : 1,
        },
      });
    }
  });
  [-19.6, -8.4, 15.6].forEach((x, street) => {
    for (let index = 0; index < 2; index += 1) {
      prop(props, scene, {
        kind: "vehicle",
        position: [x, 0.42, 0.6],
        scale: [1.76, 0.78, 0.96],
        color: ["#8c9c92", "#b46d4c", "#536976"][(index + street) % 3],
        path: {
          axis: "z",
          distance: 16,
          speed: 0.58 + street * 0.05,
          direction: index ? -1 : 1,
        },
      });
    }
  });
  // V3: pedestrian routes are created after the roads have been scaled;
  // they are not random world-space X paths through the traffic lanes.
  // Lamps and street furniture follow kerbs rather than hovering between
  // buildings. Smaller planting and market goods add street-level scale.
  for (const z of [-15.8, 6.4, 17.8]) {
    for (const x of [-16, -2.5, 9.6, 22]) {
      prop(props, scene, {
        kind: "lamp",
        position: [x, 0, z + 2.9],
        scale: [0.3, 3.7, 0.3],
        color: "#595d59",
      });
    }
  }
  for (const [x, z] of [[-23, -10.7], [-23, 12.3], [22.3, -10], [21.8, 12.8]] as const) {
    prop(props, scene, {
      kind: "tree",
      position: [x, 0, z],
      scale: [0.85, 1, 0.85],
      color: "#7d906e",
    });
  }
  // V4 M1: remove V3 staging crates with X-braced faces from the hero
  // perimeter. They were decorative district props, not structural supports.
  // Fire escapes are now attached in building-local coordinates by the
  // IndustrialArchitectureDetails kit, not dropped into empty world space.
  [-16, 19.6].forEach((x) =>
    prop(props, scene, {
      kind: "utility-pole",
      position: [x, 0, 9.15],
      scale: [8.8, 4.2, 1],
      color: "#4b4641",
    }),
  );
  return { surfaces, props, overviewDistance: 44 };
}

function civicEnvironment(scene: ScenePreset) {
  const surfaces: EnvironmentSurface[] = [];
  const props: EnvironmentProp[] = [];
  const rand = seeded(scene.seed + 31);
  surface(
    surfaces,
    scene,
    "plaza",
    [3.2, 0.035, 0.25],
    [19, 0.06, 9.5],
    "#c8c2b8",
  );
  surface(surfaces, scene, "road", [0, 0.028, 8.8], [84, 0.05, 2.8], "#777d7e");
  surface(
    surfaces,
    scene,
    "road",
    [-8.5, 0.03, -1],
    [2.7, 0.05, 76],
    "#777d7e",
  );
  surface(surfaces, scene, "water", [17, 0.025, -8], [7, 0.04, 76], "#6f9ea4");
  prop(props, scene, {
    kind: "fountain",
    position: [-4.5, 0.35, 1.2],
    scale: [1.7, 1.7, 1.7],
    color: "#8caaa9",
  });
  for (let index = 0; index < 8; index += 1) {
    prop(props, scene, {
      kind: index % 2 ? "tree" : "lamp",
      position: [
        -6.8 + (index % 4) * 4.5,
        0,
        -4.8 + Math.floor(index / 4) * 11.8,
      ],
      scale: [0.8, 1, 0.8],
      color: index % 2 ? "#6f805f" : "#606869",
    });
  }
  for (let index = 0; index < 6; index += 1) {
    prop(props, scene, {
      kind: "bench",
      position: [-6 + index * 2.4, 0.3, -4.2],
      scale: [1.2, 0.6, 0.5],
      color: "#765f4a",
    });
  }
  for (let index = 0; index < 18; index += 1) {
    const axis = index % 3 === 0 ? "z" : "x";
    const px = -5.6 + (index % 6) * 2.9 + (rand() - 0.5) * 1.1;
    const pz = -3.8 + Math.floor(index / 6) * 4.5 + (rand() - 0.5) * 0.9;
    prop(props, scene, {
      kind: "pedestrian",
      position: [px, 0, Math.min(6.1, Math.max(-4.1, pz))],
      scale: [1, 1, 1],
      color: ["#596c7a", "#9a6657", "#77805f", "#5d596f"][index % 4],
      path: {
        axis,
        distance: 2.0 + (index % 4) * 0.75,
        speed: 0.22 + (index % 5) * 0.03,
        direction: index % 2 ? 1 : -1,
      },
    });
  }
  for (let index = 0; index < 5; index += 1) {
    prop(props, scene, {
      kind: "vehicle",
      position: [0, 0.4, 8.8],
      scale: [1.55, 0.72, 0.88],
      color: ["#5d7180", "#8c5a50", "#d0a04f"][index % 3],
      path: {
        axis: "x",
        distance: 38,
        speed: 0.7,
        direction: index % 2 ? -1 : 1,
      },
    });
  }
  [
    [-13, -8, 6.2, 5.2],
    [15, -7, 7.2, 5.8],
    [-14, 7, 6.6, 4.8],
  ].forEach(([x, z, width, height], index) =>
    prop(props, scene, {
      kind: "building",
      position: [x, height / 2, z],
      scale: [width, height, 4.8],
      color: index % 2 ? "#aaa399" : "#967260",
      style: "civic",
    }),
  );
  [-5.8, -3.2, -0.6, 2, 4.6, 7.2].forEach((x) =>
    prop(props, scene, {
      kind: "bollard",
      position: [x, 0, 6.85],
      scale: [0.3, 0.8, 0.3],
      color: "#454c4e",
    }),
  );
  return { surfaces, props, overviewDistance: 34 };
}

function metroEnvironment(scene: ScenePreset) {
  const surfaces: EnvironmentSurface[] = [];
  const props: EnvironmentProp[] = [];
  const rand = seeded(scene.seed + 37);
  surface(
    surfaces,
    scene,
    "plaza",
    [3.2, 0.025, 0],
    [10.8, 0.05, 8.4],
    "#bfc4c2",
  );
  [-8, 8, 18].forEach((z) =>
    surface(surfaces, scene, "road", [2, 0.035, z], [230, 0.06, 3.5], "#626b6e"),
  );
  [-5, 10.5, 20].forEach((x) =>
    surface(surfaces, scene, "road", [x, 0.038, 3], [3.4, 0.06, 220], "#626b6e"),
  );
  surface(surfaces, scene, "rail", [2, 0.045, -12], [230, 0.25, 1.8], "#50595d");
  const towerSites: Array<[number, number]> = [
    // Deep north skyline row (behind rail corridor, fills rear-center & rear-right)
    [-25, -24],
    [-14, -24],
    [-3, -24],
    [8, -24],
    [19, -24],
    [29, -24],
    // North commercial row (immediately behind rail corridor)
    [-25, -16.8],
    [-17, -16.8],
    [-8, -16.8],
    [3.5, -16.8],
    [15, -16.8],
    [26, -16.8],
    // West commercial blocks
    [-25, -3],
    [-25, 3],
    [-16, -3.5],
    [-16, 2.5],
    // Foreground south-west, south-center, and south-east blocks (between z=8 and z=18 avenues)
    [-25, 13.0],
    [-16.5, 13.0],
    [-11.2, 13.0],
    [-0.8, 13.0],
    [5.8, 13.0],
    [15.2, 13.0],
    [26, 13.0],
    // East commercial blocks
    [15.5, -3.2],
    [15.5, 2.8],
    [26, -3],
    [26, 3],
    // Outer south framing blocks (south of z=18 road)
    [-24, 24],
    [-13, 24],
    [2.6, 24],
    [15, 24],
    [26, 24],
  ];
  towerSites.forEach(([x, z], index) => {
    // Keep surrounding towers varied yet strictly subordinate to the 37.6m 20-storey landmark
    // Keep south foreground blocks slightly lower (4.6–7.4m) so they frame the 20-storey landmark cleanly without obscuring its lobby
    const isForegroundSouth = z > 10 && z < 16 && Math.abs(x - 3.2) < 12;
    const height = isForegroundSouth ? 4.4 + rand() * 2.4 : 5.8 + rand() * 5.4;
    prop(props, scene, {
      kind: "building",
      position: [x, height / 2, z],
      scale: [
        isForegroundSouth ? 4.4 + rand() * 1.4 : 4.2 + rand() * 2.5,
        height,
        isForegroundSouth ? 3.4 + rand() * 0.8 : 3.9 + rand() * 2.3,
      ],
      color: ["#73878e", "#9a9d99", "#5f7881", "#8c8378"][index % 4],
      style: "metro",
    });
  });
  prop(props, scene, {
    kind: "train",
    position: [0, 0.1, -12],
    scale: [5.8, 1.05, 1.2],
    color: "#d2a044",
    path: { axis: "x", distance: 42, speed: 1.15, direction: 1 },
  });
  for (let index = 0; index < 16; index += 1) {
    const lane = index % 2 ? 8 : -8;
    prop(props, scene, {
      kind: "vehicle",
      position: [0, 0.4, lane],
      scale: index % 5 === 0 ? [2.4, 0.95, 1.05] : [1.45, 0.65, 0.82],
      color: ["#b85944", "#4f7483", "#d1a54c", "#6c775f"][index % 4],
      path: {
        axis: "x",
        distance: 40,
        speed: 0.88,
        direction: index % 2 ? 1 : -1,
      },
    });
  }
  // Varied sidewalk & plaza walkways around the Metro podium and outer blocks —
  // strictly off active vehicle lanes (z = ±8, 18; x = -5, 10.5, 20) and rail (z = -12).
  const metroWalkways: Array<{
    x: number;
    z: number;
    axis: "x" | "z";
    distance: number;
    speed: number;
    direction: 1 | -1;
  }> = [
    // Front plaza promenade (between podium z≈2.6 and south avenue z=8)
    { x: -0.2, z: 4.35, axis: "x", distance: 2.8, speed: 0.27, direction: 1 },
    { x: 3.1, z: 4.95, axis: "x", distance: 3.4, speed: 0.31, direction: -1 },
    { x: 5.6, z: 4.25, axis: "x", distance: 2.4, speed: 0.24, direction: 1 },
    { x: 1.2, z: 5.35, axis: "x", distance: 3.1, speed: 0.34, direction: -1 },
    // Rear plaza promenade (between podium z≈-2.6 and north avenue z=-8)
    { x: 0.4, z: -4.45, axis: "x", distance: 2.9, speed: 0.28, direction: 1 },
    { x: 4.6, z: -5.15, axis: "x", distance: 3.2, speed: 0.33, direction: -1 },
    { x: 2.3, z: -4.15, axis: "x", distance: 2.2, speed: 0.25, direction: 1 },
    // West & east plaza side promenades (off x=-5 and x=10.5 avenues)
    { x: -1.9, z: 0.8, axis: "z", distance: 2.7, speed: 0.29, direction: 1 },
    { x: -1.3, z: -1.1, axis: "z", distance: 2.5, speed: 0.26, direction: -1 },
    { x: 7.4, z: 1.2, axis: "z", distance: 2.8, speed: 0.32, direction: -1 },
    { x: 8.1, z: -0.9, axis: "z", distance: 2.4, speed: 0.27, direction: 1 },
    // Outer south block sidewalk (curbside promenades between z=8 and z=18 roads, clear of mid-block towers)
    { x: -10.5, z: 10.35, axis: "x", distance: 3.2, speed: 0.30, direction: 1 },
    { x: 2.4, z: 10.45, axis: "x", distance: 3.8, speed: 0.35, direction: -1 },
    { x: 14.5, z: 10.35, axis: "x", distance: 3.0, speed: 0.28, direction: 1 },
    { x: -11.2, z: 15.65, axis: "x", distance: 2.9, speed: 0.25, direction: -1 },
    { x: 14.8, z: 15.65, axis: "x", distance: 3.1, speed: 0.31, direction: 1 },
    // Outer west & east commercial block sidewalks
    { x: -8.6, z: 2.2, axis: "z", distance: 2.6, speed: 0.29, direction: 1 },
    { x: -8.1, z: -2.0, axis: "z", distance: 2.9, speed: 0.33, direction: -1 },
    { x: 13.4, z: 1.8, axis: "z", distance: 2.7, speed: 0.26, direction: -1 },
    { x: 13.9, z: -2.3, axis: "z", distance: 3.0, speed: 0.30, direction: 1 },
    // Commuter shelter walkway (safely south of z=-12 rail at z=-10.2)
    { x: -8.2, z: -10.15, axis: "x", distance: 2.1, speed: 0.24, direction: 1 },
    { x: -6.8, z: -10.35, axis: "x", distance: 1.9, speed: 0.27, direction: -1 },
  ];
  metroWalkways.forEach((walk, index) => {
    prop(props, scene, {
      kind: "pedestrian",
      position: [walk.x, 0, walk.z],
      scale: [1, 1, 1],
      color: ["#5a6c78", "#9b6257", "#6f7d5c", "#6f5e7f"][index % 4],
      path: {
        axis: walk.axis,
        distance: walk.distance,
        speed: walk.speed,
        direction: walk.direction,
      },
    });
  });
  for (let index = 0; index < 16; index += 1) {
    prop(props, scene, {
      kind: "lamp",
      position: [-15 + index * 2.1, 0, index % 2 ? -5.7 : 5.7],
      scale: [1, 1, 1],
      color: "#565f62",
    });
  }
  [-1.5, 1, 5.4, 7.8].forEach((x, index) => {
    prop(props, scene, {
      kind: index % 2 ? "bench" : "tree",
      position: [x, 0, index < 2 ? -4.6 : 4.6],
      scale: index % 2 ? [1.3, 0.62, 0.5] : [0.7, 0.9, 0.7],
      color: index % 2 ? "#6e5d4e" : "#6c8365",
    });
  });
  return { surfaces, props, overviewDistance: 40 };
}

export type FootprintXZ = {
  minX: number;
  maxX: number;
  minZ: number;
  maxZ: number;
};

export const footprintXZ = (
  position: Vec3,
  scale: Vec3,
  rotation = 0,
  padding = 0,
): FootprintXZ => {
  const cosine = Math.abs(Math.cos(rotation));
  const sine = Math.abs(Math.sin(rotation));
  const halfX = (scale[0] * cosine + scale[2] * sine) / 2 + padding;
  const halfZ = (scale[0] * sine + scale[2] * cosine) / 2 + padding;
  return {
    minX: position[0] - halfX,
    maxX: position[0] + halfX,
    minZ: position[2] - halfZ,
    maxZ: position[2] + halfZ,
  };
};

const footprintsOverlap = (first: FootprintXZ, second: FootprintXZ) =>
  first.minX < second.maxX &&
  first.maxX > second.minX &&
  first.minZ < second.maxZ &&
  first.maxZ > second.minZ;

const activeBuildingFootprint = (scene: ScenePreset): FootprintXZ =>
  createLegacyBuilding(scene).reduce<FootprintXZ>(
    (bounds, buildingPart) => ({
      minX: Math.min(
        bounds.minX,
        buildingPart.position[0] - buildingPart.scale[0] / 2,
      ),
      maxX: Math.max(
        bounds.maxX,
        buildingPart.position[0] + buildingPart.scale[0] / 2,
      ),
      minZ: Math.min(
        bounds.minZ,
        buildingPart.position[2] - buildingPart.scale[2] / 2,
      ),
      maxZ: Math.max(
        bounds.maxZ,
        buildingPart.position[2] + buildingPart.scale[2] / 2,
      ),
    }),
    {
      minX: Number.POSITIVE_INFINITY,
      maxX: Number.NEGATIVE_INFINITY,
      minZ: Number.POSITIVE_INFINITY,
      maxZ: Number.NEGATIVE_INFINITY,
    },
  );

const centeredFrontageOffsets = (length: number, step: number) => {
  const offsets = [0];
  const limit = Math.max(0, length / 2 - step * 0.55);
  for (let offset = step; offset <= limit; offset += step) {
    offsets.push(offset, -offset);
  }
  return offsets;
};

function placeFrontageBuildings(
  scene: ScenePreset,
  surfaces: EnvironmentSurface[],
  sourceBuildings: EnvironmentProp[],
  reservedProps: EnvironmentProp[],
) {
  const desiredCount: Record<SceneId, number> = {
    homestead: 6,
    village: 12,
    industrial: 19,
    civic: 9,
    metro: 16,
  };
  const style: NonNullable<EnvironmentProp["style"]> =
    scene.id === "homestead"
      ? "farm"
      : scene.id === "village"
        ? "machiya"
        : scene.id;
  const colors: Record<SceneId, string[]> = {
    homestead: ["#8a8177", "#a49a8c", "#756e66"],
    village: ["#8f806e", "#b0a08d", "#74695d"],
    industrial: ["#c69a7b", "#e1c8aa", "#aa7767", "#d0ae92", "#bc8873"],
    civic: ["#9b7565", "#aaa49a", "#82675c"],
    metro: ["#627b84", "#8a9495", "#516d78"],
  };
  const baseSize: Record<SceneId, Vec3> = {
    homestead: [7.4, 5.2, 5.8],
    village: [6.2, 6.4, 5.1],
    industrial: [6.7, 8.8, 5.6],
    civic: [8.4, 8.8, 6.8],
    metro: [7.2, 11.2, 7.2],
  };
  const random = seeded(scene.seed + 911);
  const candidates = sourceBuildings.slice(0, desiredCount[scene.id]);
  while (candidates.length < desiredCount[scene.id]) {
    const index = candidates.length;
    const size = baseSize[scene.id];
    candidates.push({
      id: `${scene.id}-frontage-candidate-${index}`,
      kind: "building",
      position: [0, 0, 0],
      scale: [
        size[0] * (0.82 + random() * 0.34),
        size[1] * (0.78 + random() * 0.48),
        size[2] * (0.82 + random() * 0.3),
      ],
      rotation: 0,
      color: colors[scene.id][index % colors[scene.id].length],
      delay: 0.18 + index * 0.028,
      style,
    });
  }

  const infrastructure = surfaces.map((item) =>
    footprintXZ(item.position, item.scale, item.rotation, 0.55),
  );
  reservedProps
    .filter((item) => item.kind === "field")
    .forEach((item) =>
      infrastructure.push(
        footprintXZ(item.position, item.scale, item.rotation, 0.4),
      ),
    );
  const heroFootprint = activeBuildingFootprint(scene);
  const occupied: FootprintXZ[] = [
    {
      minX: heroFootprint.minX - 2,
      maxX: heroFootprint.maxX + 2,
      minZ: heroFootprint.minZ - 2,
      maxZ: heroFootprint.maxZ + 2,
    },
  ];
  const roads = surfaces
    .filter((item) => item.kind === "road" || item.kind === "path")
    .sort(
      (first, second) =>
        Math.max(second.scale[0], second.scale[2]) -
        Math.max(first.scale[0], first.scale[2]),
    );
  const placed: EnvironmentProp[] = [];

  for (const candidate of candidates) {
    let placement: EnvironmentProp | null = null;
    for (const road of roads) {
      const alongX = road.scale[0] >= road.scale[2];
      const roadLength = alongX ? road.scale[0] : road.scale[2];
      const roadDepth = alongX ? road.scale[2] : road.scale[0];
      const frontageStep = Math.max(5.4, candidate.scale[0] + 1.2);
      const offsets = centeredFrontageOffsets(roadLength, frontageStep);
      const cosine = Math.cos(road.rotation);
      const sine = Math.sin(road.rotation);
      const along = alongX
        ? ([cosine, -sine] as const)
        : ([sine, cosine] as const);
      const outward = alongX
        ? ([sine, cosine] as const)
        : ([cosine, -sine] as const);

      for (const side of [-1, 1] as const) {
        const distance = roadDepth / 2 + candidate.scale[2] / 2 + 1.6;
        const rotation =
          road.rotation +
          (alongX
            ? side > 0
              ? Math.PI
              : 0
            : side > 0
              ? -Math.PI / 2
              : Math.PI / 2);
        const facing: NonNullable<EnvironmentProp["roadAccess"]>["facing"] =
          alongX ? (side > 0 ? "south" : "north") : side > 0 ? "west" : "east";

        for (const offset of offsets) {
          // Industrial plots are not evenly spaced city-grid stamps: varied
          // setbacks, partial alignments and rotated frontages create yard
          // gaps while the road, traffic and sidewalk graphs remain intact.
          const plotIndex = placed.length * 3 + candidates.indexOf(candidate);
          const jitter = scene.id === "industrial"
            ? Math.sin(plotIndex * 2.37 + offset * 0.31) * 0.92 : 0;
          const extraSetback = scene.id === "industrial"
            ? (Math.sin(plotIndex * 1.91 + side) + 1) * 0.59 : 0;
          const plotRotation = rotation + (scene.id === "industrial"
            ? Math.sin(plotIndex * 3.73) * 0.065 : 0);
          const position: Vec3 = [
            road.position[0] + along[0] * (offset + jitter) +
              outward[0] * (distance + extraSetback) * side,
            candidate.scale[1] / 2,
            road.position[2] + along[1] * (offset + jitter) +
              outward[1] * (distance + extraSetback) * side,
          ];
          const footprint = footprintXZ(
            position,
            candidate.scale,
            plotRotation,
            0.65,
          );
          if (infrastructure.some((item) => footprintsOverlap(footprint, item)))
            continue;
          if (occupied.some((item) => footprintsOverlap(footprint, item)))
            continue;

          occupied.push(footprint);
          placement = {
            ...candidate,
            id: `${scene.id}-frontage-building-${placed.length}`,
            position,
            rotation: plotRotation,
            roadAccess: { surfaceId: road.id, facing },
          };
          break;
        }
        if (placement) break;
      }
      if (placement) break;
    }
    if (placement) placed.push(placement);
  }

  return { placed, occupied };
}

/**
 * Construct raised sidewalks and foot traffic entirely inside individual
 * block-face corridors. Each corridor ends before a road junction: the
 * pedestrian loop never teleports through an intersection or wanders into a
 * vehicle lane. Crosswalk animation can be added later as a separate state.
 */
export function buildIndustrialSidewalks(surfaces: EnvironmentSurface[]) {
  const roads = surfaces.filter((item) => item.kind === "road");
  const horizontal = roads.filter((item) => item.scale[0] > item.scale[2]);
  const vertical = roads.filter((item) => item.scale[2] > item.scale[0]);
  const pavements: EnvironmentSurface[] = [];
  const pedestrians: EnvironmentProp[] = [];
  let blockNumber = 0;
  for (const road of horizontal) {
    const start = road.position[0] - road.scale[0] / 2 + 0.6;
    const end = road.position[0] + road.scale[0] / 2 - 0.6;
    const junctions = vertical
      .filter((crossRoad) =>
        Math.abs(road.position[2] - crossRoad.position[2]) <
        crossRoad.scale[2] / 2
      )
      .map((crossRoad) => ({
        start: crossRoad.position[0] - crossRoad.scale[0] / 2 - 1.25,
        end: crossRoad.position[0] + crossRoad.scale[0] / 2 + 1.25,
      }))
      .filter((cut) => cut.end > start && cut.start < end)
      .sort((a, b) => a.start - b.start);
    const intervals: Array<[number, number]> = [];
    let nextStart = start;
    for (const cut of junctions) {
      if (cut.start - nextStart > 5.5)
        intervals.push([nextStart, Math.min(end, cut.start)]);
      nextStart = Math.max(nextStart, cut.end);
    }
    if (end - nextStart > 5.5) intervals.push([nextStart, end]);
    for (const [a, b] of intervals) {
      const mid = (a + b) / 2;
      const width = b - a;
      for (const side of [-1, 1] as const) {
        // Building plots have 1.6m frontage clearance from the kerb.
        const z = road.position[2] + side * (road.scale[2] / 2 + 0.95);
        pavements.push({
          id: `industrial-sidewalk-${blockNumber}`,
          kind: "path",
          position: [mid, 0.105, z],
          scale: [width, 0.14, 1.05],
          rotation: 0,
          color: "#b4aa98",
        });
        // Stagger lanes, keep traffic visible without 100 per-frame agents.
        if (blockNumber % 2 === 0 || blockNumber < 8) {
          const walkerCount = blockNumber % 3 === 0 ? 2 : 1;
          for (let i = 0; i < walkerCount; i++) {
            pedestrians.push({
              id: `industrial-sidewalk-walker-${blockNumber}-${i}`,
              kind: "pedestrian",
              position: [mid, 0, z],
              scale: [0.84, 0.92, 0.84],
              rotation: 0,
              color: (blockNumber + i) % 3 === 0 ? "#b1784f" :
                (blockNumber + i) % 3 === 1 ? "#5d6b70" : "#b0a48a",
              delay: (blockNumber % 6) * 0.16,
              path: {
                axis: "x",
                distance: width / 2 - 0.7,
                speed: 0.36 + (blockNumber % 4) * 0.04,
                direction: i % 2 === 0 ? 1 : -1,
              },
            });
          }
        }
        blockNumber++;
      }
    }
  }
  return { pavements, pedestrians };
}

export function createEnvironment(scene: ScenePreset): EnvironmentLayout {
  if (scene.id === "civic") return createCivicEnvironment();
  const layout = createLegacyEnvironment(scene);
  return scene.id === "metro" ? metroDistrictLayout(layout) : layout;
}

/** Legacy layout remains available to tests and migration tools. */
export function createLegacyEnvironment(scene: ScenePreset): EnvironmentLayout {
  let layout: EnvironmentLayout;
  switch (scene.id) {
    case "homestead":
      layout = homesteadEnvironment(scene);
      break;
    case "village":
      layout = villageEnvironment(scene);
      break;
    case "industrial":
      layout = industrialEnvironment(scene);
      break;
    case "civic":
      layout = civicEnvironment(scene);
      break;
    case "metro":
      layout = metroEnvironment(scene);
      break;
  }

  const spread = scene.id === "metro" ? 1.7 : 1.58;
  const scalePosition = (position: Vec3): Vec3 => [
    BUILDING_X + (position[0] - BUILDING_X) * spread,
    position[1],
    position[2] * spread,
  ];
  const surfaces = layout.surfaces.map((item) => ({
    ...item,
    position: scalePosition(item.position),
    scale: [
      item.scale[0] * spread,
      item.scale[1],
      item.scale[2] * spread,
    ] as Vec3,
  }));
  const props: EnvironmentProp[] = layout.props.map((item) => {
    const landmark = item.kind === "building";
    const terrain = item.kind === "mountain" || item.kind === "field";
    const verticalScale = landmark ? 1.35 : terrain ? 1.18 : 1;
    const horizontalScale = landmark ? 1.22 : terrain ? 1.3 : 1;
    const scaledPosition = scalePosition(item.position);
    return {
      ...item,
      position: [
        scaledPosition[0],
        item.position[1] * verticalScale,
        scaledPosition[2],
      ] as Vec3,
      scale: [
        item.scale[0] * horizontalScale,
        item.scale[1] * verticalScale,
        item.scale[2] * horizontalScale,
      ] as Vec3,
      path: item.path
        ? { ...item.path, distance: item.path.distance * spread }
        : undefined,
    };
  });
  alignRailsToTrainRoutes(surfaces, props);

  const sourceBuildings = props.filter((item) => item.kind === "building");
  const nonBuildings = props.filter(
    (item) => item.kind !== "building" && item.kind !== "fire-escape",
  );
  const frontage = placeFrontageBuildings(
    scene,
    surfaces,
    sourceBuildings,
    nonBuildings,
  );
  const clearNonBuildings = nonBuildings.filter((item) => {
    if (item.path) return true;
    const footprint = footprintXZ(
      item.position,
      item.scale,
      item.rotation,
      0.15,
    );
    return !frontage.occupied.some((building) =>
      footprintsOverlap(footprint, building),
    );
  });

  const districtProps = [...clearNonBuildings, ...frontage.placed];
  if (scene.id === "industrial") {
    const sidewalkGraph = buildIndustrialSidewalks(surfaces);
    surfaces.push(...sidewalkGraph.pavements);
    districtProps.push(...sidewalkGraph.pedestrians);
    // Populate real pavement strips AFTER assigning building plots. This
    // prevents trees, lamps and benches being silently removed by the
    // frontage generator when their original seeded plots were occupied.
    const junctions = surfaces.filter(
      (item) => item.kind === "road" && item.scale[0] < item.scale[2],
    );
    for (const road of surfaces.filter(
      (item) => item.kind === "road" && item.scale[0] > item.scale[2],
    )) {
      for (
        let x = road.position[0] - road.scale[0] * 0.43;
        x < road.position[0] + road.scale[0] * 0.44;
        x += 12.5
      ) {
        if (
          junctions.some(
            (junction) =>
              Math.abs(x - junction.position[0]) <
              junction.scale[0] / 2 + 2.7,
          )
        ) continue;
        const position: Vec3 = [
          x,
          0,
          road.position[2] + road.scale[2] / 2 + 0.52,
        ];
        const footprint = footprintXZ(position, [0.25, 3.6, 0.25], 0, 0.12);
        if (
          frontage.occupied.some((bounds) =>
            footprintsOverlap(bounds, footprint),
          )
        ) continue;
        districtProps.push({
          id: `${scene.id}-streetlamp-${districtProps.length}`,
          kind: "lamp",
          position,
          scale: [0.3, 3.6, 0.3],
          rotation: 0,
          color: "#6b6d65",
          delay: 0,
        });
      }
    }
  }

  return {
    surfaces,
    props: districtProps,
    overviewDistance: layout.overviewDistance * 1.9,
  };
}

const RIG_OBSTACLES = new Set<EnvironmentProp["kind"]>([
  "building",
  "market",
  "tank",
  "stack",
  "fountain",
  "mountain",
  "fire-escape",
]);

// Rig-local [x, z] points each parked rig occupies, matching the actor
// models in DestructionLab (crane: tracks and boom; crusher: body and mast).
export const RIG_FOOTPRINTS = {
  crane: [
    ...[7.05, 8.8, 10.55].flatMap((x) =>
      [3.03, 4.1, 5.17].map((z) => [x, z] as const),
    ),
    [7.57, 2.73],
    [6.7, 1.39],
    [5.8, 0],
  ],
  crusher: [4.8, 6.35, 7.9].flatMap((x) =>
    [-1.45, 0, 1.45].map((z) => [x, z] as const),
  ),
} satisfies Record<string, ReadonlyArray<readonly [number, number]>>;

/**
 * Heading (yaw about Y) for a tool rig parked beside `target`. Tries the
 * camera-facing heading first, then the nearest headings within 90 degrees,
 * and returns the first where every rig-local [x, z] sample point stays clear
 * of the neighbouring buildings and of the target building itself. Falls
 * back to the preferred heading when nothing is clear.
 */
export function clearRigYaw(
  scene: ScenePreset,
  target: Vec3,
  preferredYaw: number,
  samples: ReadonlyArray<readonly [number, number]>,
) {
  const obstacles = createEnvironment(scene)
    .props.filter((item) => RIG_OBSTACLES.has(item.kind))
    .map((item) => footprintXZ(item.position, item.scale, item.rotation, 0.3));
  const parts = createBuilding(scene);
  obstacles.push({
    minX: Math.min(...parts.map((p) => p.position[0] - p.scale[0] / 2)),
    maxX: Math.max(...parts.map((p) => p.position[0] + p.scale[0] / 2)),
    minZ: Math.min(...parts.map((p) => p.position[2] - p.scale[2] / 2)),
    maxZ: Math.max(...parts.map((p) => p.position[2] + p.scale[2] / 2)),
  });
  const step = Math.PI / 8;
  for (const k of [0, 1, -1, 2, -2, 3, -3, 4, -4]) {
    const yaw = preferredYaw + k * step;
    const cos = Math.cos(yaw);
    const sin = Math.sin(yaw);
    const blocked = samples.some(([localX, localZ]) => {
      const x = target[0] + localX * cos + localZ * sin;
      const z = target[2] - localX * sin + localZ * cos;
      return obstacles.some(
        (box) => x > box.minX && x < box.maxX && z > box.minZ && z < box.maxZ,
      );
    });
    if (!blocked) return yaw;
  }
  return preferredYaw;
}

export const toolLabels: Record<ToolId, string> = {
  hammer: "Hammer",
  "wrecking-ball": "Wrecking ball",
  dynamite: "Dynamite",
  crusher: "Hydraulic crusher",
  plasma: "Plasma cutter",
};
