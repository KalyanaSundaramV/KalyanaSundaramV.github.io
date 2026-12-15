/**
 * V4 M2: batched, non-physics architectural finishing kit.
 *
 * Structural modules in destruction.ts remain the authority for hits/physics.
 * These detail instances are anchored to real parts and disappear on fracture:
 * nothing persists as an indestructible floating decoration after damage.
 * Coordinates are in the warehouse's UNSCALED local space and are transformed
 * using the same industrial grandeur values as createBuilding().
 */
import type { BuildingPartSpec, Vec3 } from "./destruction";

export type IndustrialArtColor =
  | "limestone" | "agedLimestone" | "darkSteel" | "oxide"
  | "orange" | "mutedOrange" | "dust" | "glass" | "shadow" | "warm";

export type IndustrialArtShape = "box" | "cylinder";

export type IndustrialArtDetail = {
  id: string;
  position: Vec3;
  scale: Vec3;
  rotation: Vec3;
  shape: IndustrialArtShape;
  color: IndustrialArtColor;
  anchorId: string;
};

type Attachment = "front" | "frontWindow" | "left" | "right" | "rear" | "roof";

type LocalDetail = Omit<IndustrialArtDetail, "anchorId"> & { attachment: Attachment };

const WAREHOUSE_ORIGIN = 3.2;
const SCALE: Vec3 = [1.55, 1.75, 1.5];
export const INDUSTRIAL_ART_COLORS: Record<IndustrialArtColor, string> = {
  limestone: "#cfbfa5",
  agedLimestone: "#a99985",
  darkSteel: "#35464b",
  oxide: "#6e6257",
  orange: "#d96a1f",
  mutedOrange: "#a9562b",
  dust: "#c1a890",
  glass: "#45646b",
  shadow: "#343b3b",
  warm: "#d8a16d",
};

const anchorPart = (
  detail: LocalDetail,
  parts: BuildingPartSpec[],
): string => {
  const [x, y, z] = detail.position;
  const candidates = parts.filter((p) => {
    if (detail.attachment === "roof") return p.kind === "roof";
    if (detail.attachment === "frontWindow") {
      return p.kind === "window" && p.position[2] > 0;
    }
    if (detail.attachment === "front") {
      return (p.kind === "wall" || p.kind === "beam" || p.kind === "door") &&
        p.position[2] > 0;
    }
    if (detail.attachment === "rear") {
      return p.kind === "wall" && p.position[2] < 0;
    }
    if (detail.attachment === "left") {
      return p.kind === "wall" && p.position[0] < WAREHOUSE_ORIGIN - 4.5;
    }
    return p.kind === "wall" && p.position[0] > WAREHOUSE_ORIGIN + 4.5;
  });
  const valid = candidates.length ? candidates : parts.filter((p) => p.kind === "roof");
  const target = valid.reduce((best, p) => {
    const distance = (candidate: BuildingPartSpec) =>
      Math.abs(candidate.position[0] - (WAREHOUSE_ORIGIN + x*SCALE[0])) +
      Math.abs(candidate.position[1] - y*SCALE[1]) * 1.8 +
      Math.abs(candidate.position[2] - z*SCALE[2]);
    return !best || distance(p) < distance(best) ? p : best;
  }, undefined as BuildingPartSpec | undefined);
  return target?.id ?? parts[0]?.id ?? "";
};

