export type DemolitionToolId = 'wrecking-strike' | 'explosive-charge' | 'precision-cutter';

export type BuildingKind = 'townhouse' | 'warehouse' | 'lighthouse' | 'mill' | 'cottage';

export interface DemolitionToolSpec {
  id: DemolitionToolId;
  name: string;
  shortLabel: string;
  baseDamage: number;
  splashRadius: number;
  splashDamage: number;
  weakPointBonus: number;
  energyCost: number;
  debrisCount: number;
  description: string;
}

export interface SettlementBuildingPlan {
  id: string;
  name: string;
  kind: BuildingKind;
  x: number;
  z: number;
  width: number;
  height: number;
  depth: number;
  rotationY: number;
  wallColor: number;
  roofColor: number;
  maxHp: number;
  hp: number;
  collapsed: boolean;
  hitCount: number;
  hasWeakPoint: boolean;
}

export interface SettlementSeedPlan {
  id: string;
  label: string;
  signature: string;
  description: string;
  buildings: SettlementBuildingPlan[];
}

export interface DemolitionSimState {
  seedId: string;
  signature: string;
  buildings: SettlementBuildingPlan[];
  strikesUsed: number;
  energySpent: number;
  score: number;
  lastEvent: string;
}

export interface StrikeResult {
  nextState: DemolitionSimState;
  affectedBuildingIds: string[];
  newlyCollapsedIds: string[];
  totalDamageDealt: number;
}

export const DEMOLITION_TOOLS: readonly DemolitionToolSpec[] = [
  {
    id: 'wrecking-strike',
    name: 'Wrecking Strike',
    shortLabel: 'Wrecking',
    baseDamage: 55,
    splashRadius: 0,
    splashDamage: 0,
    weakPointBonus: 15,
    energyCost: 1,
    debrisCount: 16,
    description: 'High-momentum kinetic strike for single-structure fracturing.',
  },
  {
    id: 'explosive-charge',
    name: 'Explosive Charge',
    shortLabel: 'Explosive',
    baseDamage: 75,
    splashRadius: 6.2,
    splashDamage: 35,
    weakPointBonus: 10,
    energyCost: 2,
    debrisCount: 24,
    description: 'Detonates target structure and blasts neighboring parcels within 6.2m.',
  },
  {
    id: 'precision-cutter',
    name: 'Structural Cutter',
    shortLabel: 'Cutter',
    baseDamage: 45,
    splashRadius: 0,
    splashDamage: 0,
    weakPointBonus: 65,
    energyCost: 1,
    debrisCount: 14,
    description: 'Severs load-bearing weak points for rapid controlled collapse.',
  },
] as const;

export function getToolSpec(toolId: DemolitionToolId): DemolitionToolSpec {
  return DEMOLITION_TOOLS.find((t) => t.id === toolId) ?? DEMOLITION_TOOLS[0];
}

