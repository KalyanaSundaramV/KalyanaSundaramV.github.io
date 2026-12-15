import type { BuildingPartSpec, EnvironmentLayout, EnvironmentProp, Vec3 } from "@/lib/destruction";

export type CivicPrimitive = "box" | "cylinder" | "cone" | "sphere" | "torus" | "roof";
export type CivicQuality = "low" | "medium" | "high" | "ultra";
export type CivicBuildingArchetype = "terracotta-villa" | "balustrade-palazzo" | "arcade-townhouse";

export type CivicPiece = {
  readonly shape: CivicPrimitive;
  readonly at: Vec3;
  readonly size: Vec3;
  readonly yaw?: number;
  readonly color: string;
  readonly emissive?: boolean;
};

export type CivicObstacle = {
  readonly id: string;
  readonly at: Vec3;
  readonly half: Vec3;
  readonly yaw: number;
};

const CUSTOM_KINDS = new Set<EnvironmentProp["kind"]>([
  "building",
  "fountain",
  "tree",
  "lamp",
  "bench",
  "bollard",
]);

export function civicUsesCustomProp(prop: EnvironmentProp): boolean {
  return CUSTOM_KINDS.has(prop.kind);
}

function hashId(id: string): number {
  let h = 2166136261;
  for (let i = 0; i < id.length; i++) {
    h = Math.imul(h ^ id.charCodeAt(i), 16777619);
  }
  return h >>> 0;
}

export function civicBuildingArchetype(propId: string): CivicBuildingArchetype {
  const mod = hashId(propId) % 3;
  return mod === 0 ? "terracotta-villa" : mod === 1 ? "balustrade-palazzo" : "arcade-townhouse";
}

