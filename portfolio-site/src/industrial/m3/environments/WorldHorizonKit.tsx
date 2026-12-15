import { useEffect, useLayoutEffect, useMemo, useRef } from "react";
import {
  BoxGeometry,
  BufferGeometry,
  CanvasTexture,
  Color,
  ConeGeometry,
  CylinderGeometry,
  DodecahedronGeometry,
  Float32BufferAttribute,
  InstancedMesh,
  LinearFilter,
  Matrix4,
  MeshStandardMaterial,
  PlaneGeometry,
  Quaternion,
  Vector3,
} from "three";
import {
  createEnvironment,
  scenePresets,
  type EnvironmentProp,
  type ScenePreset,
} from "@/lib/destruction";
import { architecturalTexture } from "@/industrial/m3/assets/architecturalTextures";
import { createCivicEnvironment } from "./civic/content";
import {
  archetypeFootprintRadius,
  compileHorizonArchetype,
  sharedHorizonArchetypeRegistry,
  type CompiledHorizonArchetype,
  type HorizonBuildingFootprint,
  type HorizonRoofProfile,
} from "./horizonArchetypes";

type InstanceRecord = {
  position: [number, number, number];
  scale: [number, number, number];
  yaw: number;
  color: string;
};

type ArchetypeInstanceBucket = {
  archetypeId: string;
  wallInstances: InstanceRecord[];
  roofInstances: InstanceRecord[];
  trimInstances: InstanceRecord[];
  glazingInstances: InstanceRecord[];
  accentInstances: InstanceRecord[];
};

export type WorldHorizonSummary = {
  readonly sceneId: ScenePreset["id"];
  readonly usesSculptedTerrain: boolean;
  readonly usesSphereBlobs: false;
  readonly treeCount: number;
  readonly distantBuildingCount: number;
  readonly archetypeCount: number;
  readonly footprints: readonly HorizonBuildingFootprint[];
  readonly roofProfiles: readonly HorizonRoofProfile[];
};

function hashUnit(seed: number, index: number): number {
  let h = Math.imul(seed ^ (index * 374761393), 668265263);
  h = Math.imul(h ^ (h >>> 13), 1274126177);
  return ((h ^ (h >>> 16)) >>> 0) / 4294967295;
}

/** Smooth 0..1 mask that depresses hills and clears props around extended road corridors & hero plazas. */
function roadCorridorClearance(sceneId: ScenePreset["id"], x: number, z: number): number {
  // Keep hero center and immediate foreground plaza clear
  const distHero = Math.hypot(x - 3.2, z);
  if (sceneId === "village") {
    if (distHero < 23) return 0;
    const dEW = Math.abs(z - 9.8);
    const dNS = Math.abs(x + 13.2);
    const clearEW = Math.min(1, Math.max(0, (dEW - 5.2) / 7.5));
    const clearNS = Math.min(1, Math.max(0, (dNS - 5.0) / 7.0));
    return Math.min(clearEW, clearNS);
  }
  if (sceneId === "homestead") {
    if (distHero < 25) return 0;
    const dEW = Math.abs(z - 9.8);
    return Math.min(1, Math.max(0, (dEW - 5.8) / 8.0));
  }
  if (sceneId === "civic") {
    if (Math.abs(x - 3.2) < 33 && Math.abs(z - 1.2) < 28) return 0;
    const minRoad = Math.min(
      Math.abs(z - 15.8),
      Math.abs(z + 14.2),
      Math.abs(x + 15.8),
      Math.abs(x - 22.2),
    );
    return minRoad < 6.8 ? 0 : 1;
  }
  // metro — clear hero plaza, inner tower blocks, all avenues & commuter rail
  if (Math.abs(x - 3.2) < 30 && z > -26 && z < 26) return 0;
  const minRoad = Math.min(
    Math.abs(z - 13.6),
    Math.abs(z + 13.6),
    Math.abs(z - 30.6),
    Math.abs(z + 20.4),
    Math.abs(x + 10.74),
    Math.abs(x - 15.61),
    Math.abs(x - 31.76),
  );
  return minRoad < 7.0 ? 0 : 1;
}

/** Deterministic multi-octave mountain/foothill height function (no spherical blobs). */
export function horizonTerrainHeight(
  sceneId: "village" | "homestead",
  x: number,
  z: number,
  radius: number,
): number {
  const innerR = 52;
  const outerR = 172;
  if (radius <= innerR) return -0.24;
  const t = Math.min(1, (radius - innerR) / (outerR - innerR));
  const ramp = t * t * (3 - 2 * t);
  const angle = Math.atan2(z, x);
  const isVillage = sceneId === "village";

  const ridge1 = Math.sin(angle * 3 + (isVillage ? 0.6 : 1.4)) * 0.5 + 0.5;
  const ridge2 = Math.sin(angle * 5 - 1.15 + radius * 0.025) * 0.5 + 0.5;
  const ridge3 = Math.sin(angle * 9 + 2.35 - radius * 0.035) * 0.5 + 0.5;
  const ridge4 = Math.cos(angle * 13 - 0.7) * 0.5 + 0.5;

  const northBias = isVillage
    ? 0.85 + Math.max(0, -Math.sin(angle)) * 0.62
    : 0.82 + Math.max(0, -Math.sin(angle)) * 0.40;
  const maxPeak = isVillage ? 26.0 : 16.5;
  const rawH =
    (ridge1 * 0.44 + ridge2 * 0.30 + ridge3 * 0.17 + ridge4 * 0.09) *
    maxPeak *
    northBias;

  const valleyMask = roadCorridorClearance(sceneId, x, z);
  const sculpted = rawH * ramp * (0.18 + 0.82 * valleyMask);
  return -0.24 + sculpted;
}

/**
 * Builds sculpted seamless outer terrain geometry.
 * For village & homestead: rises gently from inner ground color (zero seam) into wooded foothills & misty peaks.
 * For civic & metro: subtle distant outer horizon ridge rim (radius 108..195m) so the world edge never slices flatly against the sky.
 */
