import test from "node:test";
import assert from "node:assert/strict";
import { BoxGeometry, Group, Mesh, MeshBasicMaterial } from "three";
import {
  UNITY_MODULAR_ASSET_CATALOG,
  modularAssetsForEnvironment,
  findModularAssetByCode,
  type UnityPackCode,
} from "./modularCatalog";
import {
  ModularAssetRegistry,
  normalizeModularObject,
  selectModularLod,
} from "./modularRegistry";

test("Unity A01-A10 modular catalog covers all 10 reference packs without fabricating fake GLB paths", () => {
  const expectedCodes: UnityPackCode[] = [
    "A01", "A02", "A03", "A04", "A05", "A06", "A07", "A08", "A09", "A10",
  ];
  assert.equal(UNITY_MODULAR_ASSET_CATALOG.length, 10);
  for (const code of expectedCodes) {
    const entry = findModularAssetByCode(code);
    assert.ok(entry, `Missing catalog entry for ${code}`);
    assert.equal(entry.assetUrl, null, `${code} must keep assetUrl=null until real .glb files exist`);
    assert.ok(entry.unitScale > 0);
    assert.ok(entry.lodDistances[0] < entry.lodDistances[1]);
    assert.ok(entry.budgets.maxTriangles > 0 && entry.budgets.maxMaterials >= 1);
    assert.ok(entry.targetEnvironments.length >= 1);
  }

  for (const env of ["homestead", "village", "civic", "metro"] as const) {
    assert.ok(
      modularAssetsForEnvironment(env).length >= 2,
      `Environment ${env} should have mapped modular asset entries`,
    );
  }
});

test("ModularAssetRegistry resolves procedural fallbacks cleanly and caches handles", async () => {
  const registry = new ModularAssetRegistry();
  const a04 = registry.getByCode("A04")!;
  const first = await registry.resolve(a04.id);
  const second = await registry.resolve(a04.id);
  assert.equal(first.source, "procedural-fallback");
  assert.equal(first.model, null);
  assert.equal(first.fallbackArchetype, a04.fallbackArchetype);
  assert.strictEqual(first, second, "Registry should return cached resolution promise");
});

test("ModularAssetRegistry normalizes loaded GLB pivots, selects LOD bands, groups batches, and disposes cleanly", async () => {
  const mockGroup = new Group();
  const mesh = new Mesh(new BoxGeometry(2, 4, 2), new MeshBasicMaterial());
  mesh.position.set(5, 3, -4); // off-origin & lifted
  mockGroup.add(mesh);

  const normalized = normalizeModularObject(mockGroup, 0.5, "bottom-center");
  // After 0.5x scale, box height is 2, centered in XZ, sitting flush on y = 0
  assert.ok(Math.abs(normalized.position.x + 2.5) < 1e-4);
  assert.ok(Math.abs(normalized.position.z - 2.0) < 1e-4);
  assert.ok(Math.abs(normalized.position.y + 0.5) < 1e-4);

  const entry = {
    ...findModularAssetByCode("A01")!,
    id: "custom-glb-test",
    assetUrl: "/assets/test-module.glb",
  };
  let loadCalls = 0;
  const registry = new ModularAssetRegistry([entry], async () => {
    loadCalls += 1;
    const g = new Group();
    g.add(new Mesh(new BoxGeometry(1, 2, 1), new MeshBasicMaterial()));
    return g;
  });

  const resolved = await registry.resolve(entry.id);
  assert.equal(resolved.source, "glb");
  assert.ok(resolved.model);
  assert.equal(loadCalls, 1);

  assert.equal(selectModularLod(entry, 15), "near");
  assert.equal(selectModularLod(entry, 45), "mid");
  assert.equal(selectModularLod(entry, 120), "far");

  const batches = registry.groupPlacements([
    { assetId: entry.id, position: [0, 0, 0], rotationY: 0, scale: [1, 1, 1] },
    { assetId: entry.id, position: [4, 0, 0], rotationY: 1.57, scale: [1, 1, 1] },
  ]);
  assert.equal(batches.get(entry.id)?.length, 2);

  // Dispose must clean up cached models without throwing
  registry.dispose();
  assert.equal(registry.get(entry.id)?.id, entry.id);
});
