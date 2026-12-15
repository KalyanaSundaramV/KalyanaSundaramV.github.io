import {
  CanvasTexture,
  LinearFilter,
  LinearMipmapLinearFilter,
  RepeatWrapping,
  SRGBColorSpace,
  type Texture,
} from "three";

export const ARCHITECTURAL_TEXTURE_KEYS = [
  "commercialFacade",
  "concreteCladding",
  "brushedMetal",
  "curtainGlass",
  "limestoneAshlar",
  "terracottaTile",
  "machiyaTile",
  "machiyaPlaster",
  "shojiLattice",
  "ruralTimberPlank",
  "foliageCanopy",
  "industrialRoof",
  "meadowGround",
  "villageEarthGround",
  "civicStoneGround",
  "metroUrbanGround",
] as const;

export type ArchitecturalTextureKind = (typeof ARCHITECTURAL_TEXTURE_KEYS)[number];

export type ArchitecturalTextureSpec = {
  readonly kind: ArchitecturalTextureKind;
  readonly size: 256 | 512;
  readonly repeat: readonly [number, number];
  readonly description: string;
};

export const ARCHITECTURAL_TEXTURE_SPECS: Readonly<
  Record<ArchitecturalTextureKind, ArchitecturalTextureSpec>
> = {
  commercialFacade: {
    kind: "commercialFacade",
    size: 512,
    repeat: [2, 3],
    description: "Multi-storey commercial glazing grid with mullions, spandrels, and varied interior offices",
  },
  concreteCladding: {
    kind: "concreteCladding",
    size: 256,
    repeat: [2, 2],
    description: "Precast architectural concrete panels with subtle reveal seams and aggregate grain",
  },
  brushedMetal: {
    kind: "brushedMetal",
    size: 256,
    repeat: [2, 2],
    description: "Fine directional brushed aluminum and structural steel cladding",
  },
  curtainGlass: {
    kind: "curtainGlass",
    size: 256,
    repeat: [2, 2],
    description: "Reflective architectural glazing with crisp mullion and transom gridlines",
  },
  limestoneAshlar: {
    kind: "limestoneAshlar",
    size: 256,
    repeat: [2, 2],
    description: "Classical running-bond limestone masonry courses with warm mortar joints",
  },
  terracottaTile: {
    kind: "terracottaTile",
    size: 256,
    repeat: [3, 3],
    description: "Fluted overlapping clay roof tiles with ridge shadow relief",
  },
  machiyaTile: {
    kind: "machiyaTile",
    size: 256,
    repeat: [3, 3],
    description: "Traditional Japanese kawara scalloped ceramic roof tile courses",
  },
  machiyaPlaster: {
    kind: "machiyaPlaster",
    size: 256,
    repeat: [2, 2],
    description: "Shikkui lime-plaster wall finish with organic trowel variation",
  },
  shojiLattice: {
    kind: "shojiLattice",
    size: 256,
    repeat: [2, 2],
    description: "Kumiko timber window lattice over warm translucent washi paper",
  },
  ruralTimberPlank: {
    kind: "ruralTimberPlank",
    size: 256,
    repeat: [2, 2],
    description: "Weathered timber barn and cottage siding planks with subtle woodgrain",
  },
  foliageCanopy: {
    kind: "foliageCanopy",
    size: 256,
    repeat: [2, 2],
    description: "Dappled multi-tone foliage leaf clusters for trees and hedgerows",
  },
  industrialRoof: {
    kind: "industrialRoof",
    size: 256,
    repeat: [3, 3],
    description: "Ribbed tar-and-gravel commercial roof deck membrane",
  },
  meadowGround: {
    kind: "meadowGround",
    size: 512,
    repeat: [2, 2],
    description: "Organic temperate meadow turf with varied grass patches, earth grain, and subtle clover washes",
  },
  villageEarthGround: {
    kind: "villageEarthGround",
    size: 512,
    repeat: [2, 2],
    description: "Warm village soil, mossy garden patches, and fine stone gravel earth",
  },
  civicStoneGround: {
    kind: "civicStoneGround",
    size: 512,
    repeat: [3, 3],
    description: "Subtle European stone paving and warm mineral courtyard aggregate",
  },
  metroUrbanGround: {
    kind: "metroUrbanGround",
    size: 512,
    repeat: [3, 3],
    description: "Architectural urban concrete and slate block paving with subtle expansion seams",
  },
};

