export * from "./types";
export * from "./grid";
export * from "./chips";
export * from "./debrisShapes";
export * from "./engine";
export * from "./continuity";
export * from "./geometry";
export * from "./debris";
export { FracturePartMesh, FractureDebrisLayer, FractureSelectionOutline, StaticIntactFractureBatches } from "./r3f";
export * from "./adapter";
export {
  isSurvivingSurfaceHit,
  resolveFracturePress,
  selectStrikeCandidates,
  tapDragLimit,
  type FracturePointerPress,
  type StrikeCandidatePart,
} from "./selection";

export { fractureTexture } from "./materials";
export { createDebrisGeometry } from "./debrisGeometry";
