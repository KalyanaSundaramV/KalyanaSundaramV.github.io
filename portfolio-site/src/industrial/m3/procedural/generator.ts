import type {
  ProceduralEnvironmentId,
  ProceduralRoadNode,
  ProceduralRoadEdge,
  ProceduralParcel,
  ProceduralBlock,
  ProceduralSettlementCandidate,
} from "./types";
import { validateProceduralSettlement } from "./validator";

function seeded(seed: number): () => number {
  let state = seed >>> 0;
  return () => {
    state = (state * 1664525 + 1013904223) >>> 0;
    return state / 4294967296;
  };
}

function sampleCurve(p0: readonly [number, number, number], p1: readonly [number, number, number], bends = 0, rand: () => number): readonly (readonly [number, number, number])[] {
  const points: [number, number, number][] = [];
  const steps = 10;
  for (let i = 0; i <= steps; i++) {
    const t = i / steps;
    const x = p0[0] + (p1[0] - p0[0]) * t;
    const y = p0[1] + (p1[1] - p0[1]) * t;
    const z = p0[2] + (p1[2] - p0[2]) * t;
    const bendX = bends !== 0 ? Math.sin(t * Math.PI) * bends * (rand() - 0.5) * 4 : 0;
    const bendZ = bends !== 0 ? Math.cos(t * Math.PI) * bends * (rand() - 0.5) * 4 : 0;
    points.push([x + bendX, y, z + bendZ]);
  }
  return points;
}