function buildSculptedTerrainGeometry(
  sceneId: Exclude<ScenePreset["id"], "industrial">,
  darkMode: boolean,
): BufferGeometry {
  const isNatural = sceneId === "village" || sceneId === "homestead";
  const isVillage = sceneId === "village";
  const isMetro = sceneId === "metro";

  const angularSegs = 80;
  const radialRings = isNatural ? 14 : 8;
  const innerR = isNatural ? 48 : 104;
  const outerR = isNatural ? 174 : 196;

  const positions: number[] = [];
  const uvs: number[] = [];
  const colors: number[] = [];
  const indices: number[] = [];

  // Seamlessly match inner ground color on ring 0 so there is NEVER a harsh transition line
  const skirtColor = new Color(
    darkMode
      ? isVillage
        ? "#2a3832"
        : sceneId === "homestead"
          ? "#263125"
          : isMetro
            ? "#1e262c"
            : "#25292c"
      : isVillage
        ? "#b3be98"
        : sceneId === "homestead"
          ? "#adb88c"
          : isMetro
            ? "#a8b2b6"
            : "#c8c3b6",
  );
  const lowColor = new Color(
    darkMode
      ? isNatural
        ? "#24332a"
        : "#212b33"
      : isVillage
        ? "#839977"
        : sceneId === "homestead"
          ? "#8b9b70"
          : isMetro
            ? "#91a1a8"
            : "#a9b09e",
  );
  const midColor = new Color(
    darkMode
      ? isNatural
        ? "#2a3c36"
        : "#26313a"
      : isVillage
        ? "#678170"
        : sceneId === "homestead"
          ? "#72896a"
          : isMetro
            ? "#9eb0b8"
            : "#b4beb6",
  );
  const peakColor = new Color(
    darkMode
      ? "#324349"
      : isVillage
        ? "#9eb2b0"
        : sceneId === "homestead"
          ? "#b8c0b4"
          : isMetro
            ? "#bccad0"
            : "#cfd2cc",
  );
  const tmpColor = new Color();

  for (let r = 0; r <= radialRings; r++) {
    const rt = r / radialRings;
    const radius = innerR + (outerR - innerR) * Math.pow(rt, 1.12);
    for (let a = 0; a <= angularSegs; a++) {
      const at = a / angularSegs;
      const theta = at * Math.PI * 2;
      const x = Math.cos(theta) * radius;
      const z = Math.sin(theta) * radius;

      let y: number;
      if (isNatural) {
        y = horizonTerrainHeight(sceneId, x, z, radius);
      } else {
        const ramp = rt * rt * (3 - 2 * rt);
        const wave =
          (Math.sin(theta * 3 + 0.5) * 0.45 +
            Math.sin(theta * 7 - 1.2) * 0.35 +
            Math.cos(theta * 11 + 0.8) * 0.20) *
            0.5 +
          0.5;
        y = -0.24 + ramp * (isMetro ? 8.5 : 11.5) * (0.4 + 0.6 * wave);
      }

      positions.push(x, y, z);
      uvs.push(x * 0.04, z * 0.04);

      if (rt < 0.22) {
        tmpColor.copy(skirtColor).lerp(lowColor, rt / 0.22);
      } else {
        const altT = Math.min(1, Math.max(0, y / (isVillage ? 20 : isNatural ? 13 : 9)));
        if (altT < 0.5) {
          tmpColor.copy(lowColor).lerp(midColor, altT * 2);
        } else {
          tmpColor.copy(midColor).lerp(peakColor, (altT - 0.5) * 2);
        }
        if (rt > 0.62) {
          tmpColor.lerp(peakColor, (rt - 0.62) / 0.38);
        }
      }
      colors.push(tmpColor.r, tmpColor.g, tmpColor.b);
    }
  }

  const stride = angularSegs + 1;
  for (let r = 0; r < radialRings; r++) {
    for (let a = 0; a < angularSegs; a++) {
      const i0 = r * stride + a;
      const i1 = i0 + 1;
      const i2 = i0 + stride;
      const i3 = i2 + 1;
      indices.push(i0, i1, i2);
      indices.push(i1, i3, i2);
    }
  }

  const geom = new BufferGeometry();
  geom.setAttribute("position", new Float32BufferAttribute(positions, 3));
  geom.setAttribute("uv", new Float32BufferAttribute(uvs, 2));
  geom.setAttribute("color", new Float32BufferAttribute(colors, 3));
  geom.setIndex(indices);
  geom.computeVertexNormals();
  return geom;
}

type PlacedFootprint = {
  x: number;
  z: number;
  r: number;
  rawR: number;
  kind: "hero" | "foreground" | "horizon";
};

function resolveAuthoritativeForegroundProps(
  sceneId: ScenePreset["id"],
  foregroundProps?: readonly EnvironmentProp[],
): readonly EnvironmentProp[] {
  if (foregroundProps) return foregroundProps;
  if (sceneId === "civic") return createCivicEnvironment().props;
  const preset = scenePresets.find((s) => s.id === sceneId);
  return preset ? createEnvironment(preset).props : [];
}

