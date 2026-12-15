import type { BuildingMaterial, BuildingPartSpec, PartShape, Vec3 } from "@/lib/destruction";

export type MetroBox = {
  readonly role: "mass" | "trim" | "glazing" | "light" | "facade";
  readonly position: Vec3;
  readonly scale: Vec3;
  readonly yaw?: number;
  readonly color: string;
};

const CX = 3.2;

export const METRO_LANDMARK_STOREYS = 20;

type TierSpec = {
  readonly width: number;
  readonly depth: number;
  readonly floorH: number;
  readonly frontBays: number;
  readonly sideBays: number;
  readonly colSize: number;
  readonly midFrontCols: boolean;
  readonly midSideCols: boolean;
  readonly slabThickness: number;
  readonly glassTint: string;
  readonly slabColor: string;
};

function tierForFloor(f: number): TierSpec {
  if (f === 0) {
    // Double-height ceremonial grand lobby
    return {
      width: 12.4,
      depth: 9.6,
      floorH: 2.04,
      frontBays: 3,
      sideBays: 2,
      colSize: 0.46,
      midFrontCols: true,
      midSideCols: true,
      slabThickness: 0.34,
      glassTint: "#6b9aa8",
      slabColor: "#d5d9d5",
    };
  }
  if (f === 1) {
    // Mezzanine podium crown floor
    return {
      width: 12.4,
      depth: 9.6,
      floorH: 1.5,
      frontBays: 3,
      sideBays: 2,
      colSize: 0.44,
      midFrontCols: true,
      midSideCols: true,
      slabThickness: 0.38,
      glassTint: "#5f8c9b",
      slabColor: "#c4cbc9",
    };
  }
  if (f < 8) {
    // Lower corporate shaft (Floors 3–8): thicker reinforced plates for 18-storey load path
    return {
      width: 11.0,
      depth: 8.4,
      floorH: 1.48,
      frontBays: 3,
      sideBays: 2,
      colSize: 0.38,
      midFrontCols: true,
      midSideCols: true,
      slabThickness: f < 5 ? 0.38 : 0.34,
      glassTint: "#568392",
      slabColor: f % 2 === 0 ? "#d2d7d4" : "#c4cac8",
    };
  }
  if (f < 14) {
    // Mid setback terrace shaft (Floors 9–14)
    return {
      width: 9.4,
      depth: 7.2,
      floorH: 1.46,
      frontBays: 2,
      sideBays: 2,
      colSize: 0.34,
      midFrontCols: true,
      midSideCols: false,
      slabThickness: f === 13 ? 0.34 : 0.26,
      glassTint: "#4e7b8c",
      slabColor: f % 2 === 0 ? "#ced4d2" : "#c0c7c6",
    };
  }
  if (f < 18) {
    // Upper executive tower (Floors 15–18)
    return {
      width: 7.8,
      depth: 6.0,
      floorH: 1.44,
      frontBays: 2,
      sideBays: 1,
      colSize: 0.3,
      midFrontCols: false,
      midSideCols: false,
      slabThickness: f === 17 ? 0.32 : 0.25,
      glassTint: "#5d8da0",
      slabColor: f % 2 === 0 ? "#cbd2d1" : "#bcc4c4",
    };
  }
  // Glazed architectural crown lantern (Floors 19–20)
  return {
    width: 6.2,
    depth: 4.8,
    floorH: 1.48,
    frontBays: 2,
    sideBays: 1,
    colSize: 0.28,
    midFrontCols: false,
    midSideCols: false,
    slabThickness: 0.34,
    glassTint: "#72a4b6",
    slabColor: "#c5cdcd",
  };
}

/**
 * Signature 20-storey Metro Core architectural landmark tower (~37.6m to spire tip).
 * Features a ceremonial granite podium with entrance canopy, 4 distinct architectural
 * setbacks, structural steel perimeter framing, continuous concrete elevator core,
 * reinforced floor slabs, individually destructible curtain-wall panes, and a
 * mechanical crown penthouse with braced spire.
 */
