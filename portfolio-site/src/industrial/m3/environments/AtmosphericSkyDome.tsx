import { useEffect, useMemo } from "react";
import {
  BackSide,
  Color,
  Float32BufferAttribute,
  MeshBasicMaterial,
  SphereGeometry,
} from "three";

/**
 * Lightweight atmospheric vertical-gradient sky dome matched seamlessly to the
 * scene's horizon/fog color at the equator so distant ground & mountains melt
 * naturally into aerial perspective without a harsh flat horizon cutoff.
 */
export function AtmosphericSkyDome({
  horizonColor,
  darkMode,
}: {
  horizonColor: string;
  darkMode: boolean;
}) {
  const { geometry, material } = useMemo(() => {
    const geom = new SphereGeometry(245, 24, 14);
    const pos = geom.getAttribute("position");
    const colors: number[] = [];

    const horizon = new Color(horizonColor);
    const zenith = horizon.clone();
    const nadir = horizon.clone();

    if (darkMode) {
      zenith.lerp(new Color("#0d1520"), 0.58);
      nadir.lerp(new Color("#0a0e12"), 0.42);
    } else {
      // Gentle realistic cool-sky zenith shift (subtle, natural daylight)
      zenith.lerp(new Color("#8fb0c7"), 0.34);
      nadir.lerp(new Color("#b8b9ae"), 0.16);
    }

    const tmp = new Color();
    for (let i = 0; i < pos.count; i++) {
      const y = pos.getY(i) / 245;
      if (y >= 0) {
        const t = Math.pow(Math.min(1, y), 0.72);
        tmp.copy(horizon).lerp(zenith, t);
      } else {
        const t = Math.min(1, -y * 2.2);
        tmp.copy(horizon).lerp(nadir, t);
      }
      colors.push(tmp.r, tmp.g, tmp.b);
    }
    geom.setAttribute("color", new Float32BufferAttribute(colors, 3));

    const mat = new MeshBasicMaterial({
      vertexColors: true,
      side: BackSide,
      fog: false,
      depthWrite: false,
    });

    return { geometry: geom, material: mat };
  }, [horizonColor, darkMode]);

  useEffect(() => {
    return () => {
      geometry.dispose();
      material.dispose();
    };
  }, [geometry, material]);

  return (
    <mesh
      name="atmospheric-sky-dome"
      geometry={geometry}
      material={material}
      renderOrder={-10}
      raycast={() => {}}
    />
  );
}
