import { resolveEnvironment } from "./adapters";
import { EnvironmentRegistry } from "./registry";
import {
  createThreeAssetBackend, loadEnvironmentAssets,
  type EnvironmentAssetBackend, type LoadedEnvironmentAssets,
} from "./resources";
import type { EnvironmentEvent, ResolvedEnvironment } from "./types";

export const ENVIRONMENT_SWITCH_START = "environment:switch-start";
export const ENVIRONMENT_READY = "environment:ready";
export const ENVIRONMENT_UNLOADED = "environment:unloaded";
export const ENVIRONMENT_ERROR = "environment:switch-error";

export interface EnvironmentSession {
  id: string;
  /** Monotonic session ID: use as React key on Physics scene subtree. */
  revision: number;
  resolved: ResolvedEnvironment;
  resources: LoadedEnvironmentAssets;
}
export type EnvironmentListener = (event: EnvironmentEvent) => void;

/**
 * One active scene per manager. Switching immediately unmounts/releases the
 * previous logical session; the R3F host must key Physics by session.revision.
 */
export class EnvironmentLoader {
  private revision = 0;
  private controller: AbortController | null = null;
  private current: EnvironmentSession | null = null;
  private readonly listeners = new Set<EnvironmentListener>();
  private closed = false;

  constructor(
    public readonly registry: EnvironmentRegistry,
    private readonly backend: EnvironmentAssetBackend = createThreeAssetBackend(),
  ) {}
  subscribe(listener: EnvironmentListener): () => void {
    this.listeners.add(listener);
    return () => { this.listeners.delete(listener); };
  }
  private publish(event: EnvironmentEvent) {
    for (const listener of this.listeners) listener(event);
    // No global window event: events stay instance-scoped for concurrent roots.
  }
  getActive(): EnvironmentSession | null { return this.current; }
  getRevision(): number { return this.revision; }

  async switchTo(id: string): Promise<EnvironmentSession | null> {
    if (this.closed) throw new Error("Environment loader disposed");
    const def = this.registry.get(id); // fail fast before touching current scene
    const nextRevision = ++this.revision;
    const previous = this.current;
    this.controller?.abort();
    this.controller = new AbortController();
    this.current = null;
    this.publish({ type: "environment:switch-start", from: previous?.id ?? null, to: id, revision: nextRevision });
    if (previous) {
      previous.resources.dispose();
      this.publish({ type: "environment:unloaded", id: previous.id, revision: previous.revision });
    }
    try {
      const resolved = resolveEnvironment(def);
      const resources = await loadEnvironmentAssets(def.assets, this.backend, this.controller.signal);
      if (this.closed || nextRevision !== this.revision) {
        resources.dispose();
        return null;
      }
      const active = { id, revision: nextRevision, resolved, resources };
      this.current = active;
      this.publish({ type: "environment:ready", id, revision: nextRevision });
      return active;
    } catch (error) {
      if (this.closed || nextRevision !== this.revision) return null;
      this.publish({ type: "environment:switch-error", id, revision: nextRevision,
        error: error instanceof Error ? error.message : String(error) });
      throw error;
    }
  }
  unload(): void {
    if (this.closed) return;
    ++this.revision;
    this.controller?.abort();
    this.controller = null;
    const previous = this.current;
    this.current = null;
    if (previous) {
      previous.resources.dispose();
      this.publish({ type: "environment:unloaded", id: previous.id, revision: previous.revision });
    }
  }
  dispose(): void {
    this.unload();
    this.closed = true;
    this.listeners.clear();
  }
}
