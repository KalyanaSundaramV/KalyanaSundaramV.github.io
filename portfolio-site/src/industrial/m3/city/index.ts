export { M3IndustrialCity } from "./IndustrialCity";
export { M3_ROAD_GRAPH } from "./roadGraph";
export { M3_VEHICLE_NAV_GRAPH, M3_PEDESTRIAN_NAV_GRAPH, createVehicleNavigation,
  createPedestrianNavigation, shortestRoute } from "./navigation";
export type { NavigationArc, NavigationGraph } from "./navigation";
export { createRoadGraph, graphToJSON, roadElevation } from "./roadGraph";
export type {
  DistrictRoadGraph, RoadNode, RoadEdge, Lane, WalkNode, WalkLink,
  CrossingNode, PedestrianSafeZone, XYZ, XZ,
} from "./roadGraph";
export { M3_PARCELS, createParcels, HERO_CLEARANCE, parcelOverlapsRoad,
  parcelOverlapsParcel } from "./parcels";
export { createM3DCompatibilityLayout } from "./compatibility";

// M3.1-C environment-art integration and spatial contracts.
export { M31_CITY_YARDS, M31_STREET_FIXTURES, createServiceYards,
  createStreetFixtures, clearStreetPoint } from "./cityLayout";
export type { CityBox, CityYard, CityStreetFixture } from "./cityLayout";
export { M31_CITY_NAVIGATION, exportCityNavigation } from "./navigationExport";
export type { CityNavigationExport } from "./navigationExport";
export { M31_DISTRICT_DECOR, createDistrictDecor } from "./districtDetails";
export { districtTerrainHeight, terrainMaterialMix } from "./terrainMath";

// M5.1 additive W05 navigation DATA contract (not consumed by W06 runtime).
export { createM5NavigationContract, M5_CITY_NAVIGATION } from "./navigationM5";
export type { M5NavigationContract, M5Junction, M5Road, M5Lane,
  M5PermittedTurn, M5WalkArc, M5Crossing, M5SafeZone } from "./navigationM5";
