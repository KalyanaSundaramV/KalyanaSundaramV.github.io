export function MetroLighting({
  darkMode,
  weatherIntensity,
  sun = 1,
  indirect = 1,
  practicalLights = 0,
}: {
  darkMode: boolean;
  weatherIntensity: number;
  sun?: number;
  indirect?: number;
  practicalLights?: number;
}) {
  const lobbyPositions: [number, number, number][] = [
    [5.0, 3.2, 5.6],
    [-4.8, 3.8, 7.2],
    [15.2, 3.8, 7.2],
    [5.0, 3.4, -7.0],
  ];
  return (
    <>
      <ambientLight
        color={darkMode ? "#a8bac8" : "#eef4f7"}
        intensity={(darkMode ? 0.2 : 0.46) * indirect * weatherIntensity}
      />
      <hemisphereLight
        args={[
          darkMode ? "#667c8f" : "#dce9f0",
          darkMode ? "#353c40" : "#9aa5a8",
          (darkMode ? 0.45 : 0.85) * indirect * weatherIntensity,
        ]}
      />
      <directionalLight
        castShadow
        position={[-32, 56, 36]}
        color={darkMode ? "#b5cae0" : "#fff2dc"}
        intensity={(darkMode ? 0.78 : 2.15) * sun * weatherIntensity}
        shadow-mapSize-width={2048}
        shadow-mapSize-height={2048}
        shadow-camera-left={-52}
        shadow-camera-right={52}
        shadow-camera-top={54}
        shadow-camera-bottom={-48}
        shadow-camera-near={2}
        shadow-camera-far={160}
        shadow-normalBias={0.035}
        shadow-bias={-0.00025}
      />
      <directionalLight
        position={[24, 16, -24]}
        color="#c2d6df"
        intensity={0.34 * indirect * weatherIntensity}
      />
      {Array.from({ length: Math.min(4, Math.max(0, practicalLights)) }, (_, index) => (
        <pointLight
          key={index}
          position={lobbyPositions[index]}
          color={index === 0 ? "#ffe3b8" : "#cbe0f5"}
          intensity={(index === 0 ? 2.1 : 1.05) * weatherIntensity}
          distance={index === 0 ? 13 : 9.5}
          decay={2}
        />
      ))}
    </>
  );
}
