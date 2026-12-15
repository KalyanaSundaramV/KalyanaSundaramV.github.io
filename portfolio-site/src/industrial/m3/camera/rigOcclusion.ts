import {
  Mesh, Raycaster, Spherical, Vector3, type Object3D,
} from "three";

const RIG_NAMES = new Set([
  "m31-crane", "m31-articulated-crusher",
  "m31-hammer", "m31-plasma", "m31-dynamite",
]);

export type RigView = {
  position: Vector3;
  /** Unshaken, obstruction-cleared angle. Never fed back into OrbitControls automatically. */
  azimuth: number;
  polar: number;
  obstructed: boolean;
  hasClearRoute: boolean;
};

const OFFSETS = [0.22, -0.22, 0.4, -0.4, 0.65, -0.65, 0.95, -0.95, 1.3, -1.3];
const POLAR_LIFTS = [0, -0.18, -0.36, -0.55];

/**
 * Camera-side visual clearance for animated M3.1 machinery. No machinery state,
 * collider or physics changes. Known rig names are visual groups in MachineActor.
 *
 * Throttles full scene traversals and reuses scratch vectors/sphericals to avoid
 * per-frame GC spikes during active collapses.
 */
export class MachineOcclusionGuard {
  private readonly ray = new Raycaster();
  private readonly _dir = new Vector3();
  private readonly _sph = new Spherical();
  private readonly _probeSph = new Spherical();
  private readonly _probePos = new Vector3();
  private readonly _outPos = new Vector3();
  private readonly _meshes: Mesh[] = [];
  private roots: Object3D[] = [];
  private refreshIn = 0;
  private clearSeconds = 0;
  private offset = 0;
  private lift = 0;

  private refresh(scene: Object3D, dt: number): void {
    this.refreshIn -= Math.min(0.25, Math.max(0, dt));
    const rootsAttached = this.roots.length > 0 && this.roots.every(root => root.parent);
    if (this.refreshIn > 0 && rootsAttached) return;
    // Once rig roots are bound, re-scan only every 1.5s to avoid per-frame scene.traverse cost.
    this.refreshIn = rootsAttached ? 1.5 : 0.65;
    this.roots.length = 0;
    scene.traverse(object => {
      if (RIG_NAMES.has(object.name) || object.userData.cameraRigOccluder === true)
        this.roots.push(object);
    });
  }

  private isVisibleInScene(object: Object3D): boolean {
    let parent: Object3D | null = object;
    while (parent) {
      if (!parent.visible) return false;
      parent = parent.parent;
    }
    return true;
  }

  private visibleMeshes(): Mesh[] {
    const meshes = this._meshes;
    meshes.length = 0;
    for (let i = 0; i < this.roots.length; i++) {
      const root = this.roots[i];
      if (!root.parent || !this.isVisibleInScene(root)) continue;
      root.updateWorldMatrix(true, true);
      root.traverseVisible(object => {
        if ((object as Mesh).isMesh) {
          const mesh = object as Mesh;
          const mat = mesh.material;
          if (Array.isArray(mat)) {
            if (mat.every(m => m && m.transparent)) return;
          } else if (mat && mat.transparent) {
            return;
          }
          meshes.push(mesh);
        }
      });
    }
    return meshes;
  }

  private blocked(focus: Vector3, position: Vector3, meshes: Mesh[]): boolean {
    const length = focus.distanceTo(position);
    if (length <= 2 || !meshes.length) return false;
    this._dir.subVectors(position, focus).multiplyScalar(1 / length);
    this.ray.set(focus, this._dir);
    this.ray.near = 1.65;
    this.ray.far = Math.max(1.66, length - 0.35);
    return this.ray.intersectObjects(meshes, false).length > 0;
  }

  private writePosition(out: Vector3, focus: Vector3, distance: number, polar: number, azimuth: number): Vector3 {
    this._probeSph.set(distance, polar, azimuth);
    return out.setFromSpherical(this._probeSph).add(focus);
  }

