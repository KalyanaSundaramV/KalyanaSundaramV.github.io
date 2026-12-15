import { useMemo } from "react";
import type { IndustrialGraphicsSettings } from "@/components/lab/IndustrialGraphicsStudio";
import { weatherSettings } from "@/components/lab/WeatherLayer";
import type { Weather } from "@/lib/contracts";
import type { EnvironmentDefinition } from "./types";

/** For configured environments only; Industrial Block keeps its existing light rig. */
export function EnvironmentLighting({
  definition, graphics, weather, reducedMotion,
}: {
  definition: EnvironmentDefinition;
  graphics: IndustrialGraphicsSettings;
  weather: Weather | null;
  reducedMotion: boolean;
}) {
  const w = useMemo(() => weatherSettings(weather, reducedMotion), [weather, reducedMotion]);
  const light = definition.lighting;
  const fog = weather === null ? definition.atmosphere.fog : null; // WeatherLayer owns fog for active weather.
  return (
    <>
      <color attach="background" args={[w.fog?.color ?? definition.atmosphere.background]}/>
      {fog && <fog attach="fog" args={[fog.color, fog.near, fog.far]}/>}
      <ambientLight color={light.ambient.color} intensity={light.ambient.intensity * graphics.indirect * w.ambientIntensity}/>
      <hemisphereLight args={[light.hemisphere.sky, light.hemisphere.ground,
        light.hemisphere.intensity * graphics.indirect * w.ambientIntensity]}/>
      <directionalLight position={light.directional.position} color={light.directional.color}
        intensity={light.directional.intensity * graphics.sun / 2.2 * w.ambientIntensity}
        castShadow={light.directional.shadows}
        shadow-mapSize-width={1024} shadow-mapSize-height={1024}
        shadow-camera-left={-32} shadow-camera-right={32}
        shadow-camera-top={32} shadow-camera-bottom={-32}
      />
    </>
  );
}