export function planCivicArt(
  layout: EnvironmentLayout,
  quality: CivicQuality,
): CivicPiece[] {
  const pieces: CivicPiece[] = [];
  const push = (
    shape: CivicPrimitive,
    at: Vec3,
    size: Vec3,
    color: string,
    yaw = 0,
    emissive = false,
  ) => pieces.push({ shape, at, size, yaw, color, emissive });

  // Travertine plaza paving grid & perimeter stone curb framing the square
  const plaza = layout.surfaces.find((s) => s.kind === "plaza");
  if (plaza) {
    const [px, , pz] = plaza.position;
    const [pw, , pd] = plaza.scale;
    const cols = quality === "low" ? 6 : 10;
    const rows = quality === "low" ? 5 : 8;
    const tileW = pw / cols;
    const tileD = pd / rows;
    for (let r = 0; r < rows; r++) {
      for (let c = 0; c < cols; c++) {
        const x = px - pw / 2 + (c + 0.5) * tileW;
        const z = pz - pd / 2 + (r + 0.5) * tileD;
        const shade = (r + c) % 2 === 0 ? "#ded6c5" : "#d4cbb8";
        push("box", [x, 0.068, z], [tileW - 0.09, 0.025, tileD - 0.09], shade);
      }
    }
    // Raised stone curb edges around plaza
    push("box", [px, 0.09, pz + pd / 2 + 0.14], [pw + 0.4, 0.14, 0.28], "#c5bcab");
    push("box", [px, 0.09, pz - pd / 2 - 0.14], [pw + 0.4, 0.14, 0.28], "#c5bcab");
    push("box", [px - pw / 2 - 0.14, 0.09, pz], [0.28, 0.14, pd + 0.4], "#c5bcab");
    push("box", [px + pw / 2 + 0.14, 0.09, pz], [0.28, 0.14, pd + 0.4], "#c5bcab");

    // Classical monument pedestal on the east plaza balancing the fountain on the west
    const mx = px + 11.4;
    const mz = pz + 3.2;
    push("box", [mx, 0.22, mz], [2.4, 0.44, 2.4], "#cec5b4");
    push("box", [mx, 1.05, mz], [1.25, 1.32, 1.25], "#dad2c2");
    push("box", [mx, 1.78, mz], [1.45, 0.18, 1.45], "#c5bcab");
    push("cylinder", [mx, 2.55, mz], [0.55, 1.38, 0.55], "#6f8074");
    push("sphere", [mx, 3.38, mz], [0.52, 0.56, 0.52], "#6a7b6f");
  }

  for (const prop of layout.props) {
    const [x, , z] = prop.position;
    const [w, h, d] = prop.scale;
    const yaw = prop.rotation ?? 0;
    const cos = Math.cos(yaw);
    const sin = Math.sin(yaw);
    const toWorld = (lx: number, ly: number, lz: number): Vec3 => [
      x + lx * cos + lz * sin,
      ly,
      z - lx * sin + lz * cos,
    ];

    if (prop.kind === "building") {
      const seed = hashId(prop.id);
      const archetype = civicBuildingArchetype(prop.id);
      const wallPalette = ["#e8dcc8", "#e1ceb6", "#d9c4aa", "#e5d5bc", "#ded2bf", "#d6c6b2"];
      const wallColor = wallPalette[seed % wallPalette.length];
      const trimColor = archetype === "arcade-townhouse" ? "#d5cab6" : "#dfd5c3";
      const shutterColor = archetype === "terracotta-villa" ? "#5f746b" : "#5e6a6f";

      // Rusticated stone plinth + primary neoclassical mass + crowning cornice
      push("box", toWorld(0, 0.34, 0), [w * 1.03, 0.68, d * 1.03], "#bcb3a2", yaw);
      push("box", toWorld(0, h / 2, 0), [w, h, d], wallColor, yaw);
      push("box", toWorld(0, h + 0.13, 0), [w * 1.06, 0.26, d * 1.06], trimColor, yaw);

      // Mid-storey stone belt course wrapping all 4 faces
      const beltY = Math.min(h * 0.44, 2.75);
      push("box", toWorld(0, beltY, 0), [w * 1.025, 0.16, d * 1.025], "#d8cebc", yaw);

      // Corner pilasters / rusticated quoins on all 4 corners
      for (const sx of [-1, 1]) {
        for (const sz of [-1, 1]) {
          push("box", toWorld(sx * (w / 2 - 0.12), h / 2, sz * (d / 2 - 0.12)), [0.34, h * 0.98, 0.34], "#d6ccb9", yaw);
        }
      }

      // Archetype-specific roofline and upper massing silhouette
      if (archetype === "terracotta-villa") {
        const rh = Math.min(2.25, Math.max(1.25, d * 0.28));
        push("roof", toWorld(0, h + 0.26 + rh / 2, 0), [w * 1.05, rh, d * 1.05], "#c97a51", yaw);
        // Stone chimney accent extending solidly down into the pitched roof
        push("box", toWorld(w * 0.28, h + 0.26 + rh * 0.575, -d * 0.18), [0.58, rh * 1.15, 0.58], "#cfc4b2", yaw);
      } else if (archetype === "balustrade-palazzo") {
        // Stepped parapet wall + balustrade piers + central triangular pediment crest
        push("box", toWorld(0, h + 0.46, 0), [w * 0.97, 0.44, d * 0.97], "#d2c7b5", yaw);
        const pierCount = Math.max(3, Math.min(6, Math.round(w / 1.9)));
        for (let p = 0; p < pierCount; p++) {
          const px = -w * 0.44 + (p / Math.max(1, pierCount - 1)) * (w * 0.88);
          for (const sz of [-1, 1]) {
            push("box", toWorld(px, h + 0.74, sz * (d * 0.47)), [0.24, 0.28, 0.24], "#e4dbc9", yaw);
          }
        }
        push("roof", toWorld(0, h + 0.85, d * 0.45), [w * 0.44, 0.62, 0.42], "#dfd5c3", yaw);
      } else {
        // Arcade townhouse: stepped slate mansard crown + recessed dormer boxes
        const mh = Math.min(1.55, Math.max(0.95, h * 0.18));
        push("box", toWorld(0, h + 0.26 + mh * 0.5, 0), [w * 0.92, mh, d * 0.92], "#596268", yaw);
        push("box", toWorld(0, h + 0.26 + mh + 0.08, 0), [w * 0.95, 0.14, d * 0.95], "#788287", yaw);
        const dormers = Math.max(2, Math.min(3, Math.round(w / 3.0)));
        for (let i = 0; i < dormers; i++) {
          const dx = -w * 0.3 + (dormers === 1 ? 0 : (i / (dormers - 1)) * (w * 0.6));
          push("box", toWorld(dx, h + 0.26 + mh * 0.48, d * 0.46), [0.76, mh * 0.64, 0.24], "#e4dac7", yaw);
        }
      }

      // Front & rear fenestration with archetype-specific ground arcade / Juliette balconies
      const floors = Math.max(2, Math.min(3, Math.round(h / 2.6)));
      const cols = Math.max(3, Math.min(5, Math.round(w / (archetype === "arcade-townhouse" ? 2.25 : 2.0))));
      const colStep = (w - 1.3) / Math.max(1, cols - 1);
      for (let f = 0; f < floors; f++) {
        const wy = 1.48 + f * ((h - 2.15) / Math.max(1, floors - 1));
        for (let c = 0; c < cols; c++) {
          const wx = -w / 2 + 0.65 + (cols === 1 ? 0 : c * colStep);
          for (const side of [-1, 1]) {
            const fz = side * (d / 2 + 0.03);
            if (f === 0 && archetype === "arcade-townhouse") {
              // Deep recessed ground-floor shopfront arcade portal
              push("box", toWorld(wx, 1.32, fz), [1.06, 1.85, 0.1], "#4f5c61", yaw);
              push("box", toWorld(wx, 2.3, fz + side * 0.05), [1.24, 0.16, 0.16], "#e4dbc9", yaw);
            } else {
              push("box", toWorld(wx, wy, fz), [0.84, 1.2, 0.07], "#677f86", yaw);
              push("box", toWorld(wx, wy - 0.66, fz + side * 0.05), [1.04, 0.11, 0.17], "#eee5d5", yaw);
              push("box", toWorld(wx, wy + 0.67, fz + side * 0.04), [1.04, 0.12, 0.15], "#e2d7c4", yaw);
              if (archetype === "terracotta-villa" && f >= 1) {
                // Flanking timber shutters + Juliette balcony rail on upper storeys
                push("box", toWorld(wx - 0.52, wy, fz + side * 0.03), [0.22, 1.18, 0.05], shutterColor, yaw);
                push("box", toWorld(wx + 0.52, wy, fz + side * 0.03), [0.22, 1.18, 0.05], shutterColor, yaw);
                push("box", toWorld(wx, wy - 0.45, fz + side * 0.14), [1.08, 0.36, 0.06], "#4b5254", yaw);
              }
            }
          }
        }
      }

      // Side elevation fenestration so side facades never read as blank stucco slabs
      const sideCols = Math.max(1, Math.min(3, Math.round(d / 2.6)));
      const sideStep = sideCols === 1 ? 0 : (d - 1.8) / (sideCols - 1);
      for (let f = 0; f < floors; f++) {
        const wy = 1.48 + f * ((h - 2.15) / Math.max(1, floors - 1));
        for (let sc = 0; sc < sideCols; sc++) {
          const wz = sideCols === 1 ? 0 : -d / 2 + 0.9 + sc * sideStep;
          for (const sx of [-1, 1]) {
            const fx = sx * (w / 2 + 0.03);
            push("box", toWorld(fx, wy, wz), [0.07, 1.14, 0.8], "#677f86", yaw);
            push("box", toWorld(fx + sx * 0.04, wy - 0.63, wz), [0.15, 0.1, 0.96], "#ece3d2", yaw);
            push("box", toWorld(fx + sx * 0.035, wy + 0.64, wz), [0.14, 0.11, 0.96], "#dfd4c1", yaw);
          }
        }
      }
    } else if (prop.kind === "fountain") {
      push("cylinder", [x, 0.14, z], [4.4, 0.28, 4.4], "#cdc4b3");
      push("torus", [x, 0.46, z], [4.1, 0.44, 4.1], "#dcd3c2");
      push("cylinder", [x, 0.36, z], [3.65, 0.12, 3.65], "#78b1b7");
      push("cylinder", [x, 0.85, z], [0.78, 1.12, 0.78], "#d8cfc0");
      push("cylinder", [x, 1.44, z], [1.65, 0.18, 1.65], "#e4dbcb");
      push("cylinder", [x, 1.54, z], [1.38, 0.06, 1.38], "#8bc2c7");
      push("cylinder", [x, 1.92, z], [0.42, 0.78, 0.42], "#d8cfc0");
      push("sphere", [x, 2.38, z], [0.42, 0.42, 0.42], "#98cdd2");
    } else if (prop.kind === "tree") {
      // Formal square stone planter bed with lawn turf, trunk, and rounded canopy
      push("box", [x, 0.16, z], [2.45, 0.32, 2.45], "#cdc3b2");
      push("box", [x, 0.34, z], [2.12, 0.08, 2.12], "#889b62");
      push("cylinder", [x, 1.45, z], [0.32, 2.25, 0.32], "#725946");
      push("sphere", [x, 3.05, z], [2.25, 2.05, 2.25], "#7e9956");
      push("sphere", [x + 0.45, 3.42, z - 0.3], [1.45, 1.35, 1.45], "#8ca661");
    } else if (prop.kind === "lamp") {
      push("cylinder", [x, 0.22, z], [0.34, 0.44, 0.34], "#474d4f");
      push("cylinder", [x, 1.95, z], [0.13, 3.25, 0.13], "#3f4648");
      push("cylinder", [x, 3.6, z], [0.32, 0.1, 0.32], "#474d4f");
      push("sphere", [x, 3.85, z], [0.36, 0.4, 0.36], "#f7e2b0", 0, true);
    } else if (prop.kind === "bench") {
      push("box", toWorld(0, 0.42, 0), [1.55, 0.1, 0.52], "#a47a54", yaw);
      push("box", toWorld(0, 0.74, -0.22), [1.55, 0.34, 0.09], "#986f4b", yaw);
      for (const sx of [-0.62, 0.62]) {
        push("box", toWorld(sx, 0.22, 0), [0.12, 0.44, 0.48], "#464c4d", yaw);
      }
    } else if (prop.kind === "bollard") {
      push("cylinder", [x, 0.42, z], [0.22, 0.84, 0.22], "#4c5355");
      push("sphere", [x, 0.86, z], [0.24, 0.2, 0.24], "#666e70");
    }
  }

  return pieces;
}

