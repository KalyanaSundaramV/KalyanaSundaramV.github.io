import type { ScenePreset } from "@/lib/destruction";

export type UnityPackCode =
  | "A01"
  | "A02"
  | "A03"
  | "A04"
  | "A05"
  | "A06"
  | "A07"
  | "A08"
  | "A09"
  | "A10";

export type ModularPivotConvention = "bottom-center" | "center";
export type ModularCollisionProxy = "none" | "box" | "hull";
export type ModularOwnershipBinding =
  | "environment-static"
  | "owner-part-bound"
  | "hero-accent";

export interface ModularAssetBudget {
  readonly maxTriangles: number;
  readonly maxMaterials: number;
  readonly maxTextureSize: 512 | 1024 | 2048;
  readonly drawCallGroup: "instanced-kit" | "batched-facade" | "hero-accent";
}

export interface ModularAssetEntry {
  readonly id: string;
  readonly code: UnityPackCode;
  readonly title: string;
  readonly category:
    | "architectural-detail"
    | "building-massing"
    | "street-utility"
    | "contemporary-facade"
    | "storefront"
    | "stone-masonry"
    | "town-kit"
    | "rural-house"
    | "weathered-envelope"
    | "timber-construction";
  readonly targetEnvironments: readonly ScenePreset["id"][];
  /**
   * Public URL to an exported, converted, license-cleared `.glb` asset.
   * Remains `null` until real `.glb` files are supplied by the user — never
   * fabricated or pointed at nonexistent placeholder paths.
   */
  readonly assetUrl: string | null;
  readonly provenance: string;
  /** Canonical unit conversion factor into engine meters (1.0 = 1m). */
  readonly unitScale: number;
  readonly pivot: ModularPivotConvention;
  readonly lodDistances: readonly [number, number];
  readonly collisionProxy: ModularCollisionProxy;
  readonly ownershipBinding: ModularOwnershipBinding;
  readonly budgets: ModularAssetBudget;
  readonly fallbackArchetype: string;
}

/**
 * Shared metadata registry aligned 1:1 with `Unity_Asset_Reference_Guide.md` (A01–A10).
 * Prepares the engine for future environment-specific art upgrades without
 * shipping raw licensed Unity packages or inventing fake `.glb` meshes.
 */