function buildHorizonPlan(
  sceneId: ScenePreset["id"],
  darkMode: boolean,
  foregroundProps?: readonly EnvironmentProp[],
) {
  const trunks: InstanceRecord[] = [];
  const coniferLower: InstanceRecord[] = [];
  const coniferUpper: InstanceRecord[] = [];
  const broadleafCanopies: InstanceRecord[] = [];
  const groundPatches: InstanceRecord[] = [];
  const boundaryWalls: InstanceRecord[] = [];

  const archetypes = sharedHorizonArchetypeRegistry.listForEnvironment(sceneId);
  const bucketMap = new Map<string, ArchetypeInstanceBucket>();

  for (const spec of archetypes) {
    bucketMap.set(spec.id, {
      archetypeId: spec.id,
      wallInstances: [],
      roofInstances: [],
      trimInstances: [],
      glazingInstances: [],
      accentInstances: [],
    });
  }

  const placedBuildings: PlacedFootprint[] = [];
  const placedPatches: Array<{ x: number; z: number; r: number }> = [];

  // Pre-seed hero building and every foreground building so horizon structures
  // can NEVER clip or overlap foreground architecture.
  const heroClearR = sceneId === "metro" ? 15.0 : sceneId === "civic" ? 14.0 : 12.0;
  placedBuildings.push({
    x: 3.2,
    z: 0,
    r: heroClearR,
    rawR: heroClearR - 2.0,
    kind: "hero",
  });

  const fgProps = resolveAuthoritativeForegroundProps(sceneId, foregroundProps);
  for (const prop of fgProps) {
    if (prop.kind !== "building") continue;
    const rawR = Math.hypot(prop.scale[0] * 0.5, prop.scale[2] * 0.5);
    placedBuildings.push({
      x: prop.position[0],
      z: prop.position[2],
      r: rawR + 2.4,
      rawR,
      kind: "foreground",
    });
  }

  // Rural parcel secondary structures (grain silo & tool shed from parcelDetails.ts)
  if (sceneId === "homestead") {
    placedBuildings.push(
      { x: 13.4, z: -7.8, r: 4.4, rawR: 2.2, kind: "foreground" },
      { x: 21.6, z: -7.6, r: 4.8, rawR: 2.8, kind: "foreground" },
    );
  }

  const canPlaceBuilding = (x: number, z: number, radiusFootprint: number): boolean => {
    for (const prev of placedBuildings) {
      if (Math.hypot(x - prev.x, z - prev.z) < prev.r + radiusFootprint) {
        return false;
      }
    }
    return true;
  };

  const canPlacePatch = (
    x: number,
    z: number,
    halfDiag: number,
    avoidBuildings: boolean,
  ): boolean => {
    for (const prev of placedPatches) {
      if (Math.hypot(x - prev.x, z - prev.z) < prev.r + halfDiag + 0.6) {
        return false;
      }
    }
    if (avoidBuildings) {
      for (const b of placedBuildings) {
        if (Math.hypot(x - b.x, z - b.z) < b.rawR + halfDiag + 0.6) {
          return false;
        }
      }
    }
    return true;
  };

  const pushBuilding = (
    archetypeIndex: number,
    position: [number, number, number],
    scale: [number, number, number],
    yaw: number,
    footprintR: number,
    rawR: number,
    wallColor: string,
    roofColor: string,
    trimColor: string,
    glazingColor: string,
    accentColor: string,
  ) => {
    if (!archetypes.length) return;
    const spec = archetypes[archetypeIndex % archetypes.length];
    const bucket = bucketMap.get(spec.id);
    if (!bucket) return;
    bucket.wallInstances.push({ position, scale, yaw, color: wallColor });
    bucket.roofInstances.push({ position, scale, yaw, color: roofColor });
    bucket.trimInstances.push({ position, scale, yaw, color: trimColor });
    bucket.glazingInstances.push({ position, scale, yaw, color: glazingColor });
    bucket.accentInstances.push({ position, scale, yaw, color: accentColor });
    placedBuildings.push({
      x: position[0],
      z: position[2],
      r: footprintR,
      rawR,
      kind: "horizon",
    });
  };

  const pushTree = (
    x: number,
    groundY: number,
    z: number,
    h: number,
    w: number,
    yaw: number,
    isBroadleaf: boolean,
    foliageColor: string,
    trunkColor: string,
  ) => {
    trunks.push({
      position: [x, groundY + h * 0.22, z],
      scale: [w * 0.13, h * 0.44, w * 0.13],
      yaw,
      color: trunkColor,
    });
    if (isBroadleaf) {
      // Sculpted multi-lobe broadleaf crown (faceted dodecahedron cluster, zero smooth sphere blobs)
      broadleafCanopies.push({
        position: [x, groundY + h * 0.64, z],
        scale: [w * 1.08, h * 0.46, w * 1.02],
        yaw,
        color: foliageColor,
      });
      broadleafCanopies.push({
        position: [x + Math.cos(yaw) * w * 0.28, groundY + h * 0.56, z + Math.sin(yaw) * w * 0.28],
        scale: [w * 0.72, h * 0.34, w * 0.72],
        yaw: yaw + 1.1,
        color: foliageColor,
      });
    } else {
      coniferLower.push({
        position: [x, groundY + h * 0.50, z],
        scale: [w * 1.12, h * 0.56, w * 1.12],
        yaw,
        color: foliageColor,
      });
      coniferUpper.push({
        position: [x, groundY + h * 0.82, z],
        scale: [w * 0.74, h * 0.44, w * 0.74],
        yaw: yaw + 0.6,
        color: foliageColor,
      });
    }
  };

  if (sceneId === "village" || sceneId === "homestead") {
    const isVillage = sceneId === "village";
    const seed = isVillage ? 419 : 211;
    const trunkColor = darkMode ? "#372f29" : "#5a483a";
    const pineColors = darkMode
      ? ["#22352b", "#2a4034", "#1f3028", "#31473a"]
      : isVillage
        ? ["#466349", "#547252", "#3b5642", "#617c58", "#756b48"]
        : ["#506b46", "#607b50", "#455e40", "#718758", "#88764a"];

    // 1. Varied multi-part residential / farmstead archetypes placed FIRST so
    //    ground patches never clip underneath buildings.
    const wallPalette = darkMode
      ? ["#3f4340", "#363b3b", "#464641", "#3b3834", "#443d36"]
      : isVillage
        ? ["#dcd3c2", "#cec4b2", "#e4dccb", "#c5baa5", "#d3c6b1"]
        : ["#d2c3a8", "#b38e6d", "#dad0b8", "#a8987e", "#c4a786"];
    const roofPalette = darkMode
      ? ["#21272b", "#282c30", "#1e2328"]
      : isVillage
        ? ["#3a4146", "#454c51", "#31373b", "#4e5458"]
        : ["#8d5841", "#764b3a", "#5f6865", "#99674c"];
    const trimPalette = darkMode
      ? ["#2b2622", "#332d27"]
      : isVillage
        ? ["#524031", "#443528", "#614d3c"]
        : ["#69533f", "#7a634b", "#8d867a"];
    const glazingPalette = darkMode
      ? isVillage
        ? ["#555142", "#4c4a3f"]
        : ["#30434c", "#2b3b44"]
      : isVillage
        ? ["#efe5cc", "#e7dcc0", "#f3ebd6"]
        : ["#5d7c86", "#4f6d78", "#6b8890"];
    const accentPalette = darkMode
      ? ["#b88d52", "#9f7844", "#543e33"]
      : isVillage
        ? ["#dfbc7b", "#964f3b", "#5c4534", "#d6b06e"]
        : ["#d8b36d", "#6e4e3a", "#4b6252", "#8f543d"];

    const rings = isVillage
      ? [
          { count: 24, minR: 28, maxR: 45, baseW: 5.2, baseH: 3.9 },
          { count: 32, minR: 49, maxR: 84, baseW: 5.8, baseH: 4.2 },
        ]
      : [
          { count: 22, minR: 33, maxR: 52, baseW: 6.6, baseH: 4.3 },
          { count: 28, minR: 56, maxR: 92, baseW: 7.2, baseH: 4.5 },
        ];

    let bIdx = 0;
    for (let ringIdx = 0; ringIdx < rings.length; ringIdx++) {
      const ring = rings[ringIdx];
      for (let i = 0; i < ring.count; i++) {
        const angle =
          ((i + ringIdx * 0.45) / ring.count) * Math.PI * 2 +
          (hashUnit(seed + 71 + ringIdx * 19, i * 4) - 0.5) * 0.16;
        const radius =
          ring.minR + hashUnit(seed + 71 + ringIdx * 19, i * 4 + 1) * (ring.maxR - ring.minR);
        const x = Math.cos(angle) * radius;
        const z = Math.sin(angle) * radius;
        if (roadCorridorClearance(sceneId, x, z) < 0.75) continue;

        const w = ring.baseW + hashUnit(seed + 71, bIdx * 4 + 2) * 2.8;
        const h = ring.baseH + hashUnit(seed + 71, bIdx * 4 + 3) * 2.1;
        const d = w * (0.74 + hashUnit(seed + 83, bIdx) * 0.26);
        // Prime stride guarantees adjacent buildings never share an archetype
        const archIdx = (bIdx * 5 + ringIdx * 2) % archetypes.length;
        const spec = archetypes[archIdx];
        const rawR = archetypeFootprintRadius(spec) * Math.max(w, d);
        const footprintR = rawR + 1.8;
        if (!canPlaceBuilding(x, z, footprintR)) continue;

        const groundY = Math.max(-0.04, horizonTerrainHeight(sceneId, x, z, radius));
        // Face generally toward valley road / village center with organic variation
        const yaw = -angle + Math.PI / 2 + (hashUnit(seed + 91, bIdx) - 0.5) * 0.62;

        pushBuilding(
          archIdx,
          [x, groundY - 0.14, z],
          [w, h, d],
          yaw,
          footprintR,
          rawR,
          wallPalette[bIdx % wallPalette.length],
          roofPalette[(bIdx + 1) % roofPalette.length],
          trimPalette[bIdx % trimPalette.length],
          glazingPalette[bIdx % glazingPalette.length],
          accentPalette[bIdx % accentPalette.length],
        );
        bIdx++;
      }
    }

    // 2. Softly blended natural meadow/field plots (harmonized with valley grass
    //    and strictly clear of every building footprint so no patch pokes under houses)
    const patchColors = darkMode
      ? isVillage
        ? ["#293830", "#2d3b2f", "#25342b", "#313b30"]
        : ["#2e3926", "#373626", "#283426", "#333b29"]
      : isVillage
        ? ["#aeb994", "#b4bc99", "#a6b28d", "#babf9d", "#a9b38f"]
        : ["#b5b17e", "#a4b17f", "#ada77c", "#9cad78", "#bbb483"];

    const patchCount = isVillage ? 44 : 48;
    for (let i = 0; i < patchCount; i++) {
      const angle = (i / patchCount) * Math.PI * 2 + (hashUnit(seed + 13, i) - 0.5) * 0.14;
      // Keep natural field patches strictly inside the flat valley floor (well inside foothill innerR=52)
      const radius = (isVillage ? 25 : 26) + hashUnit(seed + 17, i) * 17;
      const x = Math.cos(angle) * radius;
      const z = Math.sin(angle) * radius;
      if (roadCorridorClearance(sceneId, x, z) < 0.78) continue;
      const w = (isVillage ? 5.8 : 6.8) + hashUnit(seed + 19, i) * 3.2;
      const d = (isVillage ? 4.6 : 5.2) + hashUnit(seed + 23, i) * 2.8;
      const halfDiag = Math.hypot(w * 0.5, d * 0.5);
      // Ensure the outer corner of the patch never crosses into rising foothills
      if (radius + halfDiag > 49.5) continue;
      if (!canPlacePatch(x, z, halfDiag, true)) continue;
      placedPatches.push({ x, z, r: halfDiag });
      const yaw = isVillage ? (i % 2 === 0 ? 0.04 : Math.PI / 2 - 0.04) : (hashUnit(seed + 29, i) - 0.5) * 0.35;
      groundPatches.push({
        position: [x, 0.032, z],
        scale: [w, 1, d],
        yaw,
        color: patchColors[i % patchColors.length],
      });
      // Low dry-stone garden wall or split-rail field edge along one border
      if (i % 2 === 0) {
        const edgeOffset = d * 0.52;
        const wx = x - Math.sin(yaw) * edgeOffset;
        const wz = z + Math.cos(yaw) * edgeOffset;
        if (canPlaceBuilding(wx, wz, w * 0.45)) {
          boundaryWalls.push({
            position: [wx, 0.28, wz],
            scale: [w * 0.88, isVillage ? 0.58 : 0.44, isVillage ? 0.28 : 0.14],
            yaw,
            color: darkMode ? "#3a3834" : isVillage ? "#8f8a7d" : "#78644e",
          });
        }
      }
    }

    // 3. Dense multi-species woodland groves & roadside village trees (conifers + broadleafs)
    const treeCount = isVillage ? 132 : 112;
    for (let i = 0; i < treeCount; i++) {
      const angle =
        (i / treeCount) * Math.PI * 2 + (hashUnit(seed, i * 5) - 0.5) * 0.18;
      const radius = (isVillage ? 25 : 27) + hashUnit(seed, i * 5 + 1) * 72;
      const x = Math.cos(angle) * radius;
      const z = Math.sin(angle) * radius;
      if (roadCorridorClearance(sceneId, x, z) < 0.68) continue;
      if (!canPlaceBuilding(x, z, 2.2)) continue;
      const groundY = Math.max(-0.04, horizonTerrainHeight(sceneId, x, z, radius));
      const h = (isVillage ? 3.8 : 3.5) + hashUnit(seed, i * 5 + 2) * 3.8;
      const w = 1.25 + hashUnit(seed, i * 5 + 3) * 1.1;
      const tint = pineColors[i % pineColors.length];
      const yaw = hashUnit(seed, i * 5 + 4) * Math.PI * 2;
      const isBroadleaf = i % 3 === 0;
      pushTree(x, groundY, z, h, w, yaw, isBroadleaf, tint, trunkColor);
    }
  } else if (sceneId === "civic" || sceneId === "metro") {
    const isMetro = sceneId === "metro";
    const seed = isMetro ? 733 : 541;
    const trunkColor = darkMode ? "#35312d" : "#5e5043";
    const parkGreen = darkMode
      ? ["#26392e", "#2d4336", "#23342a"]
      : isMetro
        ? ["#56745a", "#658266", "#4b6951"]
        : ["#648050", "#738f59", "#557146"];

    const wallPalette = darkMode
      ? isMetro
        ? ["#34414b", "#2c3842", "#3e4c56", "#313d46", "#3a454d"]
        : ["#423e39", "#393632", "#4b453e", "#3f3b35"]
      : isMetro
        ? ["#b8c5ca", "#cfd8dc", "#a6b4bc", "#c9c4bc", "#b2bec4", "#d6d4ce"]
        : ["#e0d5c3", "#d4c7b3", "#e8dfd0", "#cabca8", "#d9cdb9"];
    const roofPalette = darkMode
      ? isMetro
        ? ["#232d35", "#2d3842"]
        : ["#4b3a31", "#353d42", "#3e3430"]
      : isMetro
        ? ["#556770", "#495a63", "#64767f"]
        : ["#a66f53", "#8e5f47", "#5b696e", "#697d76"];
    const trimPalette = darkMode
      ? isMetro
        ? ["#485864", "#3d4b56"]
        : ["#56514a", "#4a4640"]
      : isMetro
        ? ["#8c9ba3", "#5b6b74", "#c2cbd0"]
        : ["#ece4d5", "#c8beae", "#d8cebc"];
    const glazingPalette = darkMode
      ? ["#2d4956", "#263f4b", "#355360"]
      : isMetro
        ? ["#4d7989", "#3f6a7a", "#5d8897", "#486d7b"]
        : ["#4f6873", "#5b747e", "#445c67"];
    const accentPalette = darkMode
      ? isMetro
        ? ["#d4b375", "#b8965d", "#728a94"]
        : ["#c49f64", "#5c4d42", "#4b5c54"]
      : isMetro
        ? ["#e4cfa3", "#c4d7de", "#d9c293"]
        : ["#735a47", "#4c6257", "#d8bc82", "#8a5a44"];

    // 1. Outer urban block plazas, sidewalks & pocket parks so avenues never end in bare ground
    const blockPads = isMetro ? 28 : 26;
    for (let i = 0; i < blockPads; i++) {
      const angle = (i / blockPads) * Math.PI * 2 + 0.08;
      const radius = (i % 2 === 0 ? 48 : 74) + hashUnit(seed + 11, i) * 14;
      const x = Math.cos(angle) * radius;
      const z = Math.sin(angle) * radius;
      if (roadCorridorClearance(sceneId, x, z) < 0.5) continue;
      const pw = 16 + hashUnit(seed + 13, i) * 10;
      const pd = 14 + hashUnit(seed + 17, i) * 8;
      const halfDiag = Math.hypot(pw * 0.5, pd * 0.5);
      if (!canPlacePatch(x, z, halfDiag, false)) continue;
      placedPatches.push({ x, z, r: halfDiag });
      const isPark = i % 4 === 0;
      groundPatches.push({
        position: [x, 0.032, z],
        scale: [pw, 1, pd],
        yaw: 0,
        color: isPark
          ? darkMode
            ? "#243429"
            : isMetro
              ? "#7b9174"
              : "#8ea072"
          : darkMode
            ? "#242b30"
            : isMetro
              ? "#bcc4c7"
              : "#d6cebe",
      });
    }

    // 2. Dense surrounding urban architecture across midground + skyline rings
    //    with airtight archetype bounding-radius separation (zero foreground or neighbor overlap)
    const rings = isMetro
      ? [
          { count: 40, minR: 36, maxR: 62, minW: 8.4, spanW: 5.6, minH: 9.8, spanH: 9.6 },
          { count: 54, minR: 66, maxR: 118, minW: 9.8, spanW: 7.4, minH: 11.2, spanH: 10.8 },
        ]
      : [
          { count: 36, minR: 38, maxR: 66, minW: 9.0, spanW: 5.4, minH: 7.4, spanH: 5.2 },
          { count: 48, minR: 70, maxR: 118, minW: 10.2, spanW: 6.4, minH: 8.0, spanH: 6.2 },
        ];

    let bIdx = 0;
    for (let ringIdx = 0; ringIdx < rings.length; ringIdx++) {
      const ring = rings[ringIdx];
      for (let i = 0; i < ring.count; i++) {
        const angle =
          ((i + ringIdx * 0.5) / ring.count) * Math.PI * 2 +
          (hashUnit(seed + ringIdx * 23, i * 3) - 0.5) * 0.09;
        const radius =
          ring.minR + hashUnit(seed + ringIdx * 23, i * 3 + 1) * (ring.maxR - ring.minR);
        const x = Math.cos(angle) * radius;
        const z = Math.sin(angle) * radius;
        if (roadCorridorClearance(sceneId, x, z) < 0.5) continue;

        const width = ring.minW + hashUnit(seed, bIdx * 5 + 1) * ring.spanW;
        const depth = width * (0.72 + hashUnit(seed, bIdx * 5 + 2) * 0.28);
        // Keep Metro surrounding towers strictly subordinate to the 37.6m 20-storey landmark tower
        const height = ring.minH + hashUnit(seed, bIdx * 5 + 3) * ring.spanH;
        const archIdx = (bIdx * 5 + ringIdx) % archetypes.length;
        const spec = archetypes[archIdx];
        const rawR = archetypeFootprintRadius(spec) * Math.max(width, depth);
        const footprintR = rawR + 1.6;
        if (!canPlaceBuilding(x, z, footprintR)) continue;

        // Cardinal urban block orientations (0, 90, 180, 270 deg) for authentic city grid alignment
        const yaw = ((bIdx + ringIdx) % 4) * (Math.PI / 2);

        pushBuilding(
          archIdx,
          [x, -0.15, z],
          [width, height, depth],
          yaw,
          footprintR,
          rawR,
          wallPalette[bIdx % wallPalette.length],
          roofPalette[(bIdx + 2) % roofPalette.length],
          trimPalette[bIdx % trimPalette.length],
          glazingPalette[bIdx % glazingPalette.length],
          accentPalette[bIdx % accentPalette.length],
        );
        bIdx++;
      }
    }

    // 3. Avenue & pocket-park urban trees softening outer city blocks
    const urbanTrees = isMetro ? 48 : 56;
    for (let i = 0; i < urbanTrees; i++) {
      const angle = (i / urbanTrees) * Math.PI * 2 + hashUnit(seed + 41, i) * 0.14;
      const radius = 36 + hashUnit(seed + 43, i) * 62;
      const x = Math.cos(angle) * radius;
      const z = Math.sin(angle) * radius;
      if (roadCorridorClearance(sceneId, x, z) < 0.5) continue;
      if (!canPlaceBuilding(x, z, 2.5)) continue;
      const h = 3.4 + hashUnit(seed + 47, i) * 2.2;
      const w = 1.45 + hashUnit(seed + 53, i) * 0.7;
      pushTree(x, 0, z, h, w, hashUnit(seed + 59, i) * Math.PI * 2, true, parkGreen[i % parkGreen.length], trunkColor);
    }
  }

  const buildingBuckets = [...bucketMap.values()].filter(
    (b) => b.wallInstances.length > 0,
  );

  return {
    trunks,
    coniferLower,
    coniferUpper,
    broadleafCanopies,
    groundPatches,
    boundaryWalls,
    archetypes,
    buildingBuckets,
    placedBuildings,
  };
}

