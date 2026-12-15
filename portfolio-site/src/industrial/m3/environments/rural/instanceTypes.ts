import type { Vec3 } from "@/lib/destruction";

export type RuralInstance = {
  readonly position: Vec3;
  readonly scale: Vec3;
  readonly rotation?: Vec3;
  readonly color: string;
};