function hash2d(x: number, y: number, seed: number): number {
  let n = Math.imul(x + seed * 37, 374761393) + Math.imul(y - seed * 17, 668265263);
  n = Math.imul(n ^ (n >>> 13), 1274126177);
  return ((n ^ (n >>> 16)) >>> 0) / 4294967295;
}

function drawTexture(
  ctx: CanvasRenderingContext2D,
  kind: ArchitecturalTextureKind,
  size: number,
): void {
  if (kind === "commercialFacade") {
    // Light neutral architectural curtain-wall glazing grid (tints cleanly with per-instance color)
    ctx.fillStyle = "#b8c7ce";
    ctx.fillRect(0, 0, size, size);
    const cols = 8;
    const rows = 10;
    const cw = size / cols;
    const rh = size / rows;
    for (let r = 0; r < rows; r++) {
      // Horizontal floor spandrel band
      ctx.fillStyle = "#627178";
      ctx.fillRect(0, r * rh, size, rh * 0.28);
      ctx.fillStyle = "#8a99a0";
      ctx.fillRect(0, r * rh + rh * 0.24, size, 2);
      for (let c = 0; c < cols; c++) {
        const h = hash2d(c, r, 11);
        const lit = h > 0.78;
        const paneX = c * cw + 3;
        const paneY = r * rh + rh * 0.28 + 2;
        const paneW = cw - 6;
        const paneH = rh * 0.72 - 4;
        const grad = ctx.createLinearGradient(paneX, paneY, paneX, paneY + paneH);
        if (lit) {
          grad.addColorStop(0, "#f5ead2");
          grad.addColorStop(1, "#d8c9a8");
        } else {
          const shade = Math.round(168 + h * 44);
          grad.addColorStop(0, `rgb(${shade + 12},${shade + 22},${shade + 28})`);
          grad.addColorStop(1, `rgb(${shade - 22},${shade - 10},${shade})`);
        }
        ctx.fillStyle = grad;
        ctx.fillRect(paneX, paneY, paneW, paneH);
        // Subtle blind / interior depth bar
        if (!lit && h > 0.35) {
          ctx.fillStyle = "rgba(42, 56, 66, 0.22)";
          ctx.fillRect(paneX, paneY, paneW, paneH * (0.25 + (h % 0.3)));
        }
      }
    }
    // Crisp vertical aluminum mullions
    ctx.fillStyle = "#4c5960";
    for (let c = 0; c <= cols; c++) {
      ctx.fillRect(c * cw - 2, 0, 4, size);
    }
    return;
  }

  if (kind === "concreteCladding") {
    ctx.fillStyle = "#e8e8e6";
    ctx.fillRect(0, 0, size, size);
    for (let i = 0; i < 650; i++) {
      const rx = hash2d(i, 1, 21) * size;
      const ry = hash2d(i, 2, 21) * size;
      const shade = hash2d(i, 3, 21) > 0.5 ? "rgba(255,255,255,0.18)" : "rgba(70,76,80,0.09)";
      ctx.fillStyle = shade;
      ctx.fillRect(rx, ry, 2 + hash2d(i, 4, 21) * 4, 2 + hash2d(i, 5, 21) * 3);
    }
    // Precast architectural panel joints
    const step = size / 4;
    ctx.strokeStyle = "rgba(72, 78, 82, 0.24)";
    ctx.lineWidth = 2;
    for (let i = 0; i <= 4; i++) {
      ctx.beginPath();
      ctx.moveTo(0, i * step);
      ctx.lineTo(size, i * step);
      ctx.stroke();
      ctx.beginPath();
      ctx.moveTo(i * step, 0);
      ctx.lineTo(i * step, size);
      ctx.stroke();
    }
    return;
  }

  if (kind === "brushedMetal") {
    ctx.fillStyle = "#d9dee1";
    ctx.fillRect(0, 0, size, size);
    for (let y = 0; y < size; y += 2) {
      const v = Math.round(205 + hash2d(y, 7, 31) * 32);
      ctx.fillStyle = `rgb(${v},${v + 2},${v + 4})`;
      ctx.fillRect(0, y, size, 2);
    }
    ctx.strokeStyle = "rgba(55, 65, 72, 0.16)";
    ctx.lineWidth = 1.5;
    ctx.strokeRect(1, 1, size - 2, size - 2);
    return;
  }

  if (kind === "curtainGlass") {
    const grad = ctx.createLinearGradient(0, 0, size, size);
    grad.addColorStop(0, "#eef5f8");
    grad.addColorStop(0.45, "#c5d8e0");
    grad.addColorStop(1, "#dce8ee");
    ctx.fillStyle = grad;
    ctx.fillRect(0, 0, size, size);
    // Subtle sky diagonal reflection streak
    ctx.fillStyle = "rgba(255,255,255,0.18)";
    ctx.beginPath();
    ctx.moveTo(size * 0.12, 0);
    ctx.lineTo(size * 0.34, 0);
    ctx.lineTo(size * 0.08, size);
    ctx.lineTo(-size * 0.1, size);
    ctx.closePath();
    ctx.fill();
    // Crisp mullion & transom lines
    ctx.fillStyle = "rgba(44, 58, 66, 0.36)";
    for (let i = 1; i < 4; i++) {
      ctx.fillRect((size / 4) * i - 1.5, 0, 3, size);
    }
    for (let j = 1; j < 4; j++) {
      ctx.fillRect(0, (size / 4) * j - 1.5, size, 3);
    }
    return;
  }

  if (kind === "limestoneAshlar") {
    ctx.fillStyle = "#ebe6dc";
    ctx.fillRect(0, 0, size, size);
    const rows = 8;
    const cols = 4;
    const rh = size / rows;
    const cw = size / cols;
    for (let r = 0; r < rows; r++) {
      const offset = (r % 2) * (cw * 0.5);
      for (let c = -1; c <= cols; c++) {
        const h = hash2d(c + 5, r, 41);
        const tone = Math.round(224 + (h - 0.5) * 26);
        ctx.fillStyle = `rgb(${tone},${tone - 3},${tone - 9})`;
        ctx.fillRect(c * cw + offset + 2, r * rh + 2, cw - 4, rh - 4);
      }
    }
    // Fine travertine speckle
    for (let i = 0; i < 420; i++) {
      ctx.fillStyle = hash2d(i, 3, 47) > 0.5 ? "rgba(255,255,255,0.14)" : "rgba(110,98,82,0.08)";
      ctx.fillRect(hash2d(i, 1, 47) * size, hash2d(i, 2, 47) * size, 3, 2);
    }
    return;
  }

  if (kind === "terracottaTile") {
    ctx.fillStyle = "#dfd4c8";
    ctx.fillRect(0, 0, size, size);
    const rows = 8;
    const cols = 10;
    const rh = size / rows;
    const cw = size / cols;
    for (let r = 0; r < rows; r++) {
      const y = r * rh;
      for (let c = 0; c < cols; c++) {
        const x = c * cw;
        const h = hash2d(c, r, 53);
        const shade = Math.round(205 + (h - 0.5) * 32);
        const grad = ctx.createLinearGradient(x, y, x + cw, y);
        grad.addColorStop(0, `rgb(${shade - 26},${shade - 28},${shade - 30})`);
        grad.addColorStop(0.5, `rgb(${shade + 16},${shade + 12},${shade + 8})`);
        grad.addColorStop(1, `rgb(${shade - 24},${shade - 26},${shade - 28})`);
        ctx.fillStyle = grad;
        ctx.fillRect(x, y + 2, cw, rh - 3);
      }
      // Tile course overlap shadow
      ctx.fillStyle = "rgba(45, 32, 24, 0.30)";
      ctx.fillRect(0, y + rh - 3, size, 3);
    }
    return;
  }

  if (kind === "machiyaTile") {
    ctx.fillStyle = "#c8ccd0";
    ctx.fillRect(0, 0, size, size);
    const rows = 10;
    const cols = 12;
    const rh = size / rows;
    const cw = size / cols;
    for (let r = 0; r < rows; r++) {
      const y = r * rh;
      for (let c = 0; c < cols; c++) {
        const x = c * cw;
        const h = hash2d(c, r, 61);
        const v = Math.round(188 + (h - 0.5) * 30);
        const grad = ctx.createLinearGradient(x, y, x + cw, y);
        grad.addColorStop(0, `rgb(${v - 32},${v - 30},${v - 28})`);
        grad.addColorStop(0.42, `rgb(${v + 24},${v + 26},${v + 28})`);
        grad.addColorStop(1, `rgb(${v - 28},${v - 26},${v - 24})`);
        ctx.fillStyle = grad;
        ctx.fillRect(x, y + 1, cw, rh - 2);
      }
      ctx.fillStyle = "rgba(22, 26, 30, 0.38)";
      ctx.fillRect(0, y + rh - 2.5, size, 2.5);
    }
    return;
  }

  if (kind === "machiyaPlaster") {
    ctx.fillStyle = "#ece7dc";
    ctx.fillRect(0, 0, size, size);
    for (let i = 0; i < 500; i++) {
      const rx = hash2d(i, 1, 71) * size;
      const ry = hash2d(i, 2, 71) * size;
      const w = 10 + hash2d(i, 3, 71) * 26;
      const h = 4 + hash2d(i, 4, 71) * 10;
      ctx.fillStyle =
        hash2d(i, 5, 71) > 0.5 ? "rgba(255, 252, 244, 0.16)" : "rgba(128, 116, 98, 0.08)";
      ctx.fillRect(rx, ry, w, h);
    }
    return;
  }

  if (kind === "shojiLattice") {
    ctx.fillStyle = "#f2ebdb";
    ctx.fillRect(0, 0, size, size);
    // Subtle paper fiber grain
    for (let i = 0; i < 240; i++) {
      ctx.fillStyle = "rgba(182, 168, 144, 0.12)";
      ctx.fillRect(hash2d(i, 1, 79) * size, hash2d(i, 2, 79) * size, 9, 1.5);
    }
    // Fine kumiko timber bars
    ctx.fillStyle = "#6c533c";
    const cols = 6;
    const rows = 8;
    for (let c = 0; c <= cols; c++) {
      ctx.fillRect((size / cols) * c - 2, 0, 4, size);
    }
    for (let r = 0; r <= rows; r++) {
      ctx.fillRect(0, (size / rows) * r - 1.5, size, 3);
    }
    return;
  }

  if (kind === "ruralTimberPlank") {
    ctx.fillStyle = "#e0d7ca";
    ctx.fillRect(0, 0, size, size);
    const boards = 8;
    const bh = size / boards;
    for (let b = 0; b < boards; b++) {
      const y = b * bh;
      const tone = Math.round(212 + (hash2d(b, 1, 89) - 0.5) * 30);
      ctx.fillStyle = `rgb(${tone},${tone - 5},${tone - 12})`;
      ctx.fillRect(0, y + 1, size, bh - 2);
      // Woodgrain striations
      for (let g = 0; g < 6; g++) {
        const gy = y + 3 + hash2d(b, g + 4, 89) * (bh - 6);
        ctx.fillStyle = g % 2 === 0 ? "rgba(85, 65, 46, 0.12)" : "rgba(255, 248, 236, 0.14)";
        ctx.fillRect(0, gy, size, 1.5);
      }
      // Plank seam
      ctx.fillStyle = "rgba(58, 44, 32, 0.34)";
      ctx.fillRect(0, y + bh - 2, size, 2);
    }
    return;
  }

  if (kind === "foliageCanopy") {
    ctx.fillStyle = "#cdd6c2";
    ctx.fillRect(0, 0, size, size);
    for (let i = 0; i < 360; i++) {
      const cx = hash2d(i, 1, 97) * size;
      const cy = hash2d(i, 2, 97) * size;
      const r = 6 + hash2d(i, 3, 97) * 14;
      const h = hash2d(i, 4, 97);
      const tone = Math.round(170 + h * 72);
      ctx.fillStyle = `rgba(${tone - 12},${tone + 6},${tone - 16},0.55)`;
      ctx.beginPath();
      ctx.arc(cx, cy, r, 0, Math.PI * 2);
      ctx.fill();
    }
    return;
  }

  if (kind === "meadowGround") {
    ctx.fillStyle = "#c8cfba";
    ctx.fillRect(0, 0, size, size);
    const wrapCircle = (cx: number, cy: number, r: number, color: string) => {
      for (const ox of [-size, 0, size]) {
        for (const oy of [-size, 0, size]) {
          if (cx + ox + r < 0 || cx + ox - r > size || cy + oy + r < 0 || cy + oy - r > size) continue;
          const g = ctx.createRadialGradient(cx + ox, cy + oy, r * 0.1, cx + ox, cy + oy, r);
          g.addColorStop(0, color);
          g.addColorStop(1, "rgba(0,0,0,0)");
          ctx.fillStyle = g;
          ctx.fillRect(cx + ox - r, cy + oy - r, r * 2, r * 2);
        }
      }
    };
    // Multi-scale organic meadow/pasture patches (olive, warm dry grass, rich clover, soft earth)
    for (let i = 0; i < 64; i++) {
      const cx = hash2d(i, 1, 131) * size;
      const cy = hash2d(i, 2, 131) * size;
      const r = 24 + hash2d(i, 3, 131) * 68;
      const palette = [
        "rgba(122, 146, 94, 0.24)",
        "rgba(164, 152, 108, 0.22)",
        "rgba(96, 122, 78, 0.20)",
        "rgba(148, 136, 104, 0.18)",
        "rgba(186, 192, 156, 0.18)",
      ];
      wrapCircle(cx, cy, r, palette[i % palette.length]);
    }
    // Fine grass blades & natural soil grain
    for (let i = 0; i < 4200; i++) {
      const x = hash2d(i, 1, 137) * size;
      const y = hash2d(i, 2, 137) * size;
      const w = 1 + hash2d(i, 3, 137) * 2.2;
      const h = 2 + hash2d(i, 4, 137) * 5.0;
      const pick = hash2d(i, 5, 137);
      ctx.fillStyle =
        pick < 0.35
          ? "rgba(84, 108, 66, 0.24)"
          : pick < 0.68
            ? "rgba(184, 176, 128, 0.22)"
            : "rgba(116, 102, 76, 0.18)";
      ctx.fillRect(x, y, w, h);
    }
    return;
  }

  if (kind === "villageEarthGround") {
    ctx.fillStyle = "#c9cfb9";
    ctx.fillRect(0, 0, size, size);
    const wrapCircle = (cx: number, cy: number, r: number, color: string) => {
      for (const ox of [-size, 0, size]) {
        for (const oy of [-size, 0, size]) {
          if (cx + ox + r < 0 || cx + ox - r > size || cy + oy + r < 0 || cy + oy - r > size) continue;
          const g = ctx.createRadialGradient(cx + ox, cy + oy, r * 0.1, cx + ox, cy + oy, r);
          g.addColorStop(0, color);
          g.addColorStop(1, "rgba(0,0,0,0)");
          ctx.fillStyle = g;
          ctx.fillRect(cx + ox - r, cy + oy - r, r * 2, r * 2);
        }
      }
    };
    // Warm village moss, garden loam, and damp stone earth mottling
    for (let i = 0; i < 72; i++) {
      const cx = hash2d(i, 1, 149) * size;
      const cy = hash2d(i, 2, 149) * size;
      const r = 20 + hash2d(i, 3, 149) * 62;
      const palette = [
        "rgba(110, 136, 94, 0.24)",
        "rgba(146, 138, 114, 0.22)",
        "rgba(92, 118, 84, 0.20)",
        "rgba(166, 158, 132, 0.18)",
        "rgba(128, 144, 106, 0.22)",
      ];
      wrapCircle(cx, cy, r, palette[i % palette.length]);
    }
    for (let i = 0; i < 3600; i++) {
      const x = hash2d(i, 1, 151) * size;
      const y = hash2d(i, 2, 151) * size;
      const sz = 1 + hash2d(i, 3, 151) * 2.6;
      const pick = hash2d(i, 4, 151);
      ctx.fillStyle =
        pick < 0.34
          ? "rgba(82, 102, 72, 0.22)"
          : pick < 0.68
            ? "rgba(132, 118, 98, 0.20)"
            : "rgba(218, 214, 198, 0.20)";
      ctx.fillRect(x, y, sz, sz);
    }
    return;
  }

  if (kind === "civicStoneGround") {
    ctx.fillStyle = "#d9d4c8";
    ctx.fillRect(0, 0, size, size);
    const cells = 8;
    const step = size / cells;
    for (let r = 0; r < cells; r++) {
      const offset = r % 2 === 1 ? step * 0.5 : 0;
      for (let c = -1; c <= cells; c++) {
        const bx = c * step + offset;
        const by = r * step;
        const v = Math.round(206 + (hash2d(c + 4, r, 163) - 0.5) * 24);
        ctx.fillStyle = `rgb(${v},${v - 4},${v - 11})`;
        ctx.fillRect(bx + 2, by + 2, step - 4, step - 4);
        ctx.fillStyle = "rgba(96, 90, 78, 0.20)";
        ctx.fillRect(bx, by, step, 2);
        ctx.fillRect(bx, by, 2, step);
        ctx.fillStyle = "rgba(255, 252, 244, 0.16)";
        ctx.fillRect(bx + 2, by + 2, step - 4, 1.5);
      }
    }
    for (let i = 0; i < 2400; i++) {
      const x = hash2d(i, 1, 167) * size;
      const y = hash2d(i, 2, 167) * size;
      const sz = 0.8 + hash2d(i, 3, 167) * 2.0;
      ctx.fillStyle = hash2d(i, 4, 167) > 0.5 ? "rgba(255,252,244,0.14)" : "rgba(88,82,70,0.12)";
      ctx.fillRect(x, y, sz, sz);
    }
    return;
  }

  if (kind === "metroUrbanGround") {
    ctx.fillStyle = "#cfd5d7";
    ctx.fillRect(0, 0, size, size);
    const cells = 6;
    const step = size / cells;
    for (let r = 0; r < cells; r++) {
      for (let c = 0; c < cells; c++) {
        const bx = c * step;
        const by = r * step;
        const v = Math.round(198 + (hash2d(c, r, 173) - 0.5) * 20);
        ctx.fillStyle = `rgb(${v - 2},${v + 1},${v + 4})`;
        ctx.fillRect(bx + 2, by + 2, step - 4, step - 4);
        ctx.fillStyle = "rgba(62, 72, 78, 0.20)";
        ctx.fillRect(bx, by, step, 2);
        ctx.fillRect(bx, by, 2, step);
      }
    }
    for (let i = 0; i < 2600; i++) {
      const x = hash2d(i, 1, 179) * size;
      const y = hash2d(i, 2, 179) * size;
      const sz = 0.8 + hash2d(i, 3, 179) * 1.8;
      ctx.fillStyle = hash2d(i, 4, 179) > 0.5 ? "rgba(246,250,252,0.14)" : "rgba(62,70,76,0.12)";
      ctx.fillRect(x, y, sz, sz);
    }
    return;
  }

  // industrialRoof
  ctx.fillStyle = "#c8cdcb";
  ctx.fillRect(0, 0, size, size);
  for (let x = 0; x < size; x += 16) {
    ctx.fillStyle = "rgba(50, 56, 58, 0.16)";
    ctx.fillRect(x, 0, 3, size);
    ctx.fillStyle = "rgba(255, 255, 255, 0.14)";
    ctx.fillRect(x + 3, 0, 2, size);
  }
  for (let i = 0; i < 480; i++) {
    ctx.fillStyle = hash2d(i, 3, 107) > 0.5 ? "rgba(45,48,50,0.12)" : "rgba(240,244,242,0.12)";
    ctx.fillRect(hash2d(i, 1, 107) * size, hash2d(i, 2, 107) * size, 2, 2);
  }
}