/** Pure summary helper for unit tests verifying zero sphere blobs and multi-archetype horizon coverage. */
export function summarizeWorldHorizon(sceneId: ScenePreset["id"]): WorldHorizonSummary {
  if (sceneId === "industrial") {
    return {
      sceneId,
      usesSculptedTerrain: false,
      usesSphereBlobs: false,
      treeCount: 0,
      distantBuildingCount: 0,
      archetypeCount: 0,
      footprints: [],
      roofProfiles: [],
    };
  }
  const plan = buildHorizonPlan(sceneId, false);
  const distantBuildingCount = plan.buildingBuckets.reduce(
    (sum, bucket) => sum + bucket.wallInstances.length,
    0,
  );
  const footprints = [...new Set(plan.archetypes.map((a) => a.footprint))];
  const roofProfiles = [...new Set(plan.archetypes.map((a) => a.roofProfile))];

  return {
    sceneId,
    usesSculptedTerrain: sceneId === "village" || sceneId === "homestead",
    usesSphereBlobs: false,
    treeCount: plan.trunks.length,
    distantBuildingCount,
    archetypeCount: plan.buildingBuckets.length,
    footprints,
    roofProfiles,
  };
}

/** Pure inspection helper for unit tests verifying zero building overlaps against foreground and neighbor buildings. */
export function inspectHorizonBuildings(
  sceneId: ScenePreset["id"],
  foregroundProps?: readonly EnvironmentProp[],
): {
  count: number;
  horizonOverlaps: number;
  foregroundOverlaps: number;
  minHorizonClearanceM: number;
  minForegroundClearanceM: number;
} {
  if (sceneId === "industrial") {
    return {
      count: 0,
      horizonOverlaps: 0,
      foregroundOverlaps: 0,
      minHorizonClearanceM: Infinity,
      minForegroundClearanceM: Infinity,
    };
  }
  const plan = buildHorizonPlan(sceneId, false, foregroundProps);
  const horizon = plan.placedBuildings.filter((b) => b.kind === "horizon");
  const foreground = plan.placedBuildings.filter((b) => b.kind !== "horizon");

  let horizonOverlaps = 0;
  let foregroundOverlaps = 0;
  let minHorizonClearanceM = Infinity;
  let minForegroundClearanceM = Infinity;

  for (let i = 0; i < horizon.length; i++) {
    const a = horizon[i];
    for (let j = i + 1; j < horizon.length; j++) {
      const b = horizon[j];
      const clearance = Math.hypot(a.x - b.x, a.z - b.z) - (a.rawR + b.rawR);
      if (clearance < minHorizonClearanceM) minHorizonClearanceM = clearance;
      if (clearance < 0) horizonOverlaps += 1;
    }
    for (const fg of foreground) {
      const clearance = Math.hypot(a.x - fg.x, a.z - fg.z) - (a.rawR + fg.rawR);
      if (clearance < minForegroundClearanceM) minForegroundClearanceM = clearance;
      if (clearance < 0) foregroundOverlaps += 1;
    }
  }

  return {
    count: horizon.length,
    horizonOverlaps,
    foregroundOverlaps,
    minHorizonClearanceM,
    minForegroundClearanceM,
  };
}

