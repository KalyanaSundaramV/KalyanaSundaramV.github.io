import assert from "node:assert/strict";
import test from "node:test";
import { generateProceduralSettlement } from "./generator";
import { validateProceduralSettlement } from "./validator";
import { HERO_CLEARANCE } from "../city/parcels";

test("ProceduralSettlementGenerator is deterministic for same environment and seed", () => {
  const c1 = generateProceduralSettlement("industrial", 3301);
  const c2 = generateProceduralSettlement("industrial", 3301);
  assert.equal(c1.nodes.length, c2.nodes.length);
  assert.equal(c1.edges.length, c2.edges.length);
  assert.equal(c1.parcels.length, c2.parcels.length);
  assert.deepEqual(c1.validation, c2.validation);
});

test("ProceduralSettlementGenerator produces valid candidates across all environments", () => {
  const environments = ["industrial", "homestead", "village", "civic", "metro"] as const;
  for (const envId of environments) {
    const candidate = generateProceduralSettlement(envId, 42);
    assert.ok(candidate.nodes.length > 0, `${envId} has nodes`);
    assert.ok(candidate.edges.length > 0, `${envId} has edges`);
    assert.ok(candidate.parcels.length > 0, `${envId} has parcels`);
    assert.equal(candidate.validation.heroClearanceViolations, 0, `${envId} avoids hero clearance`);
  }
});

test("Validator detects hero clearance violations correctly", () => {
  const candidate = generateProceduralSettlement("industrial", 3301);
  const cx = (HERO_CLEARANCE.minX + HERO_CLEARANCE.maxX) / 2;
  const cz = (HERO_CLEARANCE.minZ + HERO_CLEARANCE.maxZ) / 2;
  const violatingParcels = [
    ...candidate.parcels,
    {
      id: "violation-1",
      kind: "warehouse",
      center: [cx, 0.1, cz] as const,
      widthM: 5,
      depthM: 5,
      heightM: 6,
      yaw: 0,
      plot: [
        [cx - 2.5, cz - 2.5],
        [cx + 2.5, cz - 2.5],
        [cx + 2.5, cz + 2.5],
        [cx - 2.5, cz + 2.5],
      ] as const,
      buildingType: "test",
    },
  ];

  const report = validateProceduralSettlement(
    "industrial",
    3301,
    candidate.nodes,
    candidate.edges,
    candidate.blocks,
    violatingParcels,
  );
  assert.equal(report.isValid, false);
  assert.ok(report.heroClearanceViolations > 0);
});