const RAW_SETTLEMENTS: readonly SettlementSeedPlan[] = [
  {
    id: 'harbor-quay',
    label: 'Harbor Quay #01',
    signature: '0xA4F2C901',
    description: 'Coastal stone quay with lighthouse beacon, timber warehouse, and terraced cottages.',
    buildings: [
      {
        id: 'hq-lighthouse',
        name: 'Quay Lighthouse',
        kind: 'lighthouse',
        x: -7.4,
        z: -5.2,
        width: 2.3,
        height: 5.8,
        depth: 2.3,
        rotationY: 0.15,
        wallColor: 0xf1f5f9,
        roofColor: 0x1d4ed8,
        maxHp: 110,
        hp: 110,
        collapsed: false,
        hitCount: 0,
        hasWeakPoint: true,
      },
      {
        id: 'hq-warehouse',
        name: 'Harbor Warehouse',
        kind: 'warehouse',
        x: -4.2,
        z: 3.4,
        width: 4.1,
        height: 2.9,
        depth: 2.8,
        rotationY: 0,
        wallColor: 0xdbe4ee,
        roofColor: 0x334155,
        maxHp: 120,
        hp: 120,
        collapsed: false,
        hitCount: 0,
        hasWeakPoint: true,
      },
      {
        id: 'hq-townhouse-a',
        name: 'Customs House',
        kind: 'townhouse',
        x: 4.4,
        z: -3.6,
        width: 3.1,
        height: 4.1,
        depth: 2.6,
        rotationY: -0.08,
        wallColor: 0xe8edf3,
        roofColor: 0xb45309,
        maxHp: 100,
        hp: 100,
        collapsed: false,
        hitCount: 0,
        hasWeakPoint: true,
      },
      {
        id: 'hq-cottage-b',
        name: 'East Quay Cottage',
        kind: 'cottage',
        x: 7.4,
        z: 2.9,
        width: 2.6,
        height: 2.5,
        depth: 2.3,
        rotationY: 0.12,
        wallColor: 0xf5efe6,
        roofColor: 0x9a3412,
        maxHp: 80,
        hp: 80,
        collapsed: false,
        hitCount: 0,
        hasWeakPoint: false,
      },
      {
        id: 'hq-mill',
        name: 'River Grain Mill',
        kind: 'mill',
        x: 4.6,
        z: 4.6,
        width: 2.8,
        height: 4.4,
        depth: 2.8,
        rotationY: -0.2,
        wallColor: 0xe2e8f0,
        roofColor: 0x475569,
        maxHp: 105,
        hp: 105,
        collapsed: false,
        hitCount: 0,
        hasWeakPoint: true,
      },
      {
        id: 'hq-cottage-a',
        name: 'West Watch Cottage',
        kind: 'cottage',
        x: -6.8,
        z: 5.1,
        width: 2.4,
        height: 2.4,
        depth: 2.2,
        rotationY: -0.1,
        wallColor: 0xf1f5f9,
        roofColor: 0xb45309,
        maxHp: 75,
        hp: 75,
        collapsed: false,
        hitCount: 0,
        hasWeakPoint: false,
      },
    ],
  },
  {
    id: 'bridge-crossing',
    label: 'Bridge Crossing #02',
    signature: '0x7E19B4D2',
    description: 'Twin-bank river crossing with reinforced tollhouse, central mill, and cargo depot.',
    buildings: [
      {
        id: 'bc-tollhouse',
        name: 'North Toll Tower',
        kind: 'townhouse',
        x: -4.4,
        z: -4.1,
        width: 2.9,
        height: 4.5,
        depth: 2.7,
        rotationY: 0.05,
        wallColor: 0xe6edf5,
        roofColor: 0x1e3a8a,
        maxHp: 110,
        hp: 110,
        collapsed: false,
        hitCount: 0,
        hasWeakPoint: true,
      },
      {
        id: 'bc-depot',
        name: 'South Cargo Depot',
        kind: 'warehouse',
        x: 5.5,
        z: 3.7,
        width: 4.4,
        height: 3.1,
        depth: 2.8,
        rotationY: 0.08,
        wallColor: 0xd9e2ec,
        roofColor: 0x334155,
        maxHp: 130,
        hp: 130,
        collapsed: false,
        hitCount: 0,
        hasWeakPoint: true,
      },
      {
        id: 'bc-mill',
        name: 'Stone Watermill',
        kind: 'mill',
        x: 4.7,
        z: -4.4,
        width: 2.9,
        height: 4.7,
        depth: 2.9,
        rotationY: 0.25,
        wallColor: 0xf4f0e8,
        roofColor: 0x9a3412,
        maxHp: 105,
        hp: 105,
        collapsed: false,
        hitCount: 0,
        hasWeakPoint: true,
      },
      {
        id: 'bc-cottage-w',
        name: 'Riverbank Inn',
        kind: 'cottage',
        x: -7.1,
        z: 3.6,
        width: 3.0,
        height: 2.8,
        depth: 2.4,
        rotationY: -0.14,
        wallColor: 0xf8fafc,
        roofColor: 0xb45309,
        maxHp: 90,
        hp: 90,
        collapsed: false,
        hitCount: 0,
        hasWeakPoint: false,
      },
      {
        id: 'bc-beacon',
        name: 'Signal Spire',
        kind: 'lighthouse',
        x: 8.1,
        z: -1.4,
        width: 2.2,
        height: 5.5,
        depth: 2.2,
        rotationY: 0,
        wallColor: 0xf1f5f9,
        roofColor: 0x2563eb,
        maxHp: 100,
        hp: 100,
        collapsed: false,
        hitCount: 0,
        hasWeakPoint: true,
      },
    ],
  },
  {
    id: 'old-town',
    label: 'Old Town #03',
    signature: '0xC083E51F',
    description: 'High-density terraced courtyard ideal for chain-reaction explosive contracts.',
    buildings: [
      {
        id: 'ot-hall',
        name: 'Civic Clockhouse',
        kind: 'lighthouse',
        x: 5.2,
        z: -3.2,
        width: 2.5,
        height: 5.9,
        depth: 2.5,
        rotationY: 0,
        wallColor: 0xf1f5f9,
        roofColor: 0x1d4ed8,
        maxHp: 120,
        hp: 120,
        collapsed: false,
        hitCount: 0,
        hasWeakPoint: true,
      },
      {
        id: 'ot-terrace-1',
        name: 'Merchant Row West',
        kind: 'townhouse',
        x: -4.9,
        z: -3.4,
        width: 3.2,
        height: 3.9,
        depth: 2.5,
        rotationY: 0.04,
        wallColor: 0xf3eee6,
        roofColor: 0x9a3412,
        maxHp: 95,
        hp: 95,
        collapsed: false,
        hitCount: 0,
        hasWeakPoint: true,
      },
      {
        id: 'ot-terrace-2',
        name: 'Merchant Row South',
        kind: 'townhouse',
        x: -4.8,
        z: 3.5,
        width: 3.2,
        height: 3.8,
        depth: 2.5,
        rotationY: -0.04,
        wallColor: 0xe6edf5,
        roofColor: 0x475569,
        maxHp: 95,
        hp: 95,
        collapsed: false,
        hitCount: 0,
        hasWeakPoint: true,
      },
      {
        id: 'ot-foundry',
        name: 'Timber Foundry',
        kind: 'warehouse',
        x: 5.9,
        z: 3.8,
        width: 3.9,
        height: 2.8,
        depth: 2.6,
        rotationY: 0.06,
        wallColor: 0xdbe4ee,
        roofColor: 0x334155,
        maxHp: 115,
        hp: 115,
        collapsed: false,
        hitCount: 0,
        hasWeakPoint: true,
      },
      {
        id: 'ot-cottage-nw',
        name: 'Gable Bakery',
        kind: 'cottage',
        x: -8.2,
        z: 0.2,
        width: 2.5,
        height: 2.5,
        depth: 2.3,
        rotationY: 0.18,
        wallColor: 0xf8fafc,
        roofColor: 0xb45309,
        maxHp: 75,
        hp: 75,
        collapsed: false,
        hitCount: 0,
        hasWeakPoint: false,
      },
      {
        id: 'ot-mill-ne',
        name: 'East Bastion Mill',
        kind: 'mill',
        x: 8.6,
        z: -0.4,
        width: 2.6,
        height: 4.2,
        depth: 2.6,
        rotationY: -0.15,
        wallColor: 0xe2e8f0,
        roofColor: 0x1e3a8a,
        maxHp: 100,
        hp: 100,
        collapsed: false,
        hitCount: 0,
        hasWeakPoint: true,
      },
    ],
  },
];

