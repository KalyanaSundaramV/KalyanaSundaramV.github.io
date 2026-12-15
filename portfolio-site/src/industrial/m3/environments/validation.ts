import type { BuildingPartSpec, EnvironmentProp, EnvironmentSurface } from "@/lib/destruction";
import type { EnvironmentDefinition } from "./types";

const identifier = /^[a-z0-9][a-z0-9-]*$/;
const validColor = /^#[0-9a-fA-F]{6}$/;
const finite3 = (items: readonly number[]) => items.length === 3 && items.every(Number.isFinite);
const msg = (errors: string[], condition: boolean, message: string) => {
  if (!condition) errors.push(message);
};
function checkUniqueIds(errors: string[], label: string, entries: readonly { id: string }[]) {
  const used = new Set<string>();
  for (const entry of entries) {
    msg(errors, identifier.test(entry.id), `${label}: invalid id ${entry.id}`);
    msg(errors, !used.has(entry.id), `${label}: duplicate id ${entry.id}`);
    used.add(entry.id);
  }
}
function checkParts(errors: string[], parts: readonly BuildingPartSpec[]) {
  for (const item of parts) {
    msg(errors, finite3(item.position) && finite3(item.scale) && finite3(item.rotation), `part ${item.id}: invalid transform`);
    msg(errors, item.scale.every(n => n > 0), `part ${item.id}: scale must be positive`);
    msg(errors, validColor.test(item.color), `part ${item.id}: invalid color`);
    msg(errors, Number.isInteger(item.fragmentCount) && item.fragmentCount >= 0, `part ${item.id}: invalid fragments`);
  }
}
function checkProps(errors: string[], entries: readonly EnvironmentProp[]) {
  for (const prop of entries) {
    msg(errors, finite3(prop.position) && finite3(prop.scale), `prop ${prop.id}: invalid transform`);
    msg(errors, prop.scale.every(n => n > 0), `prop ${prop.id}: invalid scale`);
    if (prop.path) {
      msg(errors, prop.path.distance > 0 && prop.path.speed >= 0, `prop ${prop.id}: invalid motion path`);
    }
  }
}
function checkSurfaces(errors: string[], entries: readonly EnvironmentSurface[]) {
  for (const surface of entries) {
    msg(errors, finite3(surface.position) && finite3(surface.scale), `surface ${surface.id}: invalid transform`);
    msg(errors, surface.scale.every(n => n > 0), `surface ${surface.id}: invalid scale`);
  }
}
const safeUrl = (url: string) =>
  url.startsWith("/") && !url.startsWith("//") && !url.includes("..") ||
  /^https:\/\//.test(url);

/** Side-effect-free; usable by tooling before a browser or Three context exists. */
export function validateEnvironmentDefinition(def: EnvironmentDefinition): string[] {
  const errors: string[] = [];
  msg(errors, identifier.test(def.id), "environment id must be kebab-case");
  msg(errors, def.label.trim().length > 0, "environment label required");
  msg(errors, def.references.every(item => Boolean(item.trim())), "empty reference identifier");
  msg(errors, def.compatibilitySceneId === "industrial", "unsupported compatibility scene");
  for (const [name, color] of Object.entries(def.palette)) {
    if (typeof color === "string") msg(errors, validColor.test(color), `invalid palette ${name}`);
  }
  for (const [name, color] of Object.entries(def.palette.materials)) {
    msg(errors, validColor.test(color), `invalid material color ${name}`);
  }
  for (const [name, color] of Object.entries(def.palette.surface)) {
    msg(errors, validColor.test(color), `invalid surface color ${name}`);
  }
  msg(errors, def.content.terrain.groundSize.length === 3 && def.content.terrain.groundSize.every(n => n > 0), "invalid terrain groundSize");
  const { overview, focus } = def.camera;
  for (const [name, view] of Object.entries({overview, focus})) {
    msg(errors, finite3(view.position) && finite3(view.target) && view.zoom > 0, `invalid camera ${name}`);
  }
  msg(errors, def.camera.near > 0 && def.camera.far > def.camera.near, "invalid camera clip planes");
  msg(errors, def.camera.radius > 0, "invalid camera radius");
  const source = def.content.buildings.archetypes;
  checkUniqueIds(errors, "archetype", source);
  msg(errors, source.some(a => a.id === def.content.buildings.active), "missing active archetype");
  msg(errors, source.length > 0, "no building archetypes");
  for (const archetype of source) {
    if (archetype.source === "parts") {
      msg(errors, (archetype.parts?.length ?? 0) > 0, `${archetype.id}: missing parts`);
      checkUniqueIds(errors, "building parts", archetype.parts ?? []);
      checkParts(errors, archetype.parts ?? []);
    } else if (def.content.mode !== "legacy-industrial") {
      errors.push(`${archetype.id}: legacy archetype only supported by legacy-industrial mode`);
    }
  }
  const { roads, surfaces, props, agents } = def.content;
  const allProps = [...props, ...agents.traffic, ...agents.population];
  checkUniqueIds(errors, "environment surfaces", [...roads, ...surfaces]);
  checkUniqueIds(errors, "environment props", allProps);
  checkSurfaces(errors, [...roads, ...surfaces]);
  checkProps(errors, allProps);
  for (const agent of agents.traffic) {
    msg(errors, agent.kind === "vehicle" || agent.kind === "train", `traffic agent ${agent.id} must be vehicle/train`);
  }
  for (const agent of agents.population) {
    msg(errors, agent.kind === "pedestrian" || agent.kind === "animal", `population agent ${agent.id} must be pedestrian/animal`);
  }
  for (const [kind, factor] of Object.entries(def.destruction.strengthMultiplier)) {
    msg(errors, Number.isFinite(factor) && factor > 0, `invalid material multiplier ${kind}`);
  }
  checkUniqueIds(errors, "assets", [...def.assets.models, ...def.assets.textures]);
  for (const asset of [...def.assets.models, ...def.assets.textures]) {
    msg(errors, safeUrl(asset.url), `unsafe asset URL ${asset.id}`);
  }
  const modelIds = new Set(def.assets.models.map(item => item.id));
  for (const id of [
    ...def.assets.shared.vehicles, ...def.assets.shared.pedestrians, ...def.assets.shared.machines,
  ]) {
    msg(errors, modelIds.has(id), `shared model not declared: ${id}`);
  }
  const textures = new Set(def.assets.textures.map(item => item.id));
  for (const id of Object.values(def.materials.textureByMaterial ?? {})) {
    if (id) msg(errors, textures.has(id), `material texture not declared: ${id}`);
  }
  for (const id of def.textures) msg(errors, textures.has(id), `texture set references missing asset: ${id}`);
  return errors;
}

export function assertValidEnvironment(def: EnvironmentDefinition): void {
  const errors = validateEnvironmentDefinition(def);
  if (errors.length > 0) throw new Error(`Invalid environment "${def.id}":\n${errors.join("\n")}`);
}
