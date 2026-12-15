import { RURAL } from "./config";

/**
 * Optional Rural-only light rig. Mount INSTEAD of the nonindustrial legacy
 * spot+directional rig, never alongside it. WeatherLayer remains fog owner.
 */
export function RuralLighting({
  darkMode, weatherIntensity, sun = 1, indirect = 1, practicalLights = 0,
}: {
  darkMode: boolean;
  weatherIntensity: number;
  sun?: number;
  indirect?: number;
  practicalLights?: number;
}) {
  const light = darkMode ? RURAL.lighting.night : RURAL.lighting.day;
  const practicalPositions: [number, number, number][] = [
    [4.4, 2.6, 4.9],
    [-6.2, 3.1, 3.2],
    [13.4, 3.3, -4.6],
    [-11.8, 3.2, -9.2],
  ];
  return (
    <>
      <ambientLight color={darkMode ? "#b6b7b5" : "#fff1de"}
        intensity={light.ambient * indirect * weatherIntensity} />
      <hemisphereLight args={[
        darkMode ? "#8b9ca4" : "#dce8df",
        darkMode ? "#524c45" : "#a89b7c",
        light.hemi * indirect * weatherIntensity,
      ]} />
      <directionalLight castShadow
        position={[-20, 26, 30]}
        color={darkMode ? "#c8cbd0" : "#ffd3a0"}
        intensity={light.sun * sun * weatherIntensity}
        shadow-mapSize-width={1024} shadow-mapSize-height={1024}
        shadow-camera-left={-42} shadow-camera-right={42}
        shadow-camera-top={36} shadow-camera-bottom={-36}
        shadow-camera-near={2} shadow-camera-far={105}
        shadow-bias={-0.00028} shadow-normalBias={0.035}
        shadow-radius={2.4}
      />
      <directionalLight position={[24, 11, -22]} color="#cad6c2"
        intensity={light.bounce * indirect * weatherIntensity} />
      {Array.from({ length: Math.min(4, Math.max(0, practicalLights)) }, (_, index) => (
        <pointLight
          key={index}
          position={practicalPositions[index]}
          color={index === 0 ? "#ffd9a0" : "#ffc584"}
          intensity={(index === 0 ? 1.85 : 0.9) * weatherIntensity}
          distance={index === 0 ? 11 : 8}
          decay={2}
        />
      ))}
    </>
  );
}
