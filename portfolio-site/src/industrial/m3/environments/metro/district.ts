import type { EnvironmentLayout, EnvironmentProp, Vec3 } from "@/lib/destruction";
import type { MetroBox } from "./hero";

export type MetroTowerArchetype =
  | "setback-penthouse"
  | "curtain-wall-glass"
  | "vertical-ribbed"
  | "horizontal-sunshade";

function hashProp(id: string): number {
  let h = 2166136261;
  for (let i = 0; i < id.length; i++) {
    h = Math.imul(h ^ id.charCodeAt(i), 16777619);
  }
  return h >>> 0;
}

export function metroTowerArchetype(propId: string): MetroTowerArchetype {
  const mod = hashProp(propId) % 4;
  return mod === 0
    ? "setback-penthouse"
    : mod === 1
      ? "curtain-wall-glass"
      : mod === 2
        ? "vertical-ribbed"
        : "horizontal-sunshade";
}

/** Refines the metro district layout to guarantee clean road clearance and plaza framing. */
export function metroDistrictLayout(layout: EnvironmentLayout): EnvironmentLayout {
  const surfaces = layout.surfaces.map((s) =>
    s.kind === "plaza"
      ? {
          ...s,
          position: [3.2, 0.032, 0] as Vec3,
          scale: [20.6, 0.06, 16.4] as Vec3,
          color: "#d1d4d0",
        }
      : s,
  );
  return {
    ...layout,
    surfaces,
    overviewDistance: Math.max(layout.overviewDistance, 76),
  };
}

