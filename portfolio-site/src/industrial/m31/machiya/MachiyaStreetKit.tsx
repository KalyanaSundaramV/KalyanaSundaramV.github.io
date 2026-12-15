import type { EnvironmentProp } from "@/lib/destruction";
import { useMemo } from "react";
import { BatchBoxes } from "./BatchBoxes";
import { type BoxInstance, type MachiyaQuality } from "./config";
import {
  centeredPavers, crossingPavers, gardenStones, lanternSpots,
  clearsLegacyProps, machiyaGroutAndGutters,
} from "./geometry";
import { MACHIYA_MATERIALS as mat } from "./materials";
import { machiyaStreetDetails, type StreetFinish } from "./streetDetails";

/** Non-physical street detailing; sits over legacy surfaces, never changes road graph. */
export function MachiyaStreetKit({
  quality = "medium", props = [],
}: { quality?: MachiyaQuality; props?: readonly EnvironmentProp[] }) {
  const streetProps = useMemo(() => machiyaStreetDetails(props, quality), [props, quality]);
  const pavers = useMemo(() => [...centeredPavers(quality), ...crossingPavers(quality)], [quality]);
  const streetTrim = useMemo(() => machiyaGroutAndGutters(quality), [quality]);
  const stones = useMemo(
    () => gardenStones(quality).filter(s => clearsLegacyProps(s.position, props, .30)),
    [quality, props],
  );
  const lanterns = useMemo(
    () => lanternSpots(quality).filter(s => clearsLegacyProps(s, props, .65)),
    [quality, props],
  );
  const posts = useMemo<BoxInstance[]>(() => lanterns.map(([x, , z]) => ({
    position: [x, 1.57, z], scale: [.13, 3.14, .13],
  })), [lanterns]);
  const beams = useMemo<BoxInstance[]>(() => lanterns.map(([x,,z]) => ({
    position: [x+.16, 3.08, z], scale: [.45, .09, .11],
  })), [lanterns]);
  const frames = useMemo<BoxInstance[]>(() => lanterns.flatMap(([x,,z]) => [
    { position: [x+.34, 2.69, z], scale: [.33, .11, .33] },
    { position: [x+.34, 2.18, z], scale: [.30, .10, .30] },
  ]), [lanterns]);
  const bulbs = useMemo<BoxInstance[]>(() => lanterns.map(([x,,z]) => ({
    position: [x+.34, 2.45, z], scale: [.25, .42, .25],
  })), [lanterns]);
  const perimeter = useMemo<BoxInstance[]>(() => {
    const rails: BoxInstance[] = [];
    // Split perimeter fences cleanly around the main E-W village lane (z ≈ 9.8, width ~3.6m)
    const segments: ReadonlyArray<[number, number]> = [
      [-23.0, 6.2],
      [13.4, 18.6],
    ];
    for (const side of [-1, 1]) {
      const x = side < 0 ? -29 : 29;
      for (const [zStart, zEnd] of segments) {
        const len = zEnd - zStart;
        const postCount = Math.max(2, Math.round(len / 2.65) + 1);
        for (let i = 0; i < postCount; i++) {
          const z = zStart + (i / (postCount - 1)) * len;
          rails.push({ position: [x, 0.56, z], scale: [0.14, 1.12, 0.13] });
        }
        const midZ = (zStart + zEnd) * 0.5;
        for (const y of [0.42, 0.9]) {
          rails.push({ position: [x, y, midZ], scale: [0.1, 0.085, len] });
        }
      }
    }
    return rails;
  }, []);
  const shrub = useMemo<BoxInstance[]>(() => stones.map(s => ({
    position: [s.position[0]+.39, .32, s.position[2]-.15],
    scale: [.48, .52, .42], yaw: s.yaw,
  })), [stones]);
  const merged = useMemo(() => ({
    timber: [...streetProps.timber, ...perimeter],
    wood: [...streetProps.wood, ...beams],
    roofEdge: [...streetProps.roofEdge, ...frames],
    paper: streetProps.paper,
    red: streetProps.red,
    moss: [...streetProps.moss, ...streetTrim.wear, ...shrub],
    lantern: [...streetProps.lantern, ...bulbs],
    stone: [...streetProps.stone, ...pavers],
  }), [streetProps, perimeter, beams, frames, streetTrim.wear, shrub, bulbs, pavers]);
  return <group>
    {(Object.keys(merged) as StreetFinish[]).map(m => <BatchBoxes key={m} instances={merged[m]} material={mat[m]}/>)}
    <BatchBoxes instances={streetTrim.grout} material={mat.grout} />
    <BatchBoxes instances={streetTrim.gutters} material={mat.gutter} />
    <BatchBoxes instances={stones} material={mat.cobble} />
    <BatchBoxes instances={posts} material={mat.timber} shadows />
    {/* One non-shadowing practical for all lanterns avoids N point lights. */}
    <pointLight position={[-18.0, 2.9, 7.45]}
      color="#f3c68c" intensity={0.85} distance={11} decay={2}/>
  </group>;
}
