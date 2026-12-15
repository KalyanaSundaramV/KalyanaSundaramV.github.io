import {
  createBuilding, createEnvironment, scenePresets,
  type BuildingPartSpec, type EnvironmentLayout, type EnvironmentProp,
  type EnvironmentSurface, type ScenePreset, type Vec3,
} from "@/lib/destruction";
import type { EnvironmentDefinition, ResolvedEnvironment } from "./types";
import { assertValidEnvironment } from "./validation";

const copy3 = (v: Vec3): Vec3 => [...v];
function clonePart(part: BuildingPartSpec): BuildingPartSpec {
  return { ...part, position: copy3(part.position), scale: copy3(part.scale), rotation: copy3(part.rotation) };
}
function cloneSurface(surface: EnvironmentSurface): EnvironmentSurface {
  return { ...surface, position: copy3(surface.position), scale: copy3(surface.scale) };
}
function cloneProp(prop: EnvironmentProp): EnvironmentProp {
  return {
    ...prop, position: copy3(prop.position), scale: copy3(prop.scale),
    ...(prop.path ? { path: { ...prop.path } } : {}),
    ...(prop.roadAccess ? { roadAccess: { ...prop.roadAccess } } : {}),
  };
}
const isTraffic = (p: EnvironmentProp) => p.kind === "vehicle" || p.kind === "train";
const isPopulation = (p: EnvironmentProp) => p.kind === "pedestrian" || p.kind === "animal";

/** Supplies existing Surface/AnimatedEnvironmentProp without a new traffic simulator. */
export function adaptTerrain(def: EnvironmentDefinition): EnvironmentSurface[] {
  return def.content.surfaces.map(surface => ({
    ...cloneSurface(surface),
    color: def.palette.surface[surface.kind] ?? surface.color,
  }));
}
export function adaptRoads(def: EnvironmentDefinition): EnvironmentSurface[] {
  return def.content.roads.map(road => ({
    ...cloneSurface(road), color: def.palette.surface[road.kind] ?? road.color,
  }));
}
export function adaptTraffic(def: EnvironmentDefinition): EnvironmentProp[] {
  return def.content.agents.traffic.map(cloneProp);
}
export function adaptPopulation(def: EnvironmentDefinition): EnvironmentProp[] {
  return def.content.agents.population.map(cloneProp);
}
export function adaptBuildings(def: EnvironmentDefinition, legacy: ScenePreset): BuildingPartSpec[] {
  const active = def.content.buildings.archetypes.find(a => a.id === def.content.buildings.active);
  if (!active) throw new Error(`Missing building archetype in ${def.id}`);
  const parts = active.source === "legacy-industrial"
    ? createBuilding(legacy)
    : [...(active.parts ?? [])];
  return parts.map(part => ({
    ...clonePart(part),
    color: def.content.mode === "legacy-industrial"
      ? part.color
      : def.palette.materials[part.material] ?? part.color,
  }));
}

/** Industrial adapter returns the same exact generated layout and building specs. */
export function resolveEnvironment(def: EnvironmentDefinition): ResolvedEnvironment {
  assertValidEnvironment(def);
  const legacy = scenePresets.find(item => item.id === def.compatibilitySceneId);
  if (!legacy) throw new Error("V4_M2_10 industrial scene preset unavailable");
  const scene: ScenePreset = def.content.mode === "legacy-industrial"
    ? { ...legacy }
    : { ...legacy, sky: def.palette.sky, ground: def.palette.ground, accent: def.palette.accent,
        label: def.label, defaultTool: def.destruction.defaultTool, seed: def.seed };
  const layout: EnvironmentLayout = def.content.mode === "legacy-industrial"
    ? createEnvironment(legacy)
    : {
      surfaces: [...adaptRoads(def), ...adaptTerrain(def)],
      props: [...def.content.props.map(cloneProp), ...adaptTraffic(def), ...adaptPopulation(def)],
      overviewDistance: def.camera.radius,
    };
  const buildingParts = adaptBuildings(def, legacy);
  const props = layout.props;
  return {
    definition: def,
    scene,
    layout: {
      surfaces: layout.surfaces.map(cloneSurface),
      props: props.map(cloneProp),
      overviewDistance: layout.overviewDistance,
    },
    buildingParts,
    traffic: props.filter(isTraffic),
    population: props.filter(isPopulation),
  };
}

export function findDefaultTarget(parts: readonly BuildingPartSpec[], point: Vec3) {
  if (!parts.length) throw new Error("Cannot target an empty building");
  let closest = parts[0];
  let distance = Number.POSITIVE_INFINITY;
  for (const part of parts) {
    const dx = Math.max(Math.abs(point[0] - part.position[0]) - part.scale[0] / 2, 0);
    const dy = Math.max(Math.abs(point[1] - part.position[1]) - part.scale[1] / 2, 0);
    const dz = Math.max(Math.abs(point[2] - part.position[2]) - part.scale[2] / 2, 0);
    const current = Math.hypot(dx, dy, dz);
    if (current < distance) { closest = part; distance = current; }
  }
  return { point: [...closest.position] as Vec3, partId: closest.id, label: `${closest.kind} - level ${closest.level + 1}` };
}

/** Existing core strength table remains authoritative; this is a per-world factor. */
export function materialResistanceFactor(def: EnvironmentDefinition | undefined, material: BuildingPartSpec["material"]): number {
  return def?.destruction.strengthMultiplier[material] ?? 1;
}