export function generateProceduralSettlement(
  environmentId: ProceduralEnvironmentId,
  seed: number,
): ProceduralSettlementCandidate {
  const rand = seeded(seed);
  const nodes: ProceduralRoadNode[] = [];
  const edges: ProceduralRoadEdge[] = [];
  const blocks: ProceduralBlock[] = [];
  const parcels: ProceduralParcel[] = [];

  switch (environmentId) {
    case "industrial": {
      let nodeId = 0;
      let edgeId = 0;

      const nodeMap = new Map<string, string>();
      for (const x of [-45, 0, 45]) {
        for (const z of [-45, 0, 45]) {
          const id = `node-${nodeId++}`;
          nodeMap.set(`${x},${z}`, id);
          nodes.push({ id, position: [x, 0.05, z], junctionRadius: 6.5 });
        }
      }

      const addEdge = (x1: number, z1: number, x2: number, z2: number, rClass: ProceduralRoadEdge["roadClass"], width: number) => {
        const from = nodeMap.get(`${x1},${z1}`);
        const to = nodeMap.get(`${x2},${z2}`);
        if (from && to) {
          const p1 = nodes.find(n => n.id === from)!.position;
          const p2 = nodes.find(n => n.id === to)!.position;
          edges.push({
            id: `edge-${edgeId++}`,
            from,
            to,
            roadClass: rClass,
            widthM: width,
            centerline: sampleCurve(p1, p2, 0, rand),
            speedMps: 9.0,
          });
        }
      };

      addEdge(-45, -45, 0, -45, "arterial", 7.4);
      addEdge(0, -45, 45, -45, "arterial", 7.4);
      addEdge(-45, 45, 0, 45, "local", 6.0);
      addEdge(0, 45, 45, 45, "local", 6.0);
      addEdge(-45, -45, -45, 45, "collector", 7.0);
      addEdge(45, -45, 45, 45, "collector", 7.0);

      let parcelId = 0;
      for (const bx of [-30, 30]) {
        for (const bz of [-30, 30]) {
          const blockId = `block-${bx}-${bz}`;
          const poly = [
            [bx - 10, bz - 10],
            [bx + 10, bz - 10],
            [bx + 10, bz + 10],
            [bx - 10, bz + 10],
          ] as const;

          const blockParcels: ProceduralParcel[] = [];
          for (let p = 0; p < 2; p++) {
            const px = bx + (p === 0 ? -5 : 5);
            const pz = bz;
            const pId = `parcel-${parcelId++}`;
            const parcel: ProceduralParcel = {
              id: pId,
              kind: "warehouse",
              center: [px, 0.1, pz],
              widthM: 8,
              depthM: 8,
              heightM: 8 + rand() * 4,
              yaw: 0,
              plot: [
                [px - 4, pz - 4],
                [px + 4, pz - 4],
                [px + 4, pz + 4],
                [px - 4, pz + 4],
              ],
              buildingType: "industrial-warehouse",
            };
            blockParcels.push(parcel);
            parcels.push(parcel);
          }
          blocks.push({ id: blockId, polygon: poly, parcels: blockParcels });
        }
      }
      break;
    }
    case "homestead": {
      let nodeId = 0;
      let edgeId = 0;
      let parcelId = 0;

      nodes.push({ id: "node-0", position: [25, 0.05, 25], junctionRadius: 5.5 });
      nodes.push({ id: "node-1", position: [48, 0.08, 42], junctionRadius: 5.0 });
      nodes.push({ id: "node-2", position: [-38, 0.06, 45], junctionRadius: 5.0 });
      nodes.push({ id: "node-3", position: [32, 0.06, -45], junctionRadius: 5.0 });

      edges.push({
        id: `edge-${edgeId++}`, from: "node-0", to: "node-1", roadClass: "local", widthM: 5.5,
        centerline: sampleCurve([25, 0.05, 25], [48, 0.08, 42], 1.5, rand), speedMps: 6.0
      });
      edges.push({
        id: `edge-${edgeId++}`, from: "node-0", to: "node-2", roadClass: "alley", widthM: 4.8,
        centerline: sampleCurve([25, 0.05, 25], [-38, 0.06, 45], 2.0, rand), speedMps: 5.0
      });
      edges.push({
        id: `edge-${edgeId++}`, from: "node-0", to: "node-3", roadClass: "local", widthM: 5.2,
        centerline: sampleCurve([25, 0.05, 25], [32, 0.06, -45], 1.2, rand), speedMps: 6.0
      });

      for (let i = 0; i < 4; i++) {
        const angle = i * (Math.PI / 2) + rand();
        const dist = 38 + rand() * 12;
        const fx = Math.cos(angle) * dist;
        const fz = Math.sin(angle) * dist;
        const pId = `parcel-farm-${parcelId++}`;
        const parcel: ProceduralParcel = {
          id: pId,
          kind: "farmhouse",
          center: [fx, 0.08, fz],
          widthM: 12,
          depthM: 9,
          heightM: 6,
          yaw: angle,
          plot: [
            [fx - 6, fz - 4.5],
            [fx + 6, fz - 4.5],
            [fx + 6, fz + 4.5],
            [fx - 6, fz + 4.5],
          ],
          buildingType: "rural-farmhouse",
        };
        parcels.push(parcel);
      }
      break;
    }
    case "village": {
      let edgeId = 0;
      let parcelId = 0;
      nodes.push({ id: "node-0", position: [-45, 0.05, 30], junctionRadius: 5.0 });
      nodes.push({ id: "node-1", position: [0, 0.05, 35], junctionRadius: 5.0 });
      nodes.push({ id: "node-2", position: [45, 0.05, 30], junctionRadius: 5.0 });

      edges.push({
        id: `edge-${edgeId++}`, from: "node-0", to: "node-1", roadClass: "collector", widthM: 6.0,
        centerline: sampleCurve([-45, 0.05, 30], [0, 0.05, 35], 1.8, rand), speedMps: 6.5
      });
      edges.push({
        id: `edge-${edgeId++}`, from: "node-1", to: "node-2", roadClass: "collector", widthM: 6.0,
        centerline: sampleCurve([0, 0.05, 35], [45, 0.05, 30], 1.5, rand), speedMps: 6.5
      });

      for (const side of [-1, 1]) {
        for (let i = -3; i <= 3; i++) {
          const mx = i * 12;
          const mz = side > 0 ? 24 : -24;
          const pId = `parcel-machiya-${parcelId++}`;
          const parcel: ProceduralParcel = {
            id: pId,
            kind: "machiya",
            center: [mx, 0.05, mz],
            widthM: 5.5,
            depthM: 14,
            heightM: 7.5,
            yaw: side > 0 ? 0 : Math.PI,
            plot: [
              [mx - 2.75, mz - 7],
              [mx + 2.75, mz - 7],
              [mx + 2.75, mz + 7],
              [mx - 2.75, mz + 7],
            ],
            buildingType: "machiya-shop",
            hasCourtyard: true,
            hasLightwell: true,
          };
          parcels.push(parcel);
        }
      }
      break;
    }
    case "civic": {
      let edgeId = 0;
      let parcelId = 0;
      nodes.push({ id: "node-center", position: [35, 0.05, 35], junctionRadius: 8.0 });
      nodes.push({ id: "node-north", position: [35, 0.05, -25], junctionRadius: 6.0 });
      nodes.push({ id: "node-south", position: [35, 0.05, 85], junctionRadius: 6.0 });
      nodes.push({ id: "node-east", position: [85, 0.05, 35], junctionRadius: 6.0 });
      nodes.push({ id: "node-west", position: [-15, 0.05, 35], junctionRadius: 6.0 });

      const arms = ["node-north", "node-south", "node-east", "node-west"];
      for (const arm of arms) {
        const p1 = [35, 0.05, 35] as const;
        const p2 = nodes.find(n => n.id === arm)!.position;
        edges.push({
          id: `edge-${edgeId++}`, from: "node-center", to: arm, roadClass: "arterial", widthM: 8.5,
          centerline: sampleCurve(p1, p2, 0, rand), speedMps: 10.0
        });
      }

      for (let i = 0; i < 4; i++) {
        const angle = i * (Math.PI / 2) + Math.PI / 4;
        const dist = 32;
        const cx = 35 + Math.cos(angle) * dist;
        const cz = 35 + Math.sin(angle) * dist;
        const pId = `parcel-civic-${parcelId++}`;
        const parcel: ProceduralParcel = {
          id: pId,
          kind: "civic-hall",
          center: [cx, 0.05, cz],
          widthM: 16,
          depthM: 16,
          heightM: 14,
          yaw: angle,
          plot: [
            [cx - 8, cz - 8],
            [cx + 8, cz - 8],
            [cx + 8, cz + 8],
            [cx - 8, cz + 8],
          ],
          buildingType: "civic-hall",
        };
        parcels.push(parcel);
      }
      break;
    }
    case "metro": {
      let nodeId = 0;
      let edgeId = 0;
      const nodeMap = new Map<string, string>();
      for (const x of [-45, -25, 25, 45]) {
        for (const z of [-45, -25, 25, 45]) {
          const id = `node-${nodeId++}`;
          nodeMap.set(`${x},${z}`, id);
          nodes.push({ id, position: [x, 0.05, z], junctionRadius: 7.0 });
        }
      }

      const addEdge = (x1: number, z1: number, x2: number, z2: number, rClass: ProceduralRoadEdge["roadClass"], width: number) => {
        const from = nodeMap.get(`${x1},${z1}`);
        const to = nodeMap.get(`${x2},${z2}`);
        if (from && to) {
          const p1 = nodes.find(n => n.id === from)!.position;
          const p2 = nodes.find(n => n.id === to)!.position;
          edges.push({
            id: `edge-${edgeId++}`,
            from,
            to,
            roadClass: rClass,
            widthM: width,
            centerline: sampleCurve(p1, p2, 0, rand),
            speedMps: 12.0,
          });
        }
      };

      addEdge(-45, -25, -25, -25, "arterial", 8.0);
      addEdge(-25, -25, 25, -25, "arterial", 8.0);
      addEdge(25, -25, 45, -25, "arterial", 8.0);
      addEdge(-45, 25, -25, 25, "collector", 7.0);
      addEdge(-25, 25, 25, 25, "collector", 7.0);
      addEdge(25, 25, 45, 25, "collector", 7.0);

      let parcelId = 0;
      for (const x of [-35, 35]) {
        for (const z of [-35, 35]) {
          const pId = `parcel-metro-${parcelId++}`;
          const parcel: ProceduralParcel = {
            id: pId,
            kind: "office-tower",
            center: [x, 0.05, z],
            widthM: 14,
            depthM: 14,
            heightM: 24,
            yaw: 0,
            plot: [
              [x - 7, z - 7],
              [x + 7, z - 7],
              [x + 7, z + 7],
              [x - 7, z + 7],
            ],
            buildingType: "metro-tower",
          };
          parcels.push(parcel);
        }
      }
      break;
    }
  }

  const validation = validateProceduralSettlement(environmentId, seed, nodes, edges, blocks, parcels);

  return {
    environmentId,
    seed,
    timestamp: Date.now(),
    nodes,
    edges,
    blocks,
    parcels,
    validation,
    status: "pending",
  };
}