const textureCache = new Map<ArchitecturalTextureKind, CanvasTexture>();

/**
 * Returns a cached, mipmapped, sRGB procedural architectural texture for
 * consistent close-up and far-LOD material fidelity across all environments.
 * Gracefully returns null in non-DOM (Node unit test) runtimes.
 */
export function architecturalTexture(kind: ArchitecturalTextureKind): Texture | null {
  if (typeof document === "undefined") return null;
  const cached = textureCache.get(kind);
  if (cached) return cached;

  const spec = ARCHITECTURAL_TEXTURE_SPECS[kind];
  const canvas = document.createElement("canvas");
  canvas.width = spec.size;
  canvas.height = spec.size;
  const ctx = canvas.getContext("2d");
  if (!ctx) return null;

  drawTexture(ctx, kind, spec.size);

  const texture = new CanvasTexture(canvas);
  texture.colorSpace = SRGBColorSpace;
  texture.wrapS = RepeatWrapping;
  texture.wrapT = RepeatWrapping;
  texture.repeat.set(spec.repeat[0], spec.repeat[1]);
  texture.generateMipmaps = true;
  texture.minFilter = LinearMipmapLinearFilter;
  texture.magFilter = LinearFilter;
  texture.anisotropy = 4;
  texture.needsUpdate = true;

  textureCache.set(kind, texture);
  return texture;
}
