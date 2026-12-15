import { createContext, useContext, type ReactNode } from "react";
import { Color, type Texture } from "three";
import type { BuildingPartSpec } from "@/lib/destruction";
import type { EnvironmentDefinition } from "./types";
import type { LoadedEnvironmentAssets } from "./resources";

type Appearance = { definition: EnvironmentDefinition; resources: LoadedEnvironmentAssets };
const EnvironmentAppearanceContext = createContext<Appearance | null>(null);

export function EnvironmentAppearanceProvider({
  definition, resources, children,
}: { definition?: EnvironmentDefinition; resources?: LoadedEnvironmentAssets; children: ReactNode }) {
  return (
    <EnvironmentAppearanceContext.Provider value={definition && resources ? {definition, resources} : null}>
      {children}
    </EnvironmentAppearanceContext.Provider>
  );
}

/** Return null for legacy; the V4_M2_10 PartMaterial stays authoritative. */
export function useEnvironmentPartMaterial(
  part: BuildingPartSpec, fragment = false, scarred = false,
) {
  const appearance = useContext(EnvironmentAppearanceContext);
  if (!appearance || appearance.definition.materials.mode === "legacy") return null;
  const { definition, resources } = appearance;
  const preset = definition.materials;
  const color = new Color(definition.palette.materials[part.material] ?? part.color);
  if (scarred) color.multiplyScalar(0.79);
  const textureId = preset.textureByMaterial?.[part.material];
  const map: Texture | null = textureId ? resources.textures.get(textureId) ?? null : null;
  // Fully opaque glass in the toon path avoids quadratic transparent overdraw.
  if (preset.mode === "toon") {
    return <meshToonMaterial color={color} map={map} transparent={false} />;
  }
  return (
    <meshStandardMaterial color={color} map={map}
      transparent={part.material === "glass" && fragment}
      opacity={part.material === "glass" && fragment ? 0.75 : 1}
      roughness={preset.roughness ?? 0.85}
      metalness={preset.metalness ?? (part.material === "steel" ? 0.55 : 0.03)}
    />
  );
}
