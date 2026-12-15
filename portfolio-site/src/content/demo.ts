/**
 * Public gameplay or demo video shown when the interactive scene cannot run.
 * Leave null until an approved video is published; the link stays hidden.
 */
export const demoVideoHref: string | null = null;

// Live Industrial Block 3D capture matching the default interactive camera framing.
export const heroPreview = {
  scene: "industrial-block",
  seed: 3301,
  width: 1600,
  height: 900,
  poster: {
    href: "./media/industrial-demo-poster.webp",
    width: 1600,
    height: 900,
  },
} as const;