/** Procedural commercial mid-rise & high-rise surrounding towers with 4 distinct architectural archetypes and near/far LOD. */
export function metroBuildingBoxes(
  prop: EnvironmentProp,
  simplified = false,
): MetroBox[] {
  const [w, h, d] = prop.scale;
  const seed = hashProp(prop.id);
  const style = seed % 4;
  const boxes: MetroBox[] = [];

  const bodyColors = ["#e2ddd3", "#c9d4d8", "#d7c9bc", "#bfc6ca"];
  const glassColors = ["#58818d", "#48717f", "#648a94", "#506d78"];
  const trimColors = ["#5d686d", "#445158", "#746e67", "#3d464c"];
  const bodyColor = bodyColors[style];
  const glassColor = glassColors[style];
  const trimColor = trimColors[style];

  // Primary structural tower mass + granite podium + roof parapet
  boxes.push({
    role: "mass",
    position: [0, h / 2, 0],
    scale: [w, h, d],
    color: bodyColor,
  });
  boxes.push({
    role: "trim",
    position: [0, 0.4, 0],
    scale: [w * 1.04, 0.8, d * 1.04],
    color: style === 3 ? "#5a6368" : "#8a9194",
  });
  boxes.push({
    role: "trim",
    position: [0, h + 0.16, 0],
    scale: [w * 1.03, 0.32, d * 1.03],
    color: style === 3 ? "#495359" : "#aeb5b6",
  });

  if (simplified) {
    // Low-draw-call far LOD that preserves full multi-storey textured facade grids,
    // spandrel banding, and distinct architectural crown silhouettes across all 4 archetypes.
    boxes.push(
      { role: "facade", position: [0, h * 0.54, d / 2 + 0.04], scale: [w * 0.88, h * 0.82, 0.08], color: glassColor },
      { role: "facade", position: [0, h * 0.54, -d / 2 - 0.04], scale: [w * 0.88, h * 0.82, 0.08], color: glassColor },
      { role: "facade", position: [w / 2 + 0.04, h * 0.54, 0], scale: [0.08, h * 0.82, d * 0.88], color: glassColor },
      { role: "facade", position: [-w / 2 - 0.04, h * 0.54, 0], scale: [0.08, h * 0.82, d * 0.88], color: glassColor },
    );
    if (style === 0) {
      const setH = Math.min(2.6, Math.max(1.5, h * 0.16));
      boxes.push(
        { role: "mass", position: [0, h + 0.16 + setH / 2, 0], scale: [w * 0.72, setH, d * 0.72], color: bodyColor },
        { role: "trim", position: [0, h + 0.16 + setH + 0.1, 0], scale: [w * 0.75, 0.2, d * 0.75], color: trimColor },
      );
    } else if (style === 1) {
      boxes.push(
        { role: "trim", position: [0, h + 0.62, 0], scale: [w * 0.86, 0.9, d * 0.86], color: trimColor },
        { role: "trim", position: [0, h + 2.05, 0], scale: [0.16, 2.2, 0.16], color: "#8e9a9e" },
      );
    } else if (style === 2) {
      boxes.push(
        { role: "trim", position: [0, h + 0.28, 0], scale: [w * 1.07, 0.24, d * 1.07], color: trimColor },
        { role: "mass", position: [0, h + 0.84, 0], scale: [w * 0.58, 1.0, d * 0.58], color: "#9da4a6" },
      );
    } else {
      boxes.push(
        { role: "facade", position: [w * 0.1, h + 0.82, -d * 0.08], scale: [w * 0.54, 1.24, d * 0.48], color: glassColor },
        { role: "trim", position: [w * 0.1, h + 1.46, -d * 0.08], scale: [w * 0.62, 0.16, d * 0.56], color: trimColor },
      );
    }
    return boxes;
  }

  // Detailed near LOD across 4 distinct skyscraper archetypes
  const floors = Math.max(3, Math.min(9, Math.round(h / 2.2)));
  const floorStep = (h - 1.4) / floors;
  const colsX = Math.max(2, Math.min(4, Math.round(w / 2.2)));
  const colsZ = Math.max(2, Math.min(4, Math.round(d / 2.2)));

  // Double-height street lobby canopy on front elevation
  boxes.push({
    role: "trim",
    position: [0, 2.25, d / 2 + 0.42],
    scale: [w * 0.56, 0.14, 0.84],
    color: trimColor,
  });

  if (style === 1) {
    // Archetype 1: Sleek full-height recessed curtain-wall glass tower with bold corner stone piers & crown spire
    for (const side of [-1, 1]) {
      boxes.push({
        role: "glazing",
        position: [0, h * 0.54, side * (d / 2 + 0.03)],
        scale: [w * 0.78, h * 0.84, 0.06],
        color: glassColor,
      });
      boxes.push({
        role: "glazing",
        position: [side * (w / 2 + 0.03), h * 0.54, 0],
        scale: [0.06, h * 0.84, d * 0.78],
        color: glassColor,
      });
    }
    for (let f = 1; f < floors; f++) {
      const fy = 1.1 + f * floorStep;
      boxes.push({
        role: "trim",
        position: [0, fy, 0],
        scale: [w + 0.16, 0.14, d + 0.16],
        color: trimColor,
      });
    }
    // Crown frame + slender architectural mast seated into roof slab
    boxes.push(
      { role: "trim", position: [0, h + 0.62, 0], scale: [w * 0.86, 0.9, d * 0.86], color: trimColor },
      { role: "glazing", position: [0, h + 0.62, 0], scale: [w * 0.78, 0.72, d * 0.89], color: glassColor },
      { role: "trim", position: [0, h + 2.05, 0], scale: [0.16, 2.2, 0.16], color: "#8e9a9e" },
    );
  } else if (style === 2) {
    // Archetype 2: Vertical stone-ribbed high-rise with recessed glazing slots
    const ribsX = Math.max(3, Math.min(6, Math.round(w / 1.45)));
    const ribStepX = (w - 0.6) / ribsX;
    for (const side of [-1, 1]) {
      boxes.push({
        role: "glazing",
        position: [0, h * 0.54, side * (d / 2 + 0.025)],
        scale: [w * 0.88, h * 0.82, 0.05],
        color: glassColor,
      });
      for (let r = 0; r <= ribsX; r++) {
        const rx = -w / 2 + 0.3 + r * ribStepX;
        boxes.push({
          role: "mass",
          position: [rx, h * 0.54, side * (d / 2 + 0.09)],
          scale: [0.22, h * 0.86, 0.16],
          color: bodyColor,
        });
      }
    }
    const ribsZ = Math.max(3, Math.min(5, Math.round(d / 1.6)));
    const ribStepZ = (d - 0.6) / ribsZ;
    for (const side of [-1, 1]) {
      boxes.push({
        role: "glazing",
        position: [side * (w / 2 + 0.025), h * 0.54, 0],
        scale: [0.05, h * 0.82, d * 0.88],
        color: glassColor,
      });
      for (let r = 0; r <= ribsZ; r++) {
        const rz = -d / 2 + 0.3 + r * ribStepZ;
        boxes.push({
          role: "mass",
          position: [side * (w / 2 + 0.09), h * 0.54, rz],
          scale: [0.16, h * 0.86, 0.22],
          color: bodyColor,
        });
      }
    }
    // Projecting cornice + mechanical penthouse screen seated cleanly on roof
    boxes.push(
      { role: "trim", position: [0, h + 0.28, 0], scale: [w * 1.07, 0.24, d * 1.07], color: trimColor },
      { role: "mass", position: [0, h + 0.84, 0], scale: [w * 0.58, 1.0, d * 0.58], color: "#9da4a6" },
    );
  } else if (style === 3) {
    // Archetype 3: Horizontal sunshade brise-soleil mid-rise with continuous wrap ledges
    for (let f = 0; f < floors; f++) {
      const fy = 1.55 + f * floorStep;
      const winH = Math.min(1.22, floorStep * 0.6);
      const litBand = ((seed + f * 5) % 4) === 0;
      for (const side of [-1, 1]) {
        boxes.push({
          role: litBand ? "light" : "glazing",
          position: [0, fy, side * (d / 2 + 0.03)],
          scale: [w * 0.9, winH, 0.06],
          color: litBand ? "#e2cfa8" : glassColor,
        });
        boxes.push({
          role: "glazing",
          position: [side * (w / 2 + 0.03), fy, 0],
          scale: [0.06, winH, d * 0.9],
          color: glassColor,
        });
      }
      // Deep projecting horizontal sunshade ledge
      boxes.push({
        role: "trim",
        position: [0, fy + winH * 0.56, 0],
        scale: [w + 0.34, 0.12, d + 0.34],
        color: trimColor,
      });
    }
    // Rooftop glazed sky-lounge box seated directly into roof slab
    boxes.push(
      { role: "glazing", position: [w * 0.1, h + 0.82, -d * 0.08], scale: [w * 0.54, 1.24, d * 0.48], color: glassColor },
      { role: "trim", position: [w * 0.1, h + 1.46, -d * 0.08], scale: [w * 0.62, 0.16, d * 0.56], color: trimColor },
    );
  } else {
    // Archetype 0: Gridded commercial office tower with upper stepped setback penthouse
    for (let f = 0; f < floors; f++) {
      const fy = 1.55 + f * floorStep;
      const winH = Math.min(1.28, floorStep * 0.62);
      const stepX = (w - 1.1) / colsX;
      for (let c = 0; c < colsX; c++) {
        const wx = -w / 2 + 0.55 + (c + 0.5) * stepX;
        const winW = stepX * 0.72;
        for (const side of [-1, 1]) {
          const lit = ((seed + f * 7 + c * 3) % 8) === 0;
          boxes.push({
            role: lit ? "light" : "glazing",
            position: [wx, fy, side * (d / 2 + 0.035)],
            scale: [winW, winH, 0.07],
            color: lit ? "#e2cfa8" : glassColor,
          });
        }
      }
      const stepZ = (d - 1.1) / colsZ;
      for (let c = 0; c < colsZ; c++) {
        const wz = -d / 2 + 0.55 + (c + 0.5) * stepZ;
        const winD = stepZ * 0.72;
        for (const side of [-1, 1]) {
          boxes.push({
            role: "glazing",
            position: [side * (w / 2 + 0.035), fy, wz],
            scale: [0.07, winH, winD],
            color: glassColor,
          });
        }
      }
    }
    // Upper stepped setback volume + rooftop chiller enclosure
    const setH = Math.min(2.6, Math.max(1.5, h * 0.16));
    boxes.push(
      { role: "mass", position: [0, h + 0.16 + setH / 2, 0], scale: [w * 0.72, setH, d * 0.72], color: bodyColor },
      { role: "glazing", position: [0, h + 0.16 + setH * 0.54, d * 0.36 + 0.03], scale: [w * 0.58, setH * 0.58, 0.06], color: glassColor },
      { role: "trim", position: [0, h + 0.16 + setH + 0.1, 0], scale: [w * 0.75, 0.2, d * 0.75], color: trimColor },
    );
  }

  return boxes;
}