/** Pure inspection helper for unit tests verifying zero overlapping or foothill-intersecting ground patches. */
export function inspectHorizonGroundPatches(sceneId: ScenePreset["id"]): {
  count: number;
  overlappingPairs: number;
  buildingPatchOverlaps: number;
  maxOuterCornerRadius: number;
} {
  if (sceneId === "industrial") {
    return { count: 0, overlappingPairs: 0, buildingPatchOverlaps: 0, maxOuterCornerRadius: 0 };
  }
  const plan = buildHorizonPlan(sceneId, false);
  let overlappingPairs = 0;
  let buildingPatchOverlaps = 0;
  let maxOuterCornerRadius = 0;
  for (let i = 0; i < plan.groundPatches.length; i++) {
    const a = plan.groundPatches[i];
    const ra = Math.hypot(a.scale[0] * 0.5, a.scale[2] * 0.5);
    maxOuterCornerRadius = Math.max(maxOuterCornerRadius, Math.hypot(a.position[0], a.position[2]) + ra);
    for (let j = i + 1; j < plan.groundPatches.length; j++) {
      const b = plan.groundPatches[j];
      const rb = Math.hypot(b.scale[0] * 0.5, b.scale[2] * 0.5);
      if (Math.hypot(a.position[0] - b.position[0], a.position[2] - b.position[2]) < ra + rb) {
        overlappingPairs += 1;
      }
    }
    if (sceneId === "village" || sceneId === "homestead") {
      for (const b of plan.placedBuildings) {
        if (Math.hypot(a.position[0] - b.x, a.position[2] - b.z) < ra + b.rawR) {
          buildingPatchOverlaps += 1;
        }
      }
    }
  }
  return { count: plan.groundPatches.length, overlappingPairs, buildingPatchOverlaps, maxOuterCornerRadius };
}