export function createMetroHero(): BuildingPartSpec[] {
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
      id: `metro-${slug}-${seq++}`,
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

  const podiumStone = "#8e9597";
  const steelDark = "#273239";
  const steelBronze = "#455159";
  const coreConcrete = "#778084";

  // Ceremonial granite podium plinth & stepped front entrance
  add("foundation-podium", "foundation", [0, 0.38, 0], [13.4, 0.76, 10.6], podiumStone, "concrete", 0, "box", 6);
  add("step-low", "foundation", [0, 0.12, 5.95], [5.4, 0.24, 0.85], "#b2b7b6", "stone", 0, "box", 3);
  add("step-mid", "foundation", [0, 0.3, 5.56], [5.4, 0.36, 0.68], "#bfc4c2", "stone", 0, "box", 3);
  add("step-top", "foundation", [0, 0.52, 5.24], [5.4, 0.44, 0.54], "#cbd0ce", "stone", 0, "box", 3);

  // Projecting ceremonial steel-and-glass entrance canopy on twin portal piers
  add("canopy-col-l", "column", [-2.35, 2.08, 5.42], [0.3, 2.74, 0.3], steelBronze, "steel", 1, "box", 2);
  add("canopy-col-r", "column", [2.35, 2.08, 5.42], [0.3, 2.74, 0.3], steelBronze, "steel", 1, "box", 2);
  add("canopy-deck", "beam", [0, 3.56, 5.38], [5.5, 0.24, 1.85], steelDark, "steel", 2, "box", 4);

  let cursorY = 0.76;

  for (let f = 0; f < METRO_LANDMARK_STOREYS; f++) {
    const tier = tierForFloor(f);
    const { width, depth, floorH, frontBays, sideBays, colSize, slabThickness } = tier;
    const y0 = cursorY;
    const colH = floorH - slabThickness * 0.45;
    const colY = y0 + floorH * 0.5;
    const slabY = y0 + floorH;
    const level = f + 1;

    // Perimeter steel columns
    const hw = width / 2 - colSize * 0.55;
    const hd = depth / 2 - colSize * 0.55;
    const colXs = tier.midFrontCols ? [-hw, -hw * 0.34, hw * 0.34, hw] : [-hw, hw];
    for (const x of colXs) {
      add(`col-f-${f}`, "column", [x, colY, hd], [colSize, colH, colSize], steelDark, "steel", level, "box", 2);
      add(`col-r-${f}`, "column", [x, colY, -hd], [colSize, colH, colSize], steelDark, "steel", level, "box", 2);
    }
    if (tier.midSideCols) {
      add(`col-sl-${f}`, "column", [-hw, colY, 0], [colSize, colH, colSize], steelDark, "steel", level, "box", 2);
      add(`col-sr-${f}`, "column", [hw, colY, 0], [colSize, colH, colSize], steelDark, "steel", level, "box", 2);
    }

    // Continuous interior reinforced-concrete structural core (fits inside every setback tier)
    const coreThick = f < 8 ? 0.44 : f < 14 ? 0.38 : 0.34;
    add(`core-w-${f}`, "wall", [-1.32, colY, -0.25], [coreThick, colH, 2.35], coreConcrete, "concrete", level, "box", 3);
    add(`core-e-${f}`, "wall", [1.32, colY, -0.25], [coreThick, colH, 2.35], coreConcrete, "concrete", level, "box", 3);
    if (f < 14 || f % 2 === 0) {
      add(`core-n-${f}`, "wall", [0, colY, -1.32], [2.42, colH, coreThick], coreConcrete, "concrete", level, "box", 3);
    }

    // Individually destructible curtain-wall glass bays (front/rear + left/right)
    const glassH = floorH - slabThickness - 0.08;
    const frontBayW = (width - colSize * 2 - 0.16) / frontBays;
    for (let b = 0; b < frontBays; b++) {
      const bx = -width / 2 + colSize + 0.08 + (b + 0.5) * frontBayW;
      add(
        `glass-f-${f}-${b}`,
        "window",
        [bx, colY, depth / 2 - 0.05],
        [frontBayW - 0.14, glassH, 0.09],
        tier.glassTint,
        "glass",
        level,
        "glass",
        4,
      );
      add(
        `glass-r-${f}-${b}`,
        "window",
        [bx, colY, -depth / 2 + 0.05],
        [frontBayW - 0.14, glassH, 0.09],
        tier.glassTint,
        "glass",
        level,
        "glass",
        4,
      );
    }

    const sideBayD = (depth - colSize * 2 - 0.16) / sideBays;
    for (let b = 0; b < sideBays; b++) {
      const bz = -depth / 2 + colSize + 0.08 + (b + 0.5) * sideBayD;
      add(
        `glass-l-${f}-${b}`,
        "window",
        [-width / 2 + 0.05, colY, bz],
        [0.09, glassH, sideBayD - 0.14],
        tier.glassTint,
        "glass",
        level,
        "glass",
        4,
      );
      add(
        `glass-ri-${f}-${b}`,
        "window",
        [width / 2 - 0.05, colY, bz],
        [0.09, glassH, sideBayD - 0.14],
        tier.glassTint,
        "glass",
        level,
        "glass",
        4,
      );
    }

    // Reinforced-concrete floor plate or roof deck
    if (f === METRO_LANDMARK_STOREYS - 1) {
      add(
        "roof-slab",
        "roof",
        [0, slabY, 0],
        [width + 0.34, 0.38, depth + 0.34],
        "#b2bab9",
        "concrete",
        level + 1,
        "box",
        6,
      );
    } else {
      add(
        `slab-${f}`,
        "slab",
        [0, slabY, 0],
        [width + 0.24, slabThickness, depth + 0.24],
        tier.slabColor,
        "concrete",
        level,
        "box",
        5,
      );
    }

    cursorY = slabY;
  }

  // Signature rooftop mechanical penthouse, chillers, crown plinth, and twin-tier spire
  const roofTopY = cursorY + 0.19;
  add("roof-penthouse", "detail", [0, roofTopY + 0.92, -0.25], [3.8, 1.84, 2.9], "#7b868b", "steel", 21, "box", 4);
  add("roof-penthouse-cap", "detail", [0, roofTopY + 1.94, -0.25], [4.1, 0.22, 3.2], steelDark, "steel", 21, "box", 3);
  add("roof-hvac-l", "detail", [-2.25, roofTopY + 0.42, 0.75], [1.25, 0.82, 1.15], "#99a2a5", "steel", 21, "box", 3);
  add("roof-hvac-r", "detail", [2.25, roofTopY + 0.38, 0.75], [1.18, 0.74, 1.05], "#8c9699", "steel", 21, "box", 3);
  add("roof-spire-base", "detail", [0, roofTopY + 2.65, -0.25], [1.45, 1.24, 1.45], steelBronze, "steel", 22, "box", 3);
  add("roof-spire-lower", "detail", [0, roofTopY + 4.35, -0.25], [0.46, 2.2, 0.46], "#46555e", "steel", 22, "box", 2);
  add("roof-spire-mast", "detail", [0, roofTopY + 6.05, -0.25], [0.18, 2.5, 0.18], "#9fb0b7", "steel", 23, "cylinder", 2);

  return parts;
}

