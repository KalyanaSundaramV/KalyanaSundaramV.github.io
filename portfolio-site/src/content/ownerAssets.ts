export type OwnerMeshAssembly = {
  name: string;
  files: string[];
};

export const ownerAssets = {
  meshes: {
    building: null as OwnerMeshAssembly | null,
    environment: null as OwnerMeshAssembly | null,
  },
};