export const SETTLEMENT_SEEDS: readonly {
  id: string;
  label: string;
  signature: string;
  description: string;
}[] = RAW_SETTLEMENTS.map(({ id, label, signature, description }) => ({
  id,
  label,
  signature,
  description,
}));

export function createSettlementState(seedId: string): DemolitionSimState {
  const plan = RAW_SETTLEMENTS.find((s) => s.id === seedId) ?? RAW_SETTLEMENTS[0];
  return {
    seedId: plan.id,
    signature: plan.signature,
    buildings: plan.buildings.map((b) => ({ ...b })),
    strikesUsed: 0,
    energySpent: 0,
    score: 0,
    lastEvent: `Loaded ${plan.label} (${plan.signature}) · Click any building to test fracture physics`,
  };
}

export function calculateSettlementIntegrity(buildings: readonly SettlementBuildingPlan[]): number {
  if (buildings.length === 0) return 0;
  const maxTotal = buildings.reduce((sum, b) => sum + b.maxHp, 0);
  if (maxTotal <= 0) return 0;
  const currentTotal = buildings.reduce((sum, b) => sum + Math.max(0, b.hp), 0);
  return Math.round((currentTotal / maxTotal) * 100);
}

export function countCollapsedBuildings(buildings: readonly SettlementBuildingPlan[]): number {
  return buildings.filter((b) => b.collapsed).length;
}