/** Metro Core paved plaza tiles, rail transit shelter, and kerb furniture. */
export function metroStreetBoxes(layout: EnvironmentLayout): MetroBox[] {
  const boxes: MetroBox[] = [];
  const plaza = layout.surfaces.find((s) => s.kind === "plaza");
  if (plaza) {
    const [px, , pz] = plaza.position;
    const [pw, , pd] = plaza.scale;
    const cols = 6;
    const rows = 5;
    const tw = pw / cols;
    const td = pd / rows;
    for (let r = 0; r < rows; r++) {
      for (let c = 0; c < cols; c++) {
        boxes.push({
          role: "mass",
          position: [px - pw / 2 + (c + 0.5) * tw, 0.068, pz - pd / 2 + (r + 0.5) * td],
          scale: [tw - 0.1, 0.02, td - 0.1],
          color: (r + c) % 2 === 0 ? "#d9dcd8" : "#cfd3cf",
        });
      }
    }
  }

  // Modern glass-and-steel commuter rail shelter beside the rear track
  const rail = layout.surfaces.find((s) => s.kind === "rail");
  if (rail) {
    const sx = -8.2;
    const sz = rail.position[2] + 2.3;
    boxes.push(
      { role: "mass", position: [sx, 0.14, sz], scale: [5.4, 0.28, 2.0], color: "#b7bdbd" },
      { role: "trim", position: [sx - 2.1, 1.45, sz - 0.65], scale: [0.14, 2.5, 0.14], color: "#3d484e" },
      { role: "trim", position: [sx + 2.1, 1.45, sz - 0.65], scale: [0.14, 2.5, 0.14], color: "#3d484e" },
      { role: "glazing", position: [sx, 1.45, sz - 0.72], scale: [4.1, 2.1, 0.08], color: "#76a2ad" },
      { role: "trim", position: [sx, 2.74, sz - 0.1], scale: [5.2, 0.14, 1.9], color: "#4e5c63" },
    );
  }

  return boxes;
}