const SETBACK_TRANSITION_LEVELS = new Set([2, 8, 14, 18]);

/**
 * Owner-bound curtain-wall mullions, sculpted vertical facade fins, setback terrace
 * copings, dark spandrel reveals, and warm interior office lighting strips.
 * Automatically disappears the instant its owning destructible part fractures.
 */
export function metroHeroAccents(
  parts: readonly BuildingPartSpec[],
  fractures: Readonly<Record<string, unknown>>,
  revisions: Readonly<Record<string, number>>,
): MetroBox[] {
  const boxes: MetroBox[] = [];
  for (const part of parts) {
    if (fractures[part.id] || (revisions[part.id] ?? 0) > 0) continue;
    const [x, y, z] = part.position;
    const [w, h, d] = part.scale;

    if (part.kind === "window") {
      const alongX = w >= d;
      if (alongX) {
        const side = z >= 0 ? 1 : -1;
        const fz = z + side * 0.065;
        // Sculpted vertical aluminum architectural fins + mullions
        for (const frac of [-0.28, 0.28]) {
          boxes.push({
            role: "trim",
            position: [x + w * frac, y, fz + side * 0.03],
            scale: [0.065, h + 0.06, 0.12],
            color: "#334149",
          });
        }
        // Transom bar
        boxes.push({
          role: "trim",
          position: [x, y + h * 0.18, fz],
          scale: [w, 0.045, 0.06],
          color: "#3e4d55",
        });
        // Warm interior office ceiling glow on alternating floors + glowing crown lantern
        if (part.level >= 19 || part.level === 1 || part.level % 3 === 1) {
          boxes.push({
            role: "light",
            position: [x, y + h * 0.34, z - side * 0.12],
            scale: [w * 0.74, part.level >= 19 ? 0.11 : 0.075, 0.08],
            color: part.level >= 19 ? "#f1deb8" : "#e3cba0",
          });
        }
      } else {
        const side = x >= CX ? 1 : -1;
        const fx = x + side * 0.065;
        boxes.push({
          role: "trim",
          position: [fx + side * 0.025, y, z],
          scale: [0.11, h + 0.06, 0.065],
          color: "#334149",
        });
        if (part.level >= 19) {
          boxes.push({
            role: "light",
            position: [x - side * 0.12, y + h * 0.32, z],
            scale: [0.08, 0.1, d * 0.7],
            color: "#f1deb8",
          });
        }
      }
    } else if (part.kind === "slab" || part.kind === "roof") {
      const isSetback = SETBACK_TRANSITION_LEVELS.has(part.level);
      // Crisp horizontal dark spandrel reveal beneath floor plate
      boxes.push({
        role: "trim",
        position: [x, y - h * 0.48, z],
        scale: [w + 0.08, isSetback ? 0.1 : 0.06, d + 0.08],
        color: isSetback ? "#2f3c43" : "#44525a",
      });
      // Architectural terrace parapet rim on setback decks
      if (isSetback || part.kind === "roof") {
        boxes.push({
          role: "trim",
          position: [x, y + h * 0.56, z],
          scale: [w + 0.12, 0.14, d + 0.12],
          color: part.kind === "roof" ? "#3b4951" : "#6c7980",
        });
      }
    } else if (part.id.startsWith("metro-canopy-deck")) {
      // Illuminated glass entrance fascia accent on the ceremonial canopy
      boxes.push({
        role: "light",
        position: [x, y - 0.13, z + 0.52],
        scale: [w * 0.82, 0.05, 0.35],
        color: "#f5e3be",
      });
    }
  }
  return boxes;
}
