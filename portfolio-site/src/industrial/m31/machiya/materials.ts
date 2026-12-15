import { BoxGeometry, MeshStandardMaterial, type Texture } from "three";
import { envSurfaceTexture } from "@/components/lab/industrialTextures";
import { architecturalTexture } from "@/industrial/m3/assets/architecturalTextures";
import { MACHIYA } from "./config";

/** Shared across all village buildings and batches; never disposed by an individual model. */
export const machiyaBox = new BoxGeometry(1, 1, 1);
const standard = (
  color: string,
  roughness = .93,
  emissive?: string,
  map?: Texture | null,
) =>
  new MeshStandardMaterial({
    color, roughness, metalness: 0,
    ...(map ? { map } : {}),
    ...(emissive ? { emissive, emissiveIntensity: .32 } : {}),
  });
const paverMap = envSurfaceTexture("paver");
const curbMap = envSurfaceTexture("curbStone");
const gravelMap = envSurfaceTexture("gravelTrack");
const turfMap = envSurfaceTexture("groundTurf");
const plasterMap = architecturalTexture("machiyaPlaster");
const kawaraTileMap = architecturalTexture("machiyaTile");
const shojiMap = architecturalTexture("shojiLattice");
const metalMap = architecturalTexture("brushedMetal");

export const MACHIYA_MATERIALS = {
  timber: standard(MACHIYA.colors.timber, .91, undefined, envSurfaceTexture("timberSleeper")),
  wood: standard(MACHIYA.colors.warmWood, .90, undefined, envSurfaceTexture("timberSleeper")),
  paper: standard(MACHIYA.colors.paper, .96, undefined, shojiMap),
  plaster: standard(MACHIYA.colors.plaster, .92, undefined, plasterMap),
  roof: standard(MACHIYA.colors.charcoalTile, .84, undefined, kawaraTileMap),
  roofEdge: standard(MACHIYA.colors.tileHighlight, .82, undefined, kawaraTileMap),
  cobble: standard(MACHIYA.colors.joint, 0.94, undefined, paverMap),
  stone: standard("#ffffff", 0.90, undefined, paverMap),
  grout: standard(MACHIYA.colors.grout, 0.98, undefined, gravelMap),
  gutter: standard("#ffffff", 0.87, undefined, curbMap),
  moss: standard(MACHIYA.colors.moss, 0.97, undefined, turfMap),
  lantern: standard(MACHIYA.colors.lantern, .76, "#f6b763"),
  red: standard(MACHIYA.colors.copper, .68, undefined, metalMap),
};
const wallCache = new Map<string, MeshStandardMaterial>();
export function machiyaWallMaterial(color: string): MeshStandardMaterial {
  let found = wallCache.get(color);
  if (!found) {
    found = standard(color, .92, undefined, plasterMap);
    wallCache.set(color, found);
  }
  return found;
}
