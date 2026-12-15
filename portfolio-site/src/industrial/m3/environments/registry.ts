import type { EnvironmentDefinition, EnvironmentId } from "./types";
import { assertValidEnvironment } from "./validation";
import { industrialBlock } from "./definitions/industrialBlock";
import { syntheticTestEnvironment } from "./definitions/syntheticTest";

export class EnvironmentRegistry {
  private readonly definitions = new Map<EnvironmentId, EnvironmentDefinition>();

  constructor(initial: readonly EnvironmentDefinition[] = []) {
    initial.forEach(def => this.register(def));
  }
  register(def: EnvironmentDefinition): this {
    assertValidEnvironment(def);
    if (this.definitions.has(def.id)) throw new Error(`Duplicate environment: ${def.id}`);
    this.definitions.set(def.id, def);
    return this;
  }
  get(id: EnvironmentId): EnvironmentDefinition {
    const def = this.definitions.get(id);
    if (!def) throw new Error(`Unknown environment: ${id}`);
    return def;
  }
  has(id: EnvironmentId): boolean {
    return this.definitions.has(id);
  }
  list(includeTests = false): readonly EnvironmentDefinition[] {
    return [...this.definitions.values()].filter(def => includeTests || def.status !== "synthetic-test");
  }
  /** Explicit unregister is safe for draft definitions not currently loaded. */
  unregister(id: EnvironmentId): boolean {
    return this.definitions.delete(id);
  }
}

/** A factory avoids shared mutable registry state across React roots and tests. */
export function createDefaultEnvironmentRegistry(): EnvironmentRegistry {
  return new EnvironmentRegistry([industrialBlock, syntheticTestEnvironment]);
}