export function applyDemolitionStrike(
  state: DemolitionSimState,
  targetBuildingId: string,
  toolId: DemolitionToolId
): StrikeResult {
  const tool = getToolSpec(toolId);
  const target = state.buildings.find((b) => b.id === targetBuildingId);

  if (!target || target.collapsed) {
    return {
      nextState: state,
      affectedBuildingIds: [],
      newlyCollapsedIds: [],
      totalDamageDealt: 0,
    };
  }

  const affectedBuildingIds: string[] = [];
  const newlyCollapsedIds: string[] = [];
  let totalDamageDealt = 0;

  const nextBuildings = state.buildings.map((building) => {
    if (building.collapsed) {
      return building;
    }

    let dmg = 0;
    if (building.id === target.id) {
      dmg = tool.baseDamage + (building.hasWeakPoint ? tool.weakPointBonus : 0);
    } else if (tool.splashRadius > 0) {
      const dx = building.x - target.x;
      const dz = building.z - target.z;
      const dist = Math.hypot(dx, dz);
      if (dist <= tool.splashRadius) {
        const falloff = 1 - dist / (tool.splashRadius * 1.25);
        dmg = Math.max(12, Math.round(tool.splashDamage * falloff));
      }
    }

    if (dmg <= 0) {
      return building;
    }

    const nextHp = Math.max(0, building.hp - dmg);
    const actualDamage = building.hp - nextHp;
    const nowCollapsed = nextHp === 0;

    affectedBuildingIds.push(building.id);
    if (nowCollapsed) {
      newlyCollapsedIds.push(building.id);
    }
    totalDamageDealt += actualDamage;

    return {
      ...building,
      hp: nextHp,
      collapsed: nowCollapsed,
      hitCount: building.hitCount + 1,
    };
  });

  const collapseBonus = newlyCollapsedIds.length * 250;
  const nextScore = state.score + totalDamageDealt * 10 + collapseBonus;

  const summaryEvent =
    newlyCollapsedIds.length > 0
      ? `${tool.name} collapsed ${newlyCollapsedIds.length === 1 ? target.name : `${newlyCollapsedIds.length} structures`} (+${totalDamageDealt * 10 + collapseBonus} pts)`
      : `${tool.name} fractured ${target.name} (-${totalDamageDealt} HP)`;

  return {
    nextState: {
      ...state,
      buildings: nextBuildings,
      strikesUsed: state.strikesUsed + 1,
      energySpent: state.energySpent + tool.energyCost,
      score: nextScore,
      lastEvent: summaryEvent,
    },
    affectedBuildingIds,
    newlyCollapsedIds,
    totalDamageDealt,
  };
}
