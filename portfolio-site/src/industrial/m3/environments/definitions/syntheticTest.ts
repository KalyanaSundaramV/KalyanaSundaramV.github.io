import type { EnvironmentDefinition } from "../types";

/** Deliberately unstyled fixture used only to verify data plumbing and switching. */
export const syntheticTestEnvironment: EnvironmentDefinition = {
  id: "synthetic-switch-test",
  label: "Synthetic switch test",
  description: "Minimal technical test only; not a production artistic environment.",
  status: "synthetic-test",
  references: [],
  seed: 1,
  compatibilitySceneId: "industrial",
  palette: {
    sky: "#9da6ae", ground: "#6f7478", accent: "#e4bb65",
    surface: { road: "#454c54", path: "#7b8589" },
    materials: { concrete: "#b1a9a0", brick: "#a17869" },
  },
  materials: { mode: "toon", roughness: 0.9, metalness: 0 },
  textures: [],
  lighting: {
    ambient: { color: "#ffffff", intensity: 0.55 },
    hemisphere: { sky: "#dae0e5", ground: "#50545b", intensity: 0.7 },
    directional: { color: "#fff2d8", intensity: 1.8, position: [-14, 20, 26], shadows: true },
  },
  atmosphere: {
    background: "#9da6ae",
    fog: { color: "#9da6ae", near: 60, far: 180 },
    haze: 0.25,
  },
  weather: { initial: null, available: ["rain", "fog", "night"] },
  camera: {
    overview: { position: [14, 18, 32], target: [3.2, 2, 0], zoom: 7 },
    focus: { position: [14, 11, 26], target: [3.2, 2.3, 0], zoom: 24 },
    near: 0.2, far: 250, radius: 40,
  },
  content: {
    mode: "configured",
    terrain: { groundHeight: 0, groundSize: [80, 0.7, 80] },
    roads: [
      { id: "synthetic-road", kind: "road", position: [3.2, 0.02, 10], scale: [32, 0.12, 4], rotation: 0, color: "#454c54" },
    ],
    surfaces: [
      { id: "synthetic-path", kind: "path", position: [3.2, 0.05, 6.9], scale: [32, 0.16, 1.5], rotation: 0, color: "#7b8589" },
    ],
    buildings: {
      active: "synthetic-parts",
      archetypes: [{
        id: "synthetic-parts", label: "Test destructible frame", source: "parts",
        parts: [
          {
            id: "synthetic-foundation", kind: "foundation", shape: "box",
            position: [3.2, 0.25, 0], scale: [6, 0.5, 4],
            rotation: [0, 0, 0], color: "#a2a3a4", material: "concrete", level: 0, fragmentCount: 3,
          },
          {
            id: "synthetic-wall-a", kind: "wall", shape: "box",
            position: [0.3, 2, 0], scale: [0.4, 3, 4],
            rotation: [0, 0, 0], color: "#ac8b79", material: "brick", level: 1, fragmentCount: 3,
          },
          {
            id: "synthetic-wall-b", kind: "wall", shape: "box",
            position: [6.1, 2, 0], scale: [0.4, 3, 4],
            rotation: [0, 0, 0], color: "#ac8b79", material: "brick", level: 1, fragmentCount: 3,
          },
          {
            id: "synthetic-beam", kind: "beam", shape: "box",
            position: [3.2, 3.45, 0], scale: [6.3, 0.38, 0.4],
            rotation: [0, 0, 0], color: "#b0aaa0", material: "concrete", level: 2, fragmentCount: 3,
          },
        ],
      }],
    },
    props: [{ id: "synthetic-crate", kind: "crate", position: [-4, 0, -4], scale: [1, 1, 1], rotation: 0, color: "#707b82", delay: 0 }],
    agents: {
      traffic: [{
        id: "synthetic-car", kind: "vehicle", position: [-10, 0, 10],
        scale: [1.6, 1.1, 2.8], rotation: 0, color: "#7e9c9c", delay: 0,
        path: { axis: "x", direction: 1, speed: 1.1, distance: 22 },
      }],
      population: [{
        id: "synthetic-walker", kind: "pedestrian", position: [-5, 0, 6.9],
        scale: [0.3, 1.6, 0.3], rotation: 0, color: "#afafa6", delay: 0,
        path: { axis: "x", direction: 1, speed: 0.65, distance: 14 },
      }],
    },
  },
  destruction: { defaultTool: "hammer", strengthMultiplier: { brick: 0.8 }, defaultTarget: [0.3, 2, 0] },
  assets: { models: [], textures: [], shared: { vehicles: [], pedestrians: [], machines: [] } },
};
