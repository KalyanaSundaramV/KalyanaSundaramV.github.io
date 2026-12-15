import { MACHIYA } from "./config";

/**
 * Village-only alternative to the 2048px legacy spotlight rig. Shared renderer
 * tone mapping and graphics controls stay untouched; weather multiplier is
 * supplied by the existing WeatherLayer and Graphics Studio.
 */
export function MachiyaLighting({
  darkMode, weatherIntensity, sun = 1, indirect = 1, practicalLights = 0,
}: {
  darkMode: boolean;
  weatherIntensity: number;
  sun?: number;
  indirect?: number;
  practicalLights?: number;
}) {
  const light = darkMode ? MACHIYA.lighting.dark : MACHIYA.lighting.day;
  const lanternPositions: [number, number, number][] = [
    [4.2, 2.5, 5.2],
    [-4.8, 2.7, 5.5],
    [13.0, 2.7, 5.2],
    [4.4, 2.8, -6.4],
  ];
  return <>
    <ambientLight color={darkMode ? "#ddd6c9" : "#fff6e6"}
      intensity={light.ambient * indirect * weatherIntensity}/>
    <hemisphereLight args={[
      darkMode ? "#a8bec3" : "#d8e6de",
      darkMode ? "#77715f" : "#a5ad84",
      light.hemi * indirect * weatherIntensity,
    ]}/>
    <directionalLight
      castShadow color={darkMode ? "#e8c9a0" : "#ffe5c3"}
      position={[-16, 23, 25]}
      intensity={light.sun * sun * weatherIntensity}
      shadow-mapSize-width={1024}
      shadow-mapSize-height={1024}
      shadow-camera-left={-29}
      shadow-camera-right={29}
      shadow-camera-top={26}
      shadow-camera-bottom={-26}
      shadow-camera-near={2}
      shadow-camera-far={82}
      shadow-bias={-.00025}
      shadow-normalBias={.03}
    />
    <directionalLight
      color="#bfd1d3" position={[22, 13, -18]}
      intensity={light.bounce * indirect * weatherIntensity}/>
    {Array.from({ length: Math.min(4, Math.max(0, practicalLights)) }, (_, index) => (
      <pointLight
        key={index}
        position={lanternPositions[index]}
        color="#ffcf8c"
        intensity={(index === 0 ? 1.9 : 0.95) * weatherIntensity}
        distance={index === 0 ? 10 : 7.5}
        decay={2}
      />
    ))}
  </>;
}