export const UNITY_MODULAR_ASSET_CATALOG: readonly ModularAssetEntry[] = [
  {
    id: "unity-a01-fantastic-city-detail",
    code: "A01",
    title: "Fantastic City Pack — architectural detail kit",
    category: "architectural-detail",
    targetEnvironments: ["metro", "civic"],
    assetUrl: null,
    provenance: "User Unity Asset Collection (A01) — awaiting GLB export",
    unitScale: 1,
    pivot: "bottom-center",
    lodDistances: [28, 72],
    collisionProxy: "none",
    ownershipBinding: "environment-static",
    budgets: { maxTriangles: 2800, maxMaterials: 2, maxTextureSize: 1024, drawCallGroup: "instanced-kit" },
    fallbackArchetype: "metro-cornice-balcony-trim",
  },
  {
    id: "unity-a02-fantastic-city-massing",
    code: "A02",
    title: "Fantastic City Pack — massing, walls and roofs",
    category: "building-massing",
    targetEnvironments: ["metro", "civic"],
    assetUrl: null,
    provenance: "User Unity Asset Collection (A02) — awaiting GLB export",
    unitScale: 1,
    pivot: "bottom-center",
    lodDistances: [36, 95],
    collisionProxy: "box",
    ownershipBinding: "environment-static",
    budgets: { maxTriangles: 4200, maxMaterials: 3, maxTextureSize: 1024, drawCallGroup: "batched-facade" },
    fallbackArchetype: "metro-district-tower-mass",
  },
  {
    id: "unity-a03-japanese-street-utility",
    code: "A03",
    title: "Japanese street and utility props",
    category: "street-utility",
    targetEnvironments: ["village"],
    assetUrl: null,
    provenance: "User Unity Asset Collection (A03) — awaiting GLB export",
    unitScale: 1,
    pivot: "bottom-center",
    lodDistances: [24, 60],
    collisionProxy: "none",
    ownershipBinding: "environment-static",
    budgets: { maxTriangles: 2200, maxMaterials: 2, maxTextureSize: 1024, drawCallGroup: "instanced-kit" },
    fallbackArchetype: "machiya-lantern-sign-utility",
  },
  {
    id: "unity-a04-contemporary-facades",
    code: "A04",
    title: "Modular contemporary façades and building details",
    category: "contemporary-facade",
    targetEnvironments: ["metro"],
    assetUrl: null,
    provenance: "User Unity Asset Collection (A04) — awaiting GLB export",
    unitScale: 1,
    pivot: "bottom-center",
    lodDistances: [34, 88],
    collisionProxy: "box",
    ownershipBinding: "owner-part-bound",
    budgets: { maxTriangles: 3600, maxMaterials: 2, maxTextureSize: 1024, drawCallGroup: "batched-facade" },
    fallbackArchetype: "metro-curtain-wall-bay",
  },
  {
    id: "unity-a05-storefront-modules",
    code: "A05",
    title: "Commercial and residential storefront modules",
    category: "storefront",
    targetEnvironments: ["metro", "civic", "village"],
    assetUrl: null,
    provenance: "User Unity Asset Collection (A05) — awaiting GLB export",
    unitScale: 1,
    pivot: "bottom-center",
    lodDistances: [26, 68],
    collisionProxy: "box",
    ownershipBinding: "environment-static",
    budgets: { maxTriangles: 3200, maxMaterials: 3, maxTextureSize: 1024, drawCallGroup: "batched-facade" },
    fallbackArchetype: "ground-arcade-storefront",
  },
  {
    id: "unity-a06-stone-walls-arches",
    code: "A06",
    title: "Modular stone walls, arches and ruins",
    category: "stone-masonry",
    targetEnvironments: ["civic", "homestead"],
    assetUrl: null,
    provenance: "User Unity Asset Collection (A06) — awaiting GLB export",
    unitScale: 1,
    pivot: "bottom-center",
    lodDistances: [30, 80],
    collisionProxy: "box",
    ownershipBinding: "owner-part-bound",
    budgets: { maxTriangles: 3400, maxMaterials: 2, maxTextureSize: 1024, drawCallGroup: "batched-facade" },
    fallbackArchetype: "civic-neoclassical-stone-arch",
  },
  {
    id: "unity-a07-fantasy-town-kit",
    code: "A07",
    title: "Fantasy town modular kit overview",
    category: "town-kit",
    targetEnvironments: ["civic", "homestead"],
    assetUrl: null,
    provenance: "User Unity Asset Collection (A07) — awaiting GLB export",
    unitScale: 1,
    pivot: "bottom-center",
    lodDistances: [32, 84],
    collisionProxy: "box",
    ownershipBinding: "environment-static",
    budgets: { maxTriangles: 3800, maxMaterials: 3, maxTextureSize: 1024, drawCallGroup: "batched-facade" },
    fallbackArchetype: "timber-stucco-townhouse",
  },
  {
    id: "unity-a08-modular-house-assembled",
    code: "A08",
    title: "Modular fantasy house — assembled, merged and warped",
    category: "rural-house",
    targetEnvironments: ["homestead"],
    assetUrl: null,
    provenance: "User Unity Asset Collection (A08) — awaiting GLB export",
    unitScale: 1,
    pivot: "bottom-center",
    lodDistances: [28, 76],
    collisionProxy: "box",
    ownershipBinding: "environment-static",
    budgets: { maxTriangles: 4400, maxMaterials: 3, maxTextureSize: 1024, drawCallGroup: "batched-facade" },
    fallbackArchetype: "rural-cottage-barn-envelope",
  },
  {
    id: "unity-a09-leartes-weathered-envelope",
    code: "A09",
    title: "Leartes Studios — weathered roof and wall modules",
    category: "weathered-envelope",
    targetEnvironments: ["homestead", "village"],
    assetUrl: null,
    provenance: "User Unity Asset Collection (A09) — awaiting GLB export",
    unitScale: 1,
    pivot: "bottom-center",
    lodDistances: [30, 78],
    collisionProxy: "box",
    ownershipBinding: "hero-accent",
    budgets: { maxTriangles: 3600, maxMaterials: 2, maxTextureSize: 1024, drawCallGroup: "hero-accent" },
    fallbackArchetype: "weathered-tile-plaster-panel",
  },
  {
    id: "unity-a10-leartes-timber-construction",
    code: "A10",
    title: "Leartes Studios — timber construction modules",
    category: "timber-construction",
    targetEnvironments: ["homestead", "village"],
    assetUrl: null,
    provenance: "User Unity Asset Collection (A10) — awaiting GLB export",
    unitScale: 1,
    pivot: "bottom-center",
    lodDistances: [26, 70],
    collisionProxy: "box",
    ownershipBinding: "owner-part-bound",
    budgets: { maxTriangles: 3000, maxMaterials: 2, maxTextureSize: 1024, drawCallGroup: "hero-accent" },
    fallbackArchetype: "structural-timber-post-beam",
  },
];

export function modularAssetsForEnvironment(
  envId: ScenePreset["id"],
): readonly ModularAssetEntry[] {
  return UNITY_MODULAR_ASSET_CATALOG.filter((entry) =>
    entry.targetEnvironments.includes(envId),
  );
}

export function findModularAssetByCode(code: UnityPackCode): ModularAssetEntry | undefined {
  return UNITY_MODULAR_ASSET_CATALOG.find((entry) => entry.code === code);
}