  reset(): void {
    this.offset = 0;
    this.lift = 0;
    this.clearSeconds = 0;
  }

  resolve(
    scene: Object3D,
    focus: Vector3,
    initial: Vector3,
    dt: number,
    minPolar: number,
    maxPolar: number,
  ): RigView {
    this.refresh(scene, dt);
    this._dir.subVectors(initial, focus);
    this._sph.setFromVector3(this._dir);
    const radius = this._sph.radius;
    const phi = this._sph.phi;
    const theta = this._sph.theta;
    const base = (): RigView => ({
      position: this._outPos.copy(initial),
      azimuth: theta,
      polar: phi,
      obstructed: false,
      hasClearRoute: true,
    });
    let anyVisibleRoot = false;
    for (let i = 0; i < this.roots.length; i++) {
      if (this.roots[i].parent && this.isVisibleInScene(this.roots[i])) {
        anyVisibleRoot = true;
        break;
      }
    }
    if (!anyVisibleRoot) {
      this.reset();
      return base();
    }
    const meshes = this.visibleMeshes();
    if (!meshes.length) {
      this.reset();
      return base();
    }
    const probeAt = (offset: number, lift: number) =>
      this.writePosition(
        this._probePos,
        focus,
        radius,
        Math.max(minPolar, Math.min(maxPolar, phi + lift)),
        theta + offset,
      );

    const blockedBase = this.blocked(focus, initial, meshes);
    if (!blockedBase) {
      if ((this.offset !== 0 || this.lift !== 0) &&
          this.blocked(focus, probeAt(this.offset, this.lift), meshes)) {
        this.reset();
        return base();
      }
      this.clearSeconds += Math.max(0, dt);
      if (this.clearSeconds >= 0.8) {
        const gain = 1 - Math.exp(-8 * Math.min(0.25, Math.max(0, dt)));
        const nextOffset = this.offset * (1 - gain);
        const nextLift = this.lift * (1 - gain);
        if (!this.blocked(focus, probeAt(nextOffset, nextLift), meshes)) {
          this.offset = Math.abs(nextOffset) < 0.002 ? 0 : nextOffset;
          this.lift = Math.abs(nextLift) < 0.002 ? 0 : nextLift;
        }
      }
    } else {
      this.clearSeconds = 0;
      if (this.offset === 0 || this.blocked(focus, probeAt(this.offset, this.lift), meshes)) {
        const alternatives: Array<{ offset: number; lift: number }> = [];
        for (const lift of POLAR_LIFTS) {
          for (const offset of OFFSETS) alternatives.push({ offset, lift });
        }
        alternatives.sort((a, b) =>
          (Math.abs(a.offset - this.offset) + 0.8 * Math.abs(a.lift - this.lift) +
           0.15 * Math.abs(a.offset)) -
          (Math.abs(b.offset - this.offset) + 0.8 * Math.abs(b.lift - this.lift) +
           0.15 * Math.abs(b.offset)));
        const clear = alternatives.find(candidate =>
          !this.blocked(focus, probeAt(candidate.offset, candidate.lift), meshes));
        if (clear) {
          const stepGain = 1 - Math.exp(-Math.min(0.25, Math.max(0, dt)) * 8);
          this.offset += (clear.offset - this.offset) * stepGain;
          this.lift += (clear.lift - this.lift) * stepGain;
        } else {
          this.offset = 0;
          this.lift = 0;
          return { ...base(), obstructed: true, hasClearRoute: false };
        }
      }
    }
    if (this.offset === 0 && this.lift === 0) return base();
    const polar = Math.max(minPolar, Math.min(maxPolar, phi + this.lift));
    this.writePosition(this._outPos, focus, radius, polar, theta + this.offset);
    return {
      position: this._outPos,
      azimuth: theta + this.offset,
      polar,
      obstructed: blockedBase,
      hasClearRoute: true,
    };
  }
}