export function planCivicAccents(
  parts: readonly BuildingPartSpec[],
  fractures: Readonly<Record<string, unknown>>,
  revisions: Readonly<Record<string, number>>,
): CivicPiece[] {
  const pieces: CivicPiece[] = [];
  for (const part of parts) {
    if (fractures[part.id] || (revisions[part.id] ?? 0) > 0) continue;
    const [x, y, z] = part.position;
    const [w, h, d] = part.scale;

    if (part.kind === "column") {
      // Neoclassical base plinth & carved Doric/Ionic capital
      pieces.push(
        { shape: "box", at: [x, y - h / 2 + 0.18, z], size: [w * 1.42, 0.36, d * 1.42], color: "#e8e0cf" },
        { shape: "box", at: [x, y + h / 2 - 0.16, z], size: [w * 1.45, 0.32, d * 1.45], color: "#ebe3d3" },
        { shape: "box", at: [x, y + h / 2 - 0.36, z], size: [w * 1.22, 0.14, d * 1.22], color: "#d5cbb8" },
      );
    } else if (part.kind === "window") {
      const side = z >= 0 ? 1 : -1;
      const front = z + side * (d / 2 + 0.04);
      pieces.push(
        { shape: "box", at: [x, y - h / 2 - 0.06, front], size: [w + 0.26, 0.12, 0.22], color: "#e5dccb" },
        { shape: "box", at: [x, y + h / 2 + 0.08, front], size: [w + 0.28, 0.16, 0.22], color: "#ddd3c0" },
        { shape: "box", at: [x, y, front], size: [0.06, h, 0.06], color: "#58666a" },
        { shape: "box", at: [x, y, front], size: [w, 0.06, 0.06], color: "#58666a" },
      );
    } else if (part.kind === "beam" && part.id.includes("entablature")) {
      // Dentil molding frieze across the portico entablature
      const dentils = Math.max(8, Math.round(w / 0.58));
      for (let i = 0; i < dentils; i++) {
        const dx = x - w / 2 + ((i + 0.5) * w) / dentils;
        pieces.push({
          shape: "box",
          at: [dx, y + h * 0.26, z + d / 2 + 0.08],
          size: [0.22, 0.18, 0.14],
          color: "#eee6d6",
        });
      }
    }
  }
  return pieces;
}

export function civicObstacleBoxes(layout: EnvironmentLayout): CivicObstacle[] {
  const obstacles: CivicObstacle[] = [];
  for (const prop of layout.props) {
    if (prop.kind === "building") {
      obstacles.push({
        id: `civic-col-${prop.id}`,
        at: [prop.position[0], prop.scale[1] / 2, prop.position[2]],
        half: [prop.scale[0] * 0.49, prop.scale[1] * 0.5, prop.scale[2] * 0.49],
        yaw: prop.rotation ?? 0,
      });
    } else if (prop.kind === "fountain") {
      obstacles.push({
        id: `civic-col-${prop.id}`,
        at: [prop.position[0], 0.55, prop.position[2]],
        half: [2.1, 0.55, 2.1],
        yaw: 0,
      });
    }
  }
  return obstacles;
}
