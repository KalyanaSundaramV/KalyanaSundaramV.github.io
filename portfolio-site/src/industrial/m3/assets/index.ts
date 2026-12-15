export { VehicleAssetModel } from "./VehicleModels";
export { MachineAssetActor } from "./MachineModels";
export {
  VEHICLE_CATALOG, classifyVehicle, hashVehicleId, vehicleLOD, vehicleScale, wheelDelta,
} from "./vehicleCatalog";
export {
  M3_IMPACT_SECONDS, CRANE, craneCableLength, craneContactAngle, craneSwingAngle,
  crusherCarriageX, crusherJawGap, breakerStroke,
} from "./machineKinematics";
export { fetchM3GLB, useOptionalM3GLB, resetM3AssetCache } from "./loaders";
export {
  UNITY_MODULAR_ASSET_CATALOG,
  modularAssetsForEnvironment,
  findModularAssetByCode,
  type UnityPackCode,
  type ModularAssetEntry,
  type ModularAssetBudget,
  type ModularPivotConvention,
  type ModularCollisionProxy,
  type ModularOwnershipBinding,
} from "./modularCatalog";
export {
  ModularAssetRegistry,
  sharedModularAssetRegistry,
  normalizeModularObject,
  selectModularLod,
  type ModularLodBand,
  type ResolvedModularAsset,
  type InstancedPlacementSpec,
} from "./modularRegistry";
export type {
  M3Vec3, M3ToolId, M3VisualEvent, MachineVisualProps,
  ModelLOD, VehicleKind, VehicleVisualProps,
} from "./types";
