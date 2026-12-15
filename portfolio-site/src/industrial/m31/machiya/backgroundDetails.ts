import type { BoxInstance } from "./config";

export type BackgroundFinish =
  | "timber"
  | "wood"
  | "paper"
  | "roof"
  | "roofEdge"
  | "red"
  | "lantern"
  | "plaster";

export type MachiyaBackgroundArchetype =
  | "merchant-townhouse"
  | "craft-workshop"
  | "kura-storehouse";

export function machiyaBackgroundArchetype(variant: number): MachiyaBackgroundArchetype {
  const mod = Math.abs(Math.trunc(variant)) % 3;
  return mod === 0 ? "merchant-townhouse" : mod === 1 ? "craft-workshop" : "kura-storehouse";
}

export function backgroundBatches(
  w: number,
  h: number,
  d: number,
  variant: number,
): Record<BackgroundFinish, BoxInstance[]> {
  const batches: Record<BackgroundFinish, BoxInstance[]> = {
    timber: [],
    wood: [],
    paper: [],
    roof: [],
    roofEdge: [],
    red: [],
    lantern: [],
    plaster: [],
  };

  const archetype = machiyaBackgroundArchetype(variant);
  const hw = w / 2;
  const hd = d / 2;
  const roofRiseFactor =
    archetype === "kura-storehouse" ? 0.34 : archetype === "craft-workshop" ? 0.24 : 0.3;
  const roofRise = Math.min(1.85, Math.max(0.85, d * roofRiseFactor));
  const eaveOverhang = archetype === "kura-storehouse" ? 0.44 : 0.36;
  const pitch = Math.atan2(roofRise, hd + eaveOverhang);
  const slopeLen = Math.hypot(roofRise, hd + eaveOverhang);

  // Corner timber posts + horizontal tie beams wrapping all 4 elevations (no blank backs/sides)
  const postThick = archetype === "kura-storehouse" ? 0.2 : 0.16;
  for (const sx of [-1, 1]) {
    for (const sz of [-1, 1]) {
      batches.timber.push({
        position: [sx * (hw + 0.01), h / 2, sz * (hd + 0.01)],
        scale: [postThick, h, postThick],
      });
    }
  }
  const midY = h * (archetype === "craft-workshop" ? 0.48 : 0.52);
  for (const sz of [-1, 1]) {
    batches.timber.push(
      { position: [0, midY, sz * (hd + 0.04)], scale: [w + 0.14, 0.16, 0.14] },
      { position: [0, h - 0.08, sz * (hd + 0.04)], scale: [w + 0.14, 0.16, 0.14] },
    );
  }
  for (const sx of [-1, 1]) {
    batches.timber.push(
      { position: [sx * (hw + 0.04), midY, 0], scale: [0.14, 0.15, d + 0.12] },
      { position: [sx * (hw + 0.04), h - 0.08, 0], scale: [0.14, 0.15, d + 0.12] },
    );
  }

  // Front storefront + rear garden elevation bays (eliminates blank rear walls)
  const bays = Math.max(2, Math.min(4, Math.round(w / (archetype === "kura-storehouse" ? 2.2 : 1.75))));
  const bayW = (w - 0.5) / bays;
  for (let i = 0; i < bays; i++) {
    const bx = -w / 2 + 0.25 + (i + 0.5) * bayW;

    // Front ground floor openings
    if (archetype === "kura-storehouse") {
      // Kura: thick plaster ground wall with central dark timber double-door & flanking base wainscoting
      if (i === Math.floor(bays / 2)) {
        batches.timber.push({
          position: [bx, midY * 0.46, hd + 0.04],
          scale: [bayW * 0.86, midY * 0.78, 0.08],
        });
        batches.wood.push({
          position: [bx, midY * 0.46, hd + 0.085],
          scale: [bayW * 0.72, midY * 0.68, 0.03],
        });
      } else {
        batches.plaster.push({
          position: [bx, midY * 0.5, hd + 0.025],
          scale: [bayW * 0.88, midY * 0.84, 0.05],
        });
        batches.wood.push({
          position: [bx, midY * 0.24, hd + 0.045],
          scale: [bayW * 0.9, midY * 0.36, 0.04],
        });
      }
    } else {
      // Merchant townhouse & craft workshop: warm shoji + koushi wooden lattice mullions
      batches.paper.push({
        position: [bx, midY * 0.48, hd + 0.025],
        scale: [bayW * 0.84, midY * 0.72, 0.03],
      });
      const mullions = archetype === "craft-workshop" ? 4 : 3;
      for (let m = 0; m <= mullions; m++) {
        batches.timber.push({
          position: [bx - bayW * 0.42 + (bayW * 0.84 * m) / mullions, midY * 0.48, hd + 0.045],
          scale: [0.035, midY * 0.74, 0.035],
        });
      }
    }

    // Rear elevation ground & upper detailing (sliding garden shoji / timber siding / clerestory)
    const rearW = bayW * 0.78;
    if (archetype === "kura-storehouse") {
      batches.wood.push({
        position: [bx, midY * 0.34, -(hd + 0.03)],
        scale: [rearW, midY * 0.56, 0.04],
      });
    } else {
      batches.paper.push({
        position: [bx, midY * 0.46, -(hd + 0.025)],
        scale: [rearW, midY * 0.66, 0.03],
      });
      for (let m = 0; m <= 2; m++) {
        batches.timber.push({
          position: [bx - rearW * 0.5 + (rearW * m) / 2, midY * 0.46, -(hd + 0.045)],
          scale: [0.035, midY * 0.68, 0.035],
        });
      }
    }

    // Upper floor front & rear windows
    if (h > 4.0) {
      const uy = midY + (h - midY) * 0.52;
      const uh = (h - midY) * (archetype === "kura-storehouse" ? 0.34 : 0.6);
      const uw = bayW * (archetype === "kura-storehouse" ? 0.52 : 0.82);

      // Front upper
      batches.paper.push({
        position: [bx, uy, hd + 0.025],
        scale: [uw, uh, 0.03],
      });
      const upperBars = archetype === "kura-storehouse" ? 3 : 2;
      for (let m = 0; m <= upperBars; m++) {
        batches.timber.push({
          position: [bx - uw * 0.5 + (uw * m) / upperBars, uy, hd + 0.045],
          scale: [0.032, uh, 0.035],
        });
      }
      if (archetype === "merchant-townhouse") {
        // Traditional balcony railing bar
        batches.wood.push({
          position: [bx, uy - uh / 2 + 0.16, hd + 0.12],
          scale: [bayW * 0.88, 0.055, 0.055],
        });
      } else if (archetype === "kura-storehouse") {
        // Thick plaster window surround
        batches.plaster.push({
          position: [bx, uy, hd + 0.05],
          scale: [uw + 0.18, uh + 0.14, 0.04],
        });
      }

      // Rear upper window (high shoji or mushikomado grille)
      batches.paper.push({
        position: [bx, uy, -(hd + 0.025)],
        scale: [uw * 0.86, uh * 0.82, 0.03],
      });
      batches.timber.push(
        { position: [bx, uy + uh * 0.41, -(hd + 0.045)], scale: [uw * 0.9, 0.045, 0.04] },
        { position: [bx, uy - uh * 0.41, -(hd + 0.045)], scale: [uw * 0.9, 0.045, 0.04] },
      );
    }
  }

  // Side elevation architectural detail: vertical wooden board wainscot + upper clerestory shoji
  const sideBays = Math.max(1, Math.min(3, Math.round(d / 2.6)));
  const sideStep = (d - 0.7) / sideBays;
  for (const sx of [-1, 1]) {
    // Lower weathered cedar wainscot band along both side walls
    batches.wood.push({
      position: [sx * (hw + 0.022), midY * 0.34, 0],
      scale: [0.04, midY * 0.62, d * 0.92],
    });
    for (let s = 0; s < sideBays; s++) {
      const sz = -d / 2 + 0.35 + (s + 0.5) * sideStep;
      // Vertical timber stud
      batches.timber.push({
        position: [sx * (hw + 0.035), h * 0.5, sz],
        scale: [0.055, h * 0.96, 0.065],
      });
      // Upper side window on taller storeys
      if (h > 4.2) {
        const uy = midY + (h - midY) * 0.54;
        batches.paper.push({
          position: [sx * (hw + 0.028), uy, sz],
          scale: [0.03, (h - midY) * 0.42, Math.min(0.92, sideStep * 0.52)],
        });
      }
    }
  }

  // Front & rear hisashi eaves over ground level
  const frontEaveDepth = archetype === "craft-workshop" ? 1.06 : 0.86;
  batches.roof.push({
    position: [0, midY + 0.06, hd + frontEaveDepth * 0.48],
    scale: [w + 0.36, 0.12, frontEaveDepth],
    pitch: 0.26,
  });
  batches.roofEdge.push({
    position: [0, midY - 0.06, hd + frontEaveDepth * 0.96],
    scale: [w + 0.38, 0.07, 0.08],
  });
  // Rear garden eave (shallower hisashi)
  batches.roof.push({
    position: [0, midY + 0.04, -(hd + 0.34)],
    scale: [w + 0.28, 0.1, 0.68],
    pitch: -0.24,
  });
  batches.roofEdge.push({
    position: [0, midY - 0.05, -(hd + 0.66)],
    scale: [w + 0.3, 0.065, 0.07],
  });

  // Main pitched charcoal kawara-tile gable roof + standing tile ribs + ridge cap
  for (const side of [-1, 1]) {
    batches.roof.push({
      position: [0, h + roofRise * 0.5, side * (hd * 0.5 + 0.1)],
      scale: [w + 0.58, 0.18, slopeLen],
      pitch: side * pitch,
    });
    const ribs = Math.max(5, Math.min(12, Math.round(w * 1.4)));
    for (let r = 0; r < ribs; r++) {
      const rx = -w / 2 - 0.15 + ((r + 0.5) * (w + 0.3)) / ribs;
      batches.roofEdge.push({
        position: [rx, h + roofRise * 0.5 + 0.085, side * (hd * 0.5 + 0.1)],
        scale: [0.065, 0.045, slopeLen * 0.98],
        pitch: side * pitch,
      });
    }
  }
  // Ornate ridge beam + end caps (onigawara silhouette) seated directly on roof apex
  batches.roofEdge.push(
    { position: [0, h + roofRise + 0.02, 0], scale: [w + 0.64, archetype === "kura-storehouse" ? 0.24 : 0.22, 0.26] },
    { position: [-hw - 0.28, h + roofRise + 0.12, 0], scale: [0.16, 0.22, 0.32] },
    { position: [hw + 0.28, h + roofRise + 0.12, 0], scale: [0.16, 0.22, 0.32] },
  );

  // Side gable triangles (stepped plaster fill)
  for (const sx of [-1, 1]) {
    batches.plaster.push(
      { position: [sx * (hw - 0.05), h + roofRise * 0.3, 0], scale: [0.14, roofRise * 0.56, d * 0.72] },
      { position: [sx * (hw - 0.05), h + roofRise * 0.72, 0], scale: [0.14, roofRise * 0.42, d * 0.36] },
    );
  }

  // Archetype-driven warm lantern or red noren storefront curtain accents
  if (archetype === "merchant-townhouse" || variant % 2 === 0) {
    batches.lantern.push({
      position: [-hw * 0.55, midY - 0.34, hd + 0.44],
      scale: [0.22, 0.32, 0.22],
    });
  }
  if (archetype === "craft-workshop") {
    batches.red.push({
      position: [0, midY - 0.22, hd + 0.18],
      scale: [Math.min(1.85, w * 0.4), 0.38, 0.045],
    });
  }

  return batches;
}
