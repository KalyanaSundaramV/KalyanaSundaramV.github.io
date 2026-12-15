export { CivicLandscapeKit, CivicHeroAccents, CivicLighting } from "./CivicArt";
export {
  planCivicArt,
  planCivicAccents,
  civicObstacleBoxes,
  civicUsesCustomProp,
  type CivicPiece,
  type CivicPrimitive,
  type CivicQuality,
  type CivicObstacle,
} from "./art";
export { createCivicBuilding, createCivicEnvironment } from "./content";

export const CIVIC_CAPABILITIES = {
  structuralReliability: true,
  gravityFirst: true,
  boxRoofFracture: true,
  cameraClearance: true,
  materialDust: true,
} as const;