/** Create a non-physical, instanced-only detail kit anchored to breakable modules. */
export function createIndustrialHeroArt(parts: BuildingPartSpec[]): IndustrialArtDetail[] {
  const details: LocalDetail[] = [];
  const add = (
    id: string, pos: Vec3, scale: Vec3, color: IndustrialArtColor,
    attachment: Attachment = "front",
    shape: IndustrialArtShape = "box",
    rotation: Vec3 = [0,0,0],
  ) => details.push({
    id, position: pos, scale, color, attachment, shape, rotation,
  });

  const front = 3.14;
  const outer = 3.38;
  const side = 5.04;
  const back = -3.14;
  const story = 1.51;
  const first = 0.54;

  // Recessed industrial window assemblies, each with real external framing,
  // a division mullion, a top transom and slightly irregular glazing strips.
  // Details are intentionally attached to breakable window panes.
  [-3.78,-1.26,1.26,3.78].forEach((cx,bay) => {
    [1,2,3].forEach((floor) => {
      const cy = first + floor*story + 0.78;
      const name = `window-${floor}-${bay}`;
      const tone = bay === 0 || (floor === 2 && bay === 3) ? "agedLimestone" : "limestone";
      add(`${name}-top`, [cx,cy+0.431,outer], [1.46,.075,.125],tone,"frontWindow");
      add(`${name}-bottom`,[cx,cy-.433,outer],[1.49,.09,.16],tone,"frontWindow");
      for(const s of [-1,1]) {
        add(`${name}-jamb-${s}`,[cx+s*.646,cy,outer],[.085,.88,.155],tone,"frontWindow");
        add(`${name}-sill-bracket-${s}`,[cx+s*.53,cy-.49,outer+.11],
          [.12,.13,.23],"agedLimestone","frontWindow");
      }
      add(`${name}-mullion`,[cx,cy,outer+.015],[.056,.86,.12],"darkSteel","frontWindow");
      add(`${name}-transom`,[cx,cy+.185,outer+.02],[1.19,.041,.095],"darkSteel","frontWindow");
      // Deliberately non-uniform window shades; not all windows are identical.
      if ((bay+floor)%3===0) {
        add(`${name}-shade`,[cx,cy+.27,outer+.069],[.53,.16,.035],
          "dust","frontWindow");
      }
      if ((bay*2+floor)%4===0) {
        add(`${name}-shade-rail`,[cx+.33,cy-.13,outer+.075],[.035,.43,.06],
          "oxide","frontWindow");
      }
    });
  });

  // Brickwork shoulder courses and chipped plaster patches: uneven in height
  // and placed near masonry areas rather than painting noisy stripes everywhere.
  [-4.90,4.90].forEach((x,s) => {
    [1.48,2.94,4.48,5.97].forEach((y,i) => {
      add(`corner-course-${s}-${i}`,[x,y,outer-.045],[.44,.10,.15],
        i%2 ? "agedLimestone":"dust");
    });
    add(`corner-vertical-${s}`,[x,3.48,outer-.05],[.08,5.3,.13],
      "agedLimestone");
  });
  [
    [-4.17,3.15,.28,.15],[-2.02,4.63,.42,.18],
    [.87,5.54,.34,.23],[2.31,3.73,.26,.13],
    [-.34,2.91,.24,.10],[4.37,5.11,.28,.22],
  ].forEach(([x,y,w,h],i)=>{
    add(`plaster-patch-${i}`,[x,y,outer-.16],[w,h,.05],
      i%3 ? "agedLimestone":"dust");
  });

  // Shop: weathered iron storefront frame, split glass, sill and interior shadow.
  // Ground-floor glazing is already a breakable piece in the main assembly.
  [-4.31,-3.49,-2.73,-1.65].forEach((x,i) => {
    add(`shop-mullion-${i}`,[x,1.34,outer+.06],[.075,1.27,.10],"darkSteel");
  });
  add("shop-top-rail",[-2.96,1.98,outer+.07],[2.76,.09,.12],"darkSteel");
  add("shop-bottom-rail",[-2.96,.69,outer+.07],[2.78,.12,.16],"oxide");
  add("shop-transom",[-2.96,1.67,outer+.077],[2.62,.052,.11],"darkSteel");
  add("shop-interior-warmth",[-3.22,1.14,front-.37],
    [1.38,.77,.055],"warm");
  add("shop-back-counter",[-3.13,.84,front-.29],
    [1.35,.12,.14],"darkSteel");

  // Loading-bay frame: mounted signage, safety rail and industrial hardware.
  add("loading-head",[3.08,2.02,outer+.08],[2.65,.15,.18],"agedLimestone");
  for(const x of [1.82,4.34]) {
    add(`loading-jamb-${x}`,[x,1.33,outer+.08],[.15,1.44,.17],"oxide");
    add(`loading-bollard-${x}`,[x,.58,front+.82],[.18,.75,.18],"mutedOrange",
      "front","cylinder");
    add(`loading-bollard-cap-${x}`,[x,.985,front+.82],[.19,.08,.19],
      "darkSteel","front","cylinder");
  }
  [1.92,2.24,2.56,2.88,3.2,3.52,3.84,4.16].forEach((x,i)=>{
    add(`shutter-rivet-${i}`,[x,1.94,outer+.12],[.055,.055,.06],"oxide");
  });
  // Tension rods belong BELOW the 2.25m canopy (0.12m thick).
  // Earlier 2.26m ribs shared the canopy's upper face, creating coplanar
  // overlap/flicker. Now their tops penetrate the underside by 0.02m,
  // without any coincident horizontal faces or floating attachments.
  [-4.28,-2.76,-1.24].forEach((x,i)=>{
    add(`awning-rib-${i}`,[x,2.16,front+.72],[.065,.10,.82],
      "darkSteel");
    add(`awning-bracket-${i}`,[x,2.02,front+.35],[.08,.42,.08],
      "oxide");
  });
  add("safety-orange-sign-inset",[-2.75,2.48,outer+.02],
    [3.10,.055,.10],"mutedOrange");

  // Street-level drainage and utility equipment: accents appear in locations
  // that would genuinely accumulate dirt and wear.
  [-4.63,-.21,4.58].forEach((x,i)=>{
    add(`drain-${i}`,[x,.56,front+.36],[.43,.04,.21],"shadow");
  });
  for(const [x,y] of [[-4.45,1.3],[4.48,1.32],[4.48,3.0]]) {
    add(`wall-lamp-base-${x}-${y}`,[x,y,outer+.05],[.20,.22,.12],"oxide");
    add(`wall-lamp-cover-${x}-${y}`,[x,y+.04,outer+.17],[.13,.095,.11],"warm");
  }
  add("service-number-back",[.05,1.98,outer+.08],[.64,.28,.08],"oxide");
  add("service-number-mark",[.05,1.98,outer+.14],[.36,.06,.04],"dust");

  // Downpipes with elbows, offset supports and wall clips on the front.
  [-4.51,4.53].forEach((x,i)=>{
    add(`rainpipe-${i}`,[x,3.63,outer+.06],[.10,5.4,.10],"darkSteel",
      "front","cylinder");
    [1.05,2.42,3.98,5.55].forEach((y,j)=>{
      add(`rainpipe-clamp-${i}-${j}`,[x,y,outer+.13],[.19,.09,.14],
        "oxide");
    });
    add(`rainpipe-offset-${i}`,[x,.92,outer+.22],[.08,.28,.29],"darkSteel");
  });

  // The left wall receives shallow masonry pilasters, service vents, conduit
  // and weathered mounting plates. Not a repeated copy of the front façade.
  [-2.04,0.62,2.08].forEach((z,i)=>{
    add(`left-pier-${i}`,[-side-.09,3.59,z],[.15,5.68,.17],
      i===1?"agedLimestone":"dust","left");
    [2.39,3.89,5.35].forEach((y,j)=>{
      add(`left-vent-${i}-${j}`,[-side-.17,y,z],
        [.065,.39,.62],"darkSteel","left");
      add(`left-vent-sill-${i}-${j}`,[-side-.20,y-.24,z],
        [.11,.065,.72],"oxide","left");
    });
  });
  add("left-feed-pipe",[-side-.23,3.12,-1.03],[.10,4.3,.10],
    "oxide","left","cylinder");
  [1.55,3.17,4.94].forEach((y,i)=>{
    add(`left-feed-mount-${i}`,[-side-.22,y,-1.03],[.19,.10,.23],"dust","left");
  });

  // Right-wall fire escape: treads, vertical mounting rails and safety cage.
  [2.15,3.68,5.21].forEach((y,i)=>{
    [-.52,-.25,.02,.29,.56].forEach((z,j)=>{
      add(`escape-grate-${i}-${j}`,[side+.52,y+.087,z],
        [.79,.033,.064],"oxide","right");
    });
    add(`escape-rail-${i}`,[side+1.02,y+.49,.15],
      [.07,.07,1.90],"darkSteel","right");
    [-.70,.90].forEach((z,s)=>{
      add(`escape-rail-post-${i}-${s}`,[side+1.03,y+.30,z],
        [.08,.51,.08],"darkSteel","right");
    });
  });
  add("escape-spine",[side+.21,3.60,.84],[.10,4.70,.10],"darkSteel","right");

  // Rear service elevation: believable blank industrial masonry plus
  // wall-mounted ducts, a large ventilation intake and maintenance conduit.
  [-3.40,-1.04,1.75,3.58].forEach((x,i)=>{
    add(`rear-vent-${i}`,[x,4.43,back-.18],
      [.88,.46,.10],"darkSteel","rear");
    [-.25,0,.25].forEach((dx,j)=>{
      add(`rear-grille-${i}-${j}`,[x+dx,4.43,back-.29],
        [.05,.30,.04],"oxide","rear");
    });
  });
  add("rear-service-conduit",[2.91,2.39,back-.22],
    [.09,3.05,.09],"darkSteel","rear","cylinder");
  add("rear-service-conduit-elbow",[2.66,3.90,back-.22],
    [.57,.09,.09],"oxide","rear");
  add("rear-cable-tray",[0,5.84,back-.19],
    [4.30,.11,.15],"agedLimestone","rear");

  // Rooftop industrial plant. All bases intersect the sealed roof deck; tall
  // items have supports/caps and are NOT free-floating decorations.
  [1.18,2.18,3.2].forEach((x,i)=>{
    add(`roof-duct-feet-${i}`,[x,6.88,1.22],
      [.23,.15,.26],"agedLimestone","roof");
    add(`roof-duct-${i}`,[x,7.14,1.22],
      [.53,.40,.48],"oxide","roof");
    add(`roof-duct-top-${i}`,[x,7.37,1.22],
      [.59,.09,.54],"darkSteel","roof");
  });
  [-1.43,-.65,.20].forEach((x,i)=>{
    add(`roof-guard-post-${i}`,[x,7.22,-2.64],
      [.09,.80,.09],"darkSteel","roof");
  });
  add("roof-guard-top",[-.65,7.64,-2.64],
    [1.67,.08,.09],"darkSteel","roof");
  add("roof-guard-middle",[-.65,7.35,-2.64],
    [1.67,.05,.075],"oxide","roof");
  add("roof-service-hatch",[-.80,6.87,.46],
    [1.03,.10,.83],"darkSteel","roof");
  add("roof-service-hatch-handle",[-.8,6.98,.46],
    [.25,.07,.15],"limestone","roof");
  add("roof-catwalk",[-.7,6.87,-1.23],
    [1.6,.10,.34],"oxide","roof");
  [1.12,2.36].forEach((z,i)=>{
    add(`roof-wiring-${i}`,[3.67,6.85,z],
      [.08,.085,.86],"darkSteel","roof");
  });
  [-4.83,4.83].forEach((x,i)=>{
    add(`roof-parapet-cap-${i}`,[x,7.41,0],
      [.35,.11,5.95],"limestone","roof");
  });
  add("roof-front-coping",[0,7.41,2.97],
    [9.62,.10,.34],"limestone","roof");

  // M2.6 factory silhouette: anchored chimneys and service plant. Each piece
  // belongs to the roof's breakable cluster; no independent fixed physics.
  add("factory-stack-base",[-3.62,6.90,-1.78],[1.02,.24,1.06],
    "agedLimestone","roof");
  add("factory-stack-shaft",[-3.62,8.05,-1.78],[.49,2.08,.49],
    "oxide","roof","cylinder");
  add("factory-stack-band-low",[-3.62,7.38,-1.78],[.56,.14,.56],
    "limestone","roof","cylinder");
  add("factory-stack-rim",[-3.62,9.10,-1.78],[.66,.13,.66],
    "darkSteel","roof","cylinder");
  add("roof-tank-platform",[-2.64,6.92,1.49],[1.30,.17,1.3],
    "oxide","roof");
  add("roof-tank-body",[-2.64,7.58,1.49],[.88,1.16,.88],
    "agedLimestone","roof","cylinder");
  add("roof-tank-cap",[-2.64,8.20,1.49],[1.0,.14,1.0],
    "darkSteel","roof","cylinder");
  add("roof-cross-duct-base",[0.65,6.91,-1.33],[2.55,.15,1.10],
    "oxide","roof");
  add("roof-cross-duct",[0.65,7.31,-1.33],[2.5,.58,.82],
    "agedLimestone","roof","cylinder",[0,0,Math.PI/2]);
  // Two practical service entry volumes help break up the old blocky crown.
  add("roof-cable-housing",[3.82,7.15,-2.02],[1.15,.72,.84],
    "darkSteel","roof");
  add("roof-cable-housing-cap",[3.82,7.56,-2.02],[1.26,.11,.96],
    "limestone","roof");

  // Turn local-space measurements into exactly the same transformed space as
  // the hero's destructible structural parts, then bind them to the nearest
  // suitable parent so fracture never leaves detail hovering in midair.
  return details.map((detail) => ({
    id: detail.id,
    shape: detail.shape,
    color: detail.color,
    rotation: detail.rotation,
    position: [
      WAREHOUSE_ORIGIN + detail.position[0] * SCALE[0],
      detail.position[1] * SCALE[1],
      detail.position[2] * SCALE[2],
    ] as Vec3,
    scale: [
      detail.scale[0] * SCALE[0],
      detail.scale[1] * SCALE[1],
      detail.scale[2] * SCALE[2],
    ] as Vec3,
    anchorId: anchorPart(detail, parts),
  }));
}