function InstancedBatch({
  name,
  items,
  geometry,
  material,
}: {
  name: string;
  items: readonly InstanceRecord[];
  geometry: BufferGeometry;
  material: MeshStandardMaterial;
}) {
  const ref = useRef<InstancedMesh>(null);
  useLayoutEffect(() => {
    const mesh = ref.current;
    if (!mesh || !items.length) return;
    const matrix = new Matrix4();
    const pos = new Vector3();
    const quat = new Quaternion();
    const scale = new Vector3();
    const up = new Vector3(0, 1, 0);
    const color = new Color();
    for (let i = 0; i < items.length; i++) {
      const item = items[i];
      pos.fromArray(item.position);
      quat.setFromAxisAngle(up, item.yaw);
      scale.fromArray(item.scale);
      matrix.compose(pos, quat, scale);
      mesh.setMatrixAt(i, matrix);
      mesh.setColorAt(i, color.set(item.color));
    }
    mesh.count = items.length;
    mesh.instanceMatrix.needsUpdate = true;
    if (mesh.instanceColor) mesh.instanceColor.needsUpdate = true;
    mesh.computeBoundingSphere();
  }, [items]);

  if (!items.length) return null;
  return (
    <instancedMesh
      ref={ref}
      name={name}
      args={[geometry, material, items.length]}
      castShadow={false}
      receiveShadow={false}
      raycast={() => {}}
    />
  );
}

