import test from "node:test";
import assert from "node:assert/strict";
import { createMetroHero, METRO_LANDMARK_STOREYS } from "./hero";
import { actualStructure } from "../../structure/actualStructure";
import { StructuralEngine } from "../../structure/engine";
import { scenePresets, createBuilding, createEnvironment } from "../../../../lib/destruction";

test("Metro Core signature landmark tower has 18-24 storeys and is >= 1.5x taller than the tallest surrounding building", () => {
  const metroPreset = scenePresets.find((s) => s.id === "metro")!;
  const heroParts = createBuilding(metroPreset);
  const env = createEnvironment(metroPreset);

  assert.ok(
    METRO_LANDMARK_STOREYS >= 18 && METRO_LANDMARK_STOREYS <= 24,
    `Expected 18-24 storeys, got ${METRO_LANDMARK_STOREYS}`,
  );

  const slabsAndRoof = heroParts.filter((p) => p.kind === "slab" || p.kind === "roof");
  assert.equal(slabsAndRoof.length, METRO_LANDMARK_STOREYS, "Each storey should have a structural slab or roof deck");

  const heroTopY = Math.max(...heroParts.map((p) => p.position[1] + p.scale[1] / 2));
  const roofSlab = heroParts.find((p) => p.kind === "roof")!;
  const heroRoofY = roofSlab.position[1] + roofSlab.scale[1] / 2;

  const surroundingBuildings = env.props.filter((p) => p.kind === "building");
  assert.ok(surroundingBuildings.length >= 8, "Expected surrounding Metro towers");
  const tallestNeighborY = Math.max(
    ...surroundingBuildings.map((b) => b.position[1] + b.scale[1] / 2),
  );

  assert.ok(
    heroRoofY >= tallestNeighborY * 1.5,
    `Expected Metro hero roof (${heroRoofY.toFixed(2)}m) to be >= 1.5x tallest neighbor (${tallestNeighborY.toFixed(2)}m)`,
  );
  assert.ok(
    heroTopY >= tallestNeighborY * 1.8,
    `Expected Metro hero spire (${heroTopY.toFixed(2)}m) to dominate tallest neighbor (${tallestNeighborY.toFixed(2)}m)`,
  );
});

test("Metro Core 20-storey landmark tower is structurally stable when intact (0 predicted failures)", () => {
  const parts = createMetroHero();
  const elements = actualStructure(parts);
  const engine = new StructuralEngine(elements);
  const predicted = engine.predictedFailures();
  assert.equal(
    predicted.length,
    0,
    `Intact 20-storey Metro tower had unexpected predicted failures: ${predicted.slice(0, 8).join(", ")}`,
  );
});

test("Metro Core curtain-wall glass panes all have local structural bay supports", () => {
  const parts = createMetroHero();
  const elements = actualStructure(parts);
  const byId = new Map(elements.map((e) => [e.id, e]));
  const glassParts = parts.filter((p) => p.kind === "window");
  assert.ok(glassParts.length >= 120, `Expected >= 120 Metro glass panes across 20 storeys, found ${glassParts.length}`);

  for (const pane of glassParts) {
    const el = byId.get(pane.id);
    assert.ok(el, `Missing structural element for ${pane.id}`);
    assert.ok(
      el.supports.length > 0,
      `Metro glass pane ${pane.id} had empty supports — would globally wipe out on any hit`,
    );
  }
});

test("Metro Core single unrelated strike leaves all other curtain-wall glass panes intact", () => {
  const parts = createMetroHero();
  const elements = actualStructure(parts);
  const engine = new StructuralEngine(elements);
  const glassIds = parts.filter((p) => p.kind === "window").map((p) => p.id);

  // Destroy a single pane via fracture integrity loss
  const singlePane = glassIds[0];
  engine.consume({ type: "integrity", elementId: singlePane, remaining: 0, source: "fracture" });
  const predicted = new Set(engine.predictedFailures());
  const otherGlassFailing = glassIds.slice(1).filter((id) => predicted.has(id));

  assert.equal(
    otherGlassFailing.length,
    0,
    `Expected 0 unrelated glass panes to fail after 1 pane strike, got ${otherGlassFailing.length}`,
  );
});

test("Metro Core pane fails when its own local supporting bay slab and flanking columns fail", () => {
  const parts = createMetroHero();
  const elements = actualStructure(parts);
  const byId = new Map(elements.map((e) => [e.id, e]));
  const engine = new StructuralEngine(elements);

  const upperPane = parts.find((p) => p.kind === "window" && p.level >= 10);
  assert.ok(upperPane, "Expected an upper-storey Metro glass pane");
  const paneEl = byId.get(upperPane.id)!;
  assert.ok(paneEl.supports.length > 0);

  for (const supId of paneEl.supports) {
    engine.consume({ type: "integrity", elementId: supId, remaining: 0, source: "fracture" });
  }
  const predicted = engine.predictedFailures();
  assert.ok(
    predicted.includes(upperPane.id),
    `Expected pane ${upperPane.id} to fail once all local supports (${paneEl.supports.join(", ")}) were removed`,
  );
});

test("Industrial Block Golden Reference structural graph remains intact", () => {
  const industrialPreset = scenePresets.find((s) => s.id === "industrial")!;
  const parts = createBuilding(industrialPreset);
  const elements = actualStructure(parts);
  const engine = new StructuralEngine(elements);
  assert.equal(
    engine.predictedFailures().length,
    0,
    "Intact Industrial Block should have zero initial predicted failures",
  );
  assert.ok(elements.length > 50, "Industrial Block should preserve full structural graph");
});
