import type { EnvironmentDefinition } from "../types";

/**
 * A registry wrapper over the exact V4_M2_10 generators, not a replacement
 * scene. Keep source id "industrial" and let the baseline provide its
 * buildings, roads, traffic, pedestrians and backdrop unchanged.
 */
export const industrialBlock: EnvironmentDefinition = {
  id: "industrial-block",
  label: "Industrial Block",
  description: "Existing V4_M2_10 playable industrial scene (unmodified procedural content).",
  status: "production",
  references: [],
  seed: 3301,
  compatibilitySceneId: "industrial",
  palette: {
    sky: "#b6c4c9",
    ground: "#929d99",
    accent: "#d96a1f",
    surface: {},
    materials: {},
  },
  materials: { mode: "legacy" },
  textures: [],
  lighting: {
    ambient: { color: "#ffffff", intensity: 0.35 },
    hemisphere: { sky: "#d3e3e9", ground: "#958c77", intensity: 0.8 },
    directional: { color: "#ffcb96", intensity: 2.2, position: [-18.8, 18, 28], shadows: true },
  },
  atmosphere: {
    fog: null,
    background: "#617889",
    haze: 0.32,
  },
  weather: { initial: null, available: ["rain", "fog", "night"] },
  camera: {
    overview: { position: [20, 65, 130], target: [3.2, 3, 0], zoom: 6.5 },
    focus: { position: [15.2, 16, 38], target: [3.2, 4, 0], zoom: 23 },
    near: 3.5,
    far: 500,
    radius: 65,
  },
  content: {
    mode: "legacy-industrial",
    terrain: { groundHeight: 0, groundSize: [520, 0.7, 520] },
    roads: [],
    surfaces: [],
    buildings: {
      active: "industrial-warehouse",
      archetypes: [{ id: "industrial-warehouse", label: "V4 industrial warehouse", source: "legacy-industrial" }],
    },
    props: [],
    agents: { traffic: [], population: [] },
  },
  destruction: {
    defaultTool: "wrecking-ball",
    strengthMultiplier: {},
    defaultTarget: [5.55, 3.05, 3.12],
  },
  assets: {
    models: [],
    textures: [],
    shared: { vehicles: [], pedestrians: [], machines: [] },
  },
};