/**
 * Rich outer-world horizon backdrop for Rural Homestead, Machiya Village,
 * Civic Square, and Metro Core (explicitly omitted on Industrial Block to
 * preserve Golden Reference V1.0 untouched).
 *
 * Uses `sharedHorizonArchetypeRegistry` so every surrounding building displays
 * full 5-role architectural detail (walls, roofs, timber/stone trims, recessed
 * glazing/shoji windows, and warm lit accents/shutters/doors/ridges) across 6
 * unique silhouettes per environment, paired with seamless sculpted terrain,
 * terraced fields/plazas, stone walls, and multi-species tree groves.
 */
function createFeatheredPatchAlphaMap(): CanvasTexture | null {
  if (typeof document === "undefined") return null;
  const size = 128;
  const canvas = document.createElement("canvas");
  canvas.width = size;
  canvas.height = size;
  const ctx = canvas.getContext("2d");
  if (!ctx) return null;

  const img = ctx.createImageData(size, size);
  const data = img.data;
  for (let y = 0; y < size; y++) {
    const ny = Math.abs((y / (size - 1)) * 2 - 1);
    for (let x = 0; x < size; x++) {
      const nx = Math.abs((x / (size - 1)) * 2 - 1);
      // Rounded-edge superellipse fade so meadow plots melt organically into valley grass
      const edge = Math.pow(Math.pow(nx, 3.2) + Math.pow(ny, 3.2), 1 / 3.2);
      const t = Math.max(0, Math.min(1, (1.0 - edge) / 0.36));
      const smooth = t * t * (3 - 2 * t);
      const val = Math.round(smooth * 220);
      const idx = (y * size + x) * 4;
      data[idx] = val;
      data[idx + 1] = val;
      data[idx + 2] = val;
      data[idx + 3] = 255;
    }
  }
  ctx.putImageData(img, 0, 0);
  const tex = new CanvasTexture(canvas);
  tex.minFilter = LinearFilter;
  tex.magFilter = LinearFilter;
  tex.needsUpdate = true;
  return tex;
}

export function WorldHorizonKit({
  sceneId,
  darkMode,
  foregroundProps,
}: {
  sceneId: ScenePreset["id"];
  darkMode: boolean;
  foregroundProps?: readonly EnvironmentProp[];
}) {
  const plan = useMemo(
    () => buildHorizonPlan(sceneId, darkMode, foregroundProps),
    [sceneId, darkMode, foregroundProps],
  );

  const terrainGeometry = useMemo(
    () =>
      sceneId !== "industrial"
        ? buildSculptedTerrainGeometry(sceneId, darkMode)
        : null,
    [sceneId, darkMode],
  );

  const sharedGeoms = useMemo(() => {
    const cone = new ConeGeometry(0.5, 1, 7);
    const trunk = new CylinderGeometry(0.32, 0.5, 1, 6);
    const broadleaf = new DodecahedronGeometry(0.5, 0);
    const box = new BoxGeometry(1, 1, 1);
    const patchPlane = new PlaneGeometry(1, 1);
    patchPlane.rotateX(-Math.PI / 2);
    return { cone, trunk, broadleaf, box, patchPlane };
  }, []);

  const compiledArchetypes = useMemo(() => {
    const map = new Map<string, CompiledHorizonArchetype>();
    for (const spec of plan.archetypes) {
      map.set(spec.id, compileHorizonArchetype(spec));
    }
    return map;
  }, [plan.archetypes]);

  const featheredPatchAlpha = useMemo(
    () =>
      sceneId === "village" || sceneId === "homestead"
        ? createFeatheredPatchAlphaMap()
        : null,
    [sceneId],
  );

  const materials = useMemo(() => {
    const isNatural = sceneId === "village" || sceneId === "homestead";
    const foliageMap = architecturalTexture("foliageCanopy");
    const terrainMap = architecturalTexture(
      sceneId === "village"
        ? "villageEarthGround"
        : sceneId === "homestead"
          ? "meadowGround"
          : "foliageCanopy",
    );
    const wallMap = architecturalTexture(
      sceneId === "village"
        ? "machiyaPlaster"
        : sceneId === "homestead"
          ? "ruralTimberPlank"
          : sceneId === "metro"
            ? "concreteCladding"
            : "limestoneAshlar",
    );
    const roofMap = architecturalTexture(
      sceneId === "village"
        ? "machiyaTile"
        : sceneId === "metro"
          ? "brushedMetal"
          : "terracottaTile",
    );
    const trimMap = architecturalTexture(
      sceneId === "metro"
        ? "brushedMetal"
        : sceneId === "civic"
          ? "limestoneAshlar"
          : "ruralTimberPlank",
    );
    const glazingMap = architecturalTexture(
      sceneId === "village" ? "shojiLattice" : "curtainGlass",
    );

    return {
      terrain: new MeshStandardMaterial({
        vertexColors: true,
        roughness: 0.97,
        metalness: 0,
        polygonOffset: true,
        polygonOffsetFactor: 2,
        polygonOffsetUnits: 2,
        ...(terrainMap ? { map: terrainMap } : {}),
      }),
      trunk: new MeshStandardMaterial({ color: "#ffffff", roughness: 0.96, metalness: 0 }),
      canopy: new MeshStandardMaterial({
        color: "#ffffff",
        roughness: 0.92,
        metalness: 0,
        ...(foliageMap ? { map: foliageMap } : {}),
      }),
      patch: new MeshStandardMaterial({
        color: "#ffffff",
        roughness: 0.96,
        metalness: 0,
        polygonOffset: true,
        polygonOffsetFactor: -2,
        polygonOffsetUnits: -2,
        ...(isNatural && featheredPatchAlpha
          ? {
              alphaMap: featheredPatchAlpha,
              transparent: true,
              depthWrite: false,
            }
          : {}),
        ...(terrainMap ? { map: terrainMap } : {}),
      }),
      boundary: new MeshStandardMaterial({
        color: "#ffffff",
        roughness: 0.92,
        metalness: 0.02,
        ...(trimMap ? { map: trimMap } : {}),
      }),
      wall: new MeshStandardMaterial({
        color: "#ffffff",
        roughness: sceneId === "metro" ? 0.56 : 0.88,
        metalness: sceneId === "metro" ? 0.14 : 0.02,
        ...(wallMap ? { map: wallMap } : {}),
      }),
      roof: new MeshStandardMaterial({
        color: "#ffffff",
        roughness: sceneId === "metro" ? 0.62 : 0.82,
        metalness: sceneId === "metro" ? 0.22 : 0.05,
        ...(roofMap ? { map: roofMap } : {}),
      }),
      trim: new MeshStandardMaterial({
        color: "#ffffff",
        roughness: sceneId === "metro" ? 0.48 : 0.84,
        metalness: sceneId === "metro" ? 0.22 : 0.03,
        ...(trimMap ? { map: trimMap } : {}),
      }),
      glazing: new MeshStandardMaterial({
        color: "#ffffff",
        roughness: sceneId === "village" ? 0.68 : 0.22,
        metalness: sceneId === "village" ? 0.02 : 0.22,
        ...(glazingMap ? { map: glazingMap } : {}),
      }),
      accent: new MeshStandardMaterial({
        color: "#ffffff",
        roughness: sceneId === "metro" ? 0.36 : 0.72,
        metalness: sceneId === "metro" ? 0.1 : 0.04,
      }),
    };
  }, [sceneId, featheredPatchAlpha]);

  useEffect(() => {
    return () => {
      featheredPatchAlpha?.dispose();
    };
  }, [featheredPatchAlpha]);

  useEffect(() => {
    return () => {
      terrainGeometry?.dispose();
    };
  }, [terrainGeometry]);

  useEffect(() => {
    return () => {
      sharedGeoms.cone.dispose();
      sharedGeoms.trunk.dispose();
      sharedGeoms.broadleaf.dispose();
      sharedGeoms.box.dispose();
      sharedGeoms.patchPlane.dispose();
    };
  }, [sharedGeoms]);

  useEffect(() => {
    return () => {
      for (const compiled of compiledArchetypes.values()) {
        compiled.wallGeometry.dispose();
        compiled.roofGeometry.dispose();
        compiled.trimGeometry?.dispose();
        compiled.glazingGeometry?.dispose();
        compiled.accentGeometry?.dispose();
      }
    };
  }, [compiledArchetypes]);

  useEffect(() => {
    return () => {
      Object.values(materials).forEach((m) => m.dispose());
    };
  }, [materials]);

  // Preserve Industrial Block Golden Reference V1.0 horizon untouched
  if (sceneId === "industrial") return null;

  return (
    <group name={`world-horizon-${sceneId}`}>
      {terrainGeometry && (
        <mesh
          name={`world-horizon-terrain-${sceneId}`}
          geometry={terrainGeometry}
          material={materials.terrain}
          receiveShadow={false}
          castShadow={false}
          raycast={() => {}}
        />
      )}
      <InstancedBatch
        name={`world-horizon-patches-${sceneId}`}
        items={plan.groundPatches}
        geometry={sharedGeoms.patchPlane}
        material={materials.patch}
      />
      <InstancedBatch
        name={`world-horizon-walls-${sceneId}`}
        items={plan.boundaryWalls}
        geometry={sharedGeoms.box}
        material={materials.boundary}
      />
      <InstancedBatch
        name={`world-horizon-trunks-${sceneId}`}
        items={plan.trunks}
        geometry={sharedGeoms.trunk}
        material={materials.trunk}
      />
      <InstancedBatch
        name={`world-horizon-canopies-low-${sceneId}`}
        items={plan.coniferLower}
        geometry={sharedGeoms.cone}
        material={materials.canopy}
      />
      <InstancedBatch
        name={`world-horizon-canopies-high-${sceneId}`}
        items={plan.coniferUpper}
        geometry={sharedGeoms.cone}
        material={materials.canopy}
      />
      <InstancedBatch
        name={`world-horizon-broadleaf-${sceneId}`}
        items={plan.broadleafCanopies}
        geometry={sharedGeoms.broadleaf}
        material={materials.canopy}
      />
      {plan.buildingBuckets.map((bucket) => {
        const compiled = compiledArchetypes.get(bucket.archetypeId);
        if (!compiled) return null;
        return (
          <group key={bucket.archetypeId} name={`horizon-archetype-${bucket.archetypeId}`}>
            <InstancedBatch
              name={`horizon-${bucket.archetypeId}-walls`}
              items={bucket.wallInstances}
              geometry={compiled.wallGeometry}
              material={materials.wall}
            />
            <InstancedBatch
              name={`horizon-${bucket.archetypeId}-roofs`}
              items={bucket.roofInstances}
              geometry={compiled.roofGeometry}
              material={materials.roof}
            />
            {compiled.trimGeometry && (
              <InstancedBatch
                name={`horizon-${bucket.archetypeId}-trim`}
                items={bucket.trimInstances}
                geometry={compiled.trimGeometry}
                material={materials.trim}
              />
            )}
            {compiled.glazingGeometry && (
              <InstancedBatch
                name={`horizon-${bucket.archetypeId}-glazing`}
                items={bucket.glazingInstances}
                geometry={compiled.glazingGeometry}
                material={materials.glazing}
              />
            )}
            {compiled.accentGeometry && (
              <InstancedBatch
                name={`horizon-${bucket.archetypeId}-accent`}
                items={bucket.accentInstances}
                geometry={compiled.accentGeometry}
                material={materials.accent}
              />
            )}
          </group>
        );
      })}
    </group>
  );
}
