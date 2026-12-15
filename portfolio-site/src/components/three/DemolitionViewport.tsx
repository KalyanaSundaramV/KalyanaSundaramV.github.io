import { useCallback, useEffect, useRef, useState } from 'react';
import * as THREE from 'three';
import { OrbitControls } from 'three/addons/controls/OrbitControls.js';
import { RoomEnvironment } from 'three/addons/environments/RoomEnvironment.js';
import type {
  DemolitionToolId,
  SettlementBuildingPlan,
} from '../../utils/demolitionSim';
import { getToolSpec } from '../../utils/demolitionSim';

interface DemolitionViewportProps {
  buildings: SettlementBuildingPlan[];
  selectedTool: DemolitionToolId;
  seedKey: string;
  autoOrbit: boolean;
  onStrikeBuilding: (buildingId: string) => {
    affectedBuildingIds: string[];
    newlyCollapsedIds: string[];
  };
}

interface DebrisBody {
  mesh: THREE.Mesh;
  vx: number;
  vy: number;
  vz: number;
  rx: number;
  ry: number;
  rz: number;
  age: number;
  maxAge: number;
  halfHeight: number;
}

interface ShockwaveRing {
  mesh: THREE.Mesh;
  age: number;
  maxAge: number;
  maxScale: number;
}

interface BuildingVisualEntry {
  group: THREE.Group;
  rubbleGroup: THREE.Group;
  wallMeshes: THREE.Mesh[];
  weakPointRing?: THREE.Mesh;
  baseY: number;
  plan: SettlementBuildingPlan;
  hitMeshes: THREE.Mesh[];
  shakeTimer: number;
}

function buildProceduralStructure(
  plan: SettlementBuildingPlan,
  castShadow: boolean
): BuildingVisualEntry {
  const group = new THREE.Group();
  group.position.set(plan.x, 0.32, plan.z);
  group.rotation.y = plan.rotationY;

  const hitMeshes: THREE.Mesh[] = [];
  const wallMeshes: THREE.Mesh[] = [];

  const plinthMat = new THREE.MeshStandardMaterial({
    color: 0x94a3b8,
    roughness: 0.9,
    metalness: 0.06,
  });
  const wallMat = new THREE.MeshStandardMaterial({
    color: plan.wallColor,
    roughness: 0.78,
    metalness: 0.05,
  });
  const roofMat = new THREE.MeshStandardMaterial({
    color: plan.roofColor,
    roughness: 0.68,
    metalness: 0.14,
  });
  const trimMat = new THREE.MeshStandardMaterial({
    color: 0x475569,
    roughness: 0.55,
    metalness: 0.25,
  });
  const glassMat = new THREE.MeshStandardMaterial({
    color: 0x1e293b,
    roughness: 0.16,
    metalness: 0.65,
  });

  const registerPart = (mesh: THREE.Mesh, isWall = false) => {
    mesh.castShadow = castShadow;
    mesh.receiveShadow = true;
    mesh.userData.buildingId = plan.id;
    hitMeshes.push(mesh);
    if (isWall) {
      wallMeshes.push(mesh);
    }
    group.add(mesh);
  };

  // 1. Stone foundation plinth grounded cleanly at local y=0
  const plinthH = 0.34;
  const plinth = new THREE.Mesh(
    new THREE.BoxGeometry(plan.width + 0.26, plinthH, plan.depth + 0.26),
    plinthMat
  );
  plinth.position.y = plinthH * 0.5;
  registerPart(plinth);

  const bodyH = Math.max(1.5, plan.height - 1.15);

  if (plan.kind === 'lighthouse') {
    // Tapered cylindrical tower + observation balcony + brass lantern cupola
    const tower = new THREE.Mesh(
      new THREE.CylinderGeometry(plan.width * 0.34, plan.width * 0.46, bodyH, 14),
      wallMat
    );
    tower.position.y = plinthH + bodyH * 0.5;
    registerPart(tower, true);

    const band = new THREE.Mesh(
      new THREE.CylinderGeometry(plan.width * 0.4, plan.width * 0.42, 0.42, 14),
      roofMat
    );
    band.position.y = plinthH + bodyH * 0.58;
    registerPart(band);

    const gallery = new THREE.Mesh(
      new THREE.CylinderGeometry(plan.width * 0.46, plan.width * 0.42, 0.22, 14),
      trimMat
    );
    gallery.position.y = plinthH + bodyH + 0.11;
    registerPart(gallery);

    const lanternGlass = new THREE.Mesh(
      new THREE.CylinderGeometry(plan.width * 0.28, plan.width * 0.28, 0.65, 12),
      new THREE.MeshStandardMaterial({
        color: 0xfef08a,
        emissive: 0xf59e0b,
        emissiveIntensity: 0.45,
        roughness: 0.18,
        metalness: 0.2,
      })
    );
    lanternGlass.position.y = plinthH + bodyH + 0.55;
    registerPart(lanternGlass);

    const dome = new THREE.Mesh(
      new THREE.ConeGeometry(plan.width * 0.36, 0.72, 12),
      roofMat
    );
    dome.position.y = plinthH + bodyH + 1.2;
    registerPart(dome);
  } else {
    // Main masonry hull
    const body = new THREE.Mesh(
      new THREE.BoxGeometry(plan.width, bodyH, plan.depth),
      wallMat
    );
    body.position.y = plinthH + bodyH * 0.5;
    registerPart(body, true);

    // 4 Corner structural columns / quoins
    const colGeo = new THREE.BoxGeometry(0.24, bodyH + 0.04, 0.24);
    const sx = plan.width * 0.5 - 0.06;
    const sz = plan.depth * 0.5 - 0.06;
    for (const cx of [-sx, sx]) {
      for (const cz of [-sz, sz]) {
        const col = new THREE.Mesh(colGeo, trimMat);
        col.position.set(cx, plinthH + bodyH * 0.5, cz);
        registerPart(col);
      }
    }

    // Recessed window bays on front & back facades
    const cols = Math.max(2, Math.floor(plan.width / 1.1));
    const rows = bodyH > 2.4 ? 2 : 1;
    const winGeo = new THREE.BoxGeometry(0.42, 0.56, 0.08);
    for (let r = 0; r < rows; r++) {
      const wy = plinthH + (rows === 1 ? bodyH * 0.55 : 0.85 + r * 1.15);
      for (let c = 0; c < cols; c++) {
        const wx = -plan.width * 0.32 + (cols === 1 ? 0 : (c / (cols - 1)) * plan.width * 0.64);
        const frontWin = new THREE.Mesh(winGeo, glassMat);
        frontWin.position.set(wx, wy, plan.depth * 0.5 + 0.01);
        registerPart(frontWin);

        const backWin = new THREE.Mesh(winGeo, glassMat);
        backWin.position.set(wx, wy, -plan.depth * 0.5 - 0.01);
        registerPart(backWin);
      }
    }

    // Timber doorway / loading bay
    const doorW = plan.kind === 'warehouse' ? 1.15 : 0.56;
    const doorH = plan.kind === 'warehouse' ? 1.2 : 0.92;
    const door = new THREE.Mesh(
      new THREE.BoxGeometry(doorW, doorH, 0.1),
      trimMat
    );
    door.position.set(0, plinthH + doorH * 0.5, plan.depth * 0.5 + 0.02);
    registerPart(door);

    // Roof silhouette tailored by building kind
    if (plan.kind === 'warehouse') {
      // Sawtooth / pitched industrial roof + roof vents
      const roof = new THREE.Mesh(
        new THREE.BoxGeometry(plan.width + 0.24, 0.34, plan.depth + 0.24),
        roofMat
      );
      roof.position.y = plinthH + bodyH + 0.17;
      registerPart(roof);

      const clerestory = new THREE.Mesh(
        new THREE.BoxGeometry(plan.width * 0.65, 0.48, plan.depth * 0.5),
        roofMat
      );
      clerestory.position.y = plinthH + bodyH + 0.56;
      registerPart(clerestory);
    } else {
      // Steep beveled gable/hipped roof (4-sided pyramid stretched to match footprint)
      const roofH = plan.kind === 'mill' ? 1.35 : 1.05;
      const roof = new THREE.Mesh(
        new THREE.ConeGeometry(Math.max(plan.width, plan.depth) * 0.76, roofH, 4),
        roofMat
      );
      roof.rotation.y = Math.PI / 4;
      roof.scale.set(
        plan.width / Math.max(plan.width, plan.depth),
        1,
        plan.depth / Math.max(plan.width, plan.depth)
      );
      roof.position.y = plinthH + bodyH + roofH * 0.5 - 0.04;
      registerPart(roof);
    }

    // Chimney / rooftop detail
    const chimney = new THREE.Mesh(
      new THREE.BoxGeometry(0.38, 0.95, 0.38),
      new THREE.MeshStandardMaterial({ color: 0x64748b, roughness: 0.88, metalness: 0.08 })
    );
    chimney.position.set(plan.width * 0.24, plinthH + bodyH + 0.62, -plan.depth * 0.16);
    registerPart(chimney);
  }

  // Subtle structural weak-point collar ring (visible on weak-point structures)
  let weakPointRing: THREE.Mesh | undefined;
  if (plan.hasWeakPoint) {
    const ringMat = new THREE.MeshStandardMaterial({
      color: 0x2563eb,
      emissive: 0x1d4ed8,
      emissiveIntensity: 0.22,
      roughness: 0.35,
      metalness: 0.45,
    });
    const ring = new THREE.Mesh(
      new THREE.BoxGeometry(plan.width + 0.16, 0.12, plan.depth + 0.16),
      ringMat
    );
    ring.position.y = plinthH + bodyH * 0.44;
    ring.userData.buildingId = plan.id;
    hitMeshes.push(ring);
    group.add(ring);
    weakPointRing = ring;
  }

  // Pre-authored collapsed rubble mound (hidden until hp === 0)
  const rubbleGroup = new THREE.Group();
  rubbleGroup.position.set(plan.x, 0.32, plan.z);
  rubbleGroup.rotation.y = plan.rotationY;
  rubbleGroup.visible = plan.collapsed;

  const rubbleBase = new THREE.Mesh(
    new THREE.BoxGeometry(plan.width + 0.35, 0.26, plan.depth + 0.35),
    plinthMat
  );
  rubbleBase.position.y = 0.13;
  rubbleBase.receiveShadow = true;
  rubbleGroup.add(rubbleBase);

  const rubbleChunkMat = new THREE.MeshStandardMaterial({
    color: 0x64748b,
    roughness: 0.92,
    metalness: 0.05,
  });
  for (let i = 0; i < 8; i++) {
    const angle = (i / 8) * Math.PI * 2;
    const rad = 0.25 + (i % 3) * 0.36;
    const chunk = new THREE.Mesh(
      new THREE.DodecahedronGeometry(0.32 + (i % 3) * 0.14, 0),
      i % 2 === 0 ? rubbleChunkMat : roofMat
    );
    chunk.position.set(Math.cos(angle) * rad, 0.28 + (i % 2) * 0.18, Math.sin(angle) * rad);
    chunk.rotation.set(i * 0.7, i * 1.1, i * 0.4);
    chunk.scale.set(1.2, 0.65, 1.0);
    chunk.receiveShadow = true;
    rubbleGroup.add(chunk);
  }

  group.visible = !plan.collapsed;

  return {
    group,
    rubbleGroup,
    wallMeshes,
    weakPointRing,
    baseY: 0.32,
    plan,
    hitMeshes,
    shakeTimer: 0,
  };
}

export function DemolitionViewport({
  buildings,
  selectedTool,
  seedKey,
  autoOrbit,
  onStrikeBuilding,
}: DemolitionViewportProps) {
  const containerRef = useRef<HTMLDivElement | null>(null);
  const [webglError, setWebglError] = useState<string | null>(null);
  const [hoveredName, setHoveredName] = useState<string | null>(null);

  const selectedToolRef = useRef<DemolitionToolId>(selectedTool);
  selectedToolRef.current = selectedTool;

  const autoOrbitRef = useRef<boolean>(autoOrbit);
  autoOrbitRef.current = autoOrbit;

  const onStrikeRef = useRef(onStrikeBuilding);
  onStrikeRef.current = onStrikeBuilding;

  const buildingsRef = useRef(buildings);
  buildingsRef.current = buildings;

  const visualMapRef = useRef<Map<string, BuildingVisualEntry>>(new Map());
  const spawnBurstRef = useRef<
    ((buildingId: string, toolId: DemolitionToolId, collapsed: boolean) => void) | null
  >(null);
  const requestRenderRef = useRef<(() => void) | null>(null);

  // Sync React building HP/collapsed updates into existing Three.js scene objects
  useEffect(() => {
    const map = visualMapRef.current;
    for (const b of buildings) {
      const entry = map.get(b.id);
      if (!entry) continue;
      entry.plan = b;
      const ratio = b.maxHp > 0 ? b.hp / b.maxHp : 0;

      if (b.collapsed) {
        entry.group.visible = false;
        entry.rubbleGroup.visible = true;
      } else {
        entry.group.visible = true;
        entry.rubbleGroup.visible = false;
        // Subtle structural tilt & darkening as HP drops
        const damageFrac = 1 - ratio;
        entry.group.rotation.z = damageFrac > 0 ? Math.sin(b.hitCount * 1.9) * damageFrac * 0.08 : 0;
        entry.group.position.y = entry.baseY - damageFrac * 0.14;
        for (const wm of entry.wallMeshes) {
          const mat = wm.material as THREE.MeshStandardMaterial;
          const baseColor = new THREE.Color(b.wallColor);
          const charred = new THREE.Color(0x64748b);
          mat.color.copy(baseColor).lerp(charred, damageFrac * 0.55);
        }
      }
    }
    requestRenderRef.current?.();
  }, [buildings]);

  const resetCameraCallback = useCallback(() => {
    window.dispatchEvent(new CustomEvent('ksv-demo-reset-camera'));
  }, []);

  useEffect(() => {
    const container = containerRef.current;
    if (!container) return;

    let renderer: THREE.WebGLRenderer;
    try {
      renderer = new THREE.WebGLRenderer({
        antialias: true,
        powerPreference: 'high-performance',
      });
    } catch {
      setWebglError('WebGL is unavailable in this browser context.');
      return;
    }

    const gl = renderer.getContext();
    const debugExt = gl.getExtension('WEBGL_debug_renderer_info');
    const rendererInfo = debugExt
      ? String(gl.getParameter(debugExt.UNMASKED_RENDERER_WEBGL))
      : String(gl.getParameter(gl.RENDERER));
    const isSoftwareGl = /SwiftShader|llvmpipe|Software|ANGLE.*SwiftShader/i.test(rendererInfo);

    renderer.setPixelRatio(isSoftwareGl ? 1 : Math.min(window.devicePixelRatio || 1, 2));
    renderer.setSize(container.clientWidth, container.clientHeight);
    renderer.toneMapping = THREE.ACESFilmicToneMapping;
    renderer.toneMappingExposure = 1.05;
    renderer.outputColorSpace = THREE.SRGBColorSpace;
    renderer.shadowMap.enabled = !isSoftwareGl;
    if (!isSoftwareGl) {
      renderer.shadowMap.type = THREE.PCFSoftShadowMap;
    }

    container.innerHTML = '';
    container.appendChild(renderer.domElement);
    renderer.domElement.style.display = 'block';
    renderer.domElement.style.width = '100%';
    renderer.domElement.style.height = '100%';

    const scene = new THREE.Scene();
    scene.background = new THREE.Color(0xdbe6f2);
    scene.fog = new THREE.Fog(0xdbe6f2, 34, 92);

    // PBR Environment Lighting via RoomEnvironment
    const pmrem = new THREE.PMREMGenerator(renderer);
    const envTarget = pmrem.fromScene(new RoomEnvironment(), 0.04);
    scene.environment = envTarget.texture;
    pmrem.dispose();

    // Camera & OrbitControls
    const camera = new THREE.PerspectiveCamera(
      42,
      Math.max(1, container.clientWidth) / Math.max(1, container.clientHeight),
      0.2,
      140
    );
    const defaultCamPos = new THREE.Vector3(16.5, 13.8, 18.2);
    const defaultTarget = new THREE.Vector3(0.4, 1.1, 0.2);
    camera.position.copy(defaultCamPos);

    const controls = new OrbitControls(camera, renderer.domElement);
    controls.target.copy(defaultTarget);
    controls.enableDamping = !isSoftwareGl;
    controls.dampingFactor = 0.07;
    controls.maxPolarAngle = Math.PI * 0.44;
    controls.minPolarAngle = 0.25;
    controls.minDistance = 12;
    controls.maxDistance = 38;
    controls.update();

    // Warm/cool 3-point daylight rig
    const hemiLight = new THREE.HemisphereLight(0xeef6ff, 0x94a3b8, 0.9);
    scene.add(hemiLight);

    const sunLight = new THREE.DirectionalLight(0xfff4e0, 1.85);
    sunLight.position.set(18, 28, 16);
    if (!isSoftwareGl) {
      sunLight.castShadow = true;
      sunLight.shadow.mapSize.set(1024, 1024);
      sunLight.shadow.camera.near = 4;
      sunLight.shadow.camera.far = 70;
      const d = 18;
      sunLight.shadow.camera.left = -d;
      sunLight.shadow.camera.right = d;
      sunLight.shadow.camera.top = d;
      sunLight.shadow.camera.bottom = -d;
      sunLight.shadow.bias = -0.0005;
      sunLight.shadow.normalBias = 0.03;
    }
    scene.add(sunLight);

    const rimLight = new THREE.DirectionalLight(0x93c5fd, 0.65);
    rimLight.position.set(-16, 12, -14);
    scene.add(rimLight);

    // ========================
    // PROCEDURAL COASTAL TERRAIN & PERIMETER WORLD
    // ========================
    const worldGroup = new THREE.Group();
    scene.add(worldGroup);

    // Wide surrounding sea extending into horizon fog (no floating cut-off edges)
    const seaMat = new THREE.MeshStandardMaterial({
      color: 0x60a5fa,
      roughness: 0.22,
      metalness: 0.35,
    });
    const sea = new THREE.Mesh(new THREE.PlaneGeometry(180, 180), seaMat);
    sea.rotation.x = -Math.PI / 2;
    sea.position.y = -0.35;
    sea.receiveShadow = true;
    worldGroup.add(sea);

    // West & East island banks separated by a clean river channel at x ∈ [-1.6, 1.6]
    const grassMat = new THREE.MeshStandardMaterial({
      color: 0xb7d1b0,
      roughness: 0.88,
      metalness: 0.02,
    });
    const stoneWallMat = new THREE.MeshStandardMaterial({
      color: 0x94a3b8,
      roughness: 0.86,
      metalness: 0.08,
    });

    const westBank = new THREE.Mesh(new THREE.BoxGeometry(10.8, 0.9, 17.5), grassMat);
    westBank.position.set(-7.1, -0.13, 0);
    westBank.receiveShadow = true;
    worldGroup.add(westBank);

    const eastBank = new THREE.Mesh(new THREE.BoxGeometry(11.4, 0.9, 17.5), grassMat);
    eastBank.position.set(7.4, -0.13, 0);
    eastBank.receiveShadow = true;
    worldGroup.add(eastBank);

    // Stone harbor seawalls lining the riverbanks
    const westQuay = new THREE.Mesh(new THREE.BoxGeometry(0.45, 0.98, 17.6), stoneWallMat);
    westQuay.position.set(-1.65, -0.12, 0);
    worldGroup.add(westQuay);

    const eastQuay = new THREE.Mesh(new THREE.BoxGeometry(0.45, 0.98, 17.6), stoneWallMat);
    eastQuay.position.set(1.65, -0.12, 0);
    worldGroup.add(eastQuay);

    // Paved spline road & stone arch bridge crossing the river
    const roadMat = new THREE.MeshStandardMaterial({
      color: 0xcbd5e1,
      roughness: 0.84,
      metalness: 0.04,
    });
    const mainRoad = new THREE.Mesh(new THREE.BoxGeometry(24.2, 0.08, 2.2), roadMat);
    mainRoad.position.set(0, 0.34, 0);
    mainRoad.receiveShadow = true;
    worldGroup.add(mainRoad);

    const bridgeDeck = new THREE.Mesh(new THREE.BoxGeometry(4.2, 0.24, 2.55), stoneWallMat);
    bridgeDeck.position.set(0, 0.34, 0);
    bridgeDeck.castShadow = !isSoftwareGl;
    bridgeDeck.receiveShadow = true;
    worldGroup.add(bridgeDeck);

    for (const pz of [-1.18, 1.18]) {
      const parapet = new THREE.Mesh(new THREE.BoxGeometry(4.2, 0.36, 0.16), stoneWallMat);
      parapet.position.set(0, 0.56, pz);
      parapet.castShadow = !isSoftwareGl;
      worldGroup.add(parapet);
    }

    // Distant perimeter headland silhouettes so the horizon feels grounded
    const headlandMat = new THREE.MeshStandardMaterial({
      color: 0x9fb5c9,
      roughness: 0.92,
      metalness: 0.02,
    });
    const headlandSpecs = [
      [-34, 2.2, -32, 24, 5.5, 16],
      [36, 2.0, -34, 26, 5.2, 18],
      [-38, 1.6, 26, 20, 4.0, 14],
      [38, 1.8, 28, 22, 4.4, 15],
    ];
    for (const [hx, hy, hz, hw, hh, hd] of headlandSpecs) {
      const hill = new THREE.Mesh(new THREE.DodecahedronGeometry(1, 1), headlandMat);
      hill.position.set(hx, hy - 1.5, hz);
      hill.scale.set(hw * 0.5, hh * 0.5, hd * 0.5);
      worldGroup.add(hill);
    }

    // Instanced stylized coastal cypress trees placed clear of roads & buildings
    const treePositions: [number, number][] = [
      [-10.8, -6.8],
      [-11.2, -2.5],
      [-10.4, 3.2],
      [-9.8, 7.1],
      [-3.1, -6.9],
      [-2.8, 7.2],
      [2.9, -7.1],
      [3.1, 7.2],
      [10.9, -6.6],
      [11.4, -2.1],
      [11.1, 3.6],
      [10.2, 7.0],
      [-9.2, -7.2],
      [9.4, -7.0],
    ];
    const trunkGeo = new THREE.CylinderGeometry(0.1, 0.14, 0.7, 6);
    const trunkMat = new THREE.MeshStandardMaterial({ color: 0x78553a, roughness: 0.9 });
    const canopyGeo = new THREE.ConeGeometry(0.55, 1.65, 7);
    const canopyMat = new THREE.MeshStandardMaterial({ color: 0xffffff, roughness: 0.8 });

    const trunks = new THREE.InstancedMesh(trunkGeo, trunkMat, treePositions.length);
    const canopies = new THREE.InstancedMesh(canopyGeo, canopyMat, treePositions.length);
    const dummy = new THREE.Object3D();
    const treeTints = [0x4d7c59, 0x3f6e4c, 0x5c8c64, 0x477754];

    treePositions.forEach(([tx, tz], i) => {
      const s = 0.85 + ((i * 37) % 10) * 0.04;
      dummy.position.set(tx, 0.32 + 0.35 * s, tz);
      dummy.scale.set(s, s, s);
      dummy.rotation.set(0, i * 0.8, 0);
      dummy.updateMatrix();
      trunks.setMatrixAt(i, dummy.matrix);

      dummy.position.set(tx, 0.32 + 1.28 * s, tz);
      dummy.updateMatrix();
      canopies.setMatrixAt(i, dummy.matrix);
      canopies.setColorAt(i, new THREE.Color(treeTints[i % treeTints.length]));
    });
    trunks.instanceMatrix.needsUpdate = true;
    canopies.instanceMatrix.needsUpdate = true;
    if (canopies.instanceColor) canopies.instanceColor.needsUpdate = true;
    worldGroup.add(trunks);
    worldGroup.add(canopies);

    // ========================
    // PROCEDURAL COMPOSITE BUILDINGS
    // ========================
    const interactables: THREE.Mesh[] = [];
    const visualMap = new Map<string, BuildingVisualEntry>();
    for (const plan of buildingsRef.current) {
      const entry = buildProceduralStructure(plan, !isSoftwareGl);
      scene.add(entry.group);
      scene.add(entry.rubbleGroup);
      visualMap.set(plan.id, entry);
      interactables.push(...entry.hitMeshes);
    }
    visualMapRef.current = visualMap;

    // Hover highlight ring on terrain
    const hoverRing = new THREE.Mesh(
      new THREE.RingGeometry(1.4, 1.75, 28),
      new THREE.MeshBasicMaterial({
        color: 0x2563eb,
        side: THREE.DoubleSide,
        transparent: true,
        opacity: 0.72,
      })
    );
    hoverRing.rotation.x = -Math.PI / 2;
    hoverRing.position.y = 0.38;
    hoverRing.visible = false;
    scene.add(hoverRing);

    // Dynamic physics debris & shockwaves
    const debrisList: DebrisBody[] = [];
    const shockwaves: ShockwaveRing[] = [];
    const debrisGeos = [
      new THREE.BoxGeometry(0.36, 0.28, 0.32),
      new THREE.DodecahedronGeometry(0.24, 0),
    ];

    let shakeIntensity = 0;

    // On-demand + paced animation loop (strictly Software-WebGL safe)
    let disposed = false;
    let framePending = false;
    let continuousActive = false;
    let lastTime = performance.now();

    const afterDraw = (cb: () => void) => {
      if (isSoftwareGl) {
        requestAnimationFrame(() => {
          if (!disposed) setTimeout(cb, 0);
        });
      } else {
        requestAnimationFrame(cb);
      }
    };

    const renderFrame = () => {
      if (disposed) return;
      renderer.render(scene, camera);
    };

    const stepSimulation = () => {
      framePending = false;
      if (disposed) return;

      const now = performance.now();
      const dt = Math.min(0.05, Math.max(0.008, (now - lastTime) / 1000));
      lastTime = now;

      let needsMoreFrames = false;

      if (autoOrbitRef.current && !isSoftwareGl) {
        controls.autoRotate = true;
        controls.autoRotateSpeed = 0.85;
        controls.update();
        needsMoreFrames = true;
      } else {
        controls.autoRotate = false;
        if (controls.enableDamping) {
          controls.update();
        }
      }

      // Micro camera shake decay
      if (shakeIntensity > 0.005) {
        const ox = (Math.random() - 0.5) * shakeIntensity;
        const oy = (Math.random() - 0.5) * shakeIntensity * 0.6;
        camera.position.x += ox;
        camera.position.y += oy;
        shakeIntensity *= 0.82;
        needsMoreFrames = true;
      } else {
        shakeIntensity = 0;
      }

      // Building impact recoil timers
      for (const entry of visualMap.values()) {
        if (entry.shakeTimer > 0) {
          entry.shakeTimer = Math.max(0, entry.shakeTimer - dt);
          if (entry.group.visible) {
            const jiggle = Math.sin(entry.shakeTimer * 48) * entry.shakeTimer * 0.35;
            entry.group.position.x = entry.plan.x + jiggle;
          }
          needsMoreFrames = true;
        } else if (entry.group.position.x !== entry.plan.x) {
          entry.group.position.x = entry.plan.x;
        }
      }

      // Step debris physics chunks (gravity + ground bounce + settle)
      for (let i = debrisList.length - 1; i >= 0; i--) {
        const d = debrisList[i];
        d.age += dt;
        d.vy -= 18.5 * dt;
        d.mesh.position.x += d.vx * dt;
        d.mesh.position.y += d.vy * dt;
        d.mesh.position.z += d.vz * dt;
        d.mesh.rotation.x += d.rx * dt;
        d.mesh.rotation.y += d.ry * dt;
        d.mesh.rotation.z += d.rz * dt;

        const floorY = 0.34 + d.halfHeight;
        if (d.mesh.position.y < floorY) {
          d.mesh.position.y = floorY;
          d.vy = Math.abs(d.vy) * 0.32;
          d.vx *= 0.68;
          d.vz *= 0.68;
          d.rx *= 0.6;
          d.ry *= 0.6;
          d.rz *= 0.6;
        }

        if (d.age > d.maxAge - 0.6) {
          const fade = Math.max(0.01, (d.maxAge - d.age) / 0.6);
          d.mesh.scale.setScalar(fade);
        }

        if (d.age >= d.maxAge) {
          scene.remove(d.mesh);
          (d.mesh.material as THREE.Material).dispose();
          debrisList.splice(i, 1);
        } else {
          needsMoreFrames = true;
        }
      }

      // Step expanding shockwave rings
      for (let i = shockwaves.length - 1; i >= 0; i--) {
        const sw = shockwaves[i];
        sw.age += dt;
        const t = Math.min(1, sw.age / sw.maxAge);
        const s = 0.5 + t * sw.maxScale;
        sw.mesh.scale.set(s, s, 1);
        const mat = sw.mesh.material as THREE.MeshBasicMaterial;
        mat.opacity = (1 - t) * 0.7;
        if (sw.age >= sw.maxAge) {
          scene.remove(sw.mesh);
          sw.mesh.geometry.dispose();
          mat.dispose();
          shockwaves.splice(i, 1);
        } else {
          needsMoreFrames = true;
        }
      }

      renderFrame();

      continuousActive = needsMoreFrames;
      if (needsMoreFrames) {
        framePending = true;
        afterDraw(stepSimulation);
      }
    };

    const requestRender = () => {
      if (disposed || framePending) return;
      framePending = true;
      lastTime = performance.now();
      afterDraw(stepSimulation);
    };
    requestRenderRef.current = requestRender;

    const spawnBurst = (buildingId: string, toolId: DemolitionToolId, collapsed: boolean) => {
      const entry = visualMap.get(buildingId);
      if (!entry) return;
      const spec = getToolSpec(toolId);
      const count = isSoftwareGl ? Math.min(10, spec.debrisCount) : spec.debrisCount + (collapsed ? 10 : 0);

      entry.shakeTimer = 0.28;
      shakeIntensity = Math.min(0.45, toolId === 'explosive-charge' ? 0.36 : 0.18);

      const cx = entry.plan.x;
      const cy = Math.min(2.6, entry.plan.height * 0.55);
      const cz = entry.plan.z;

      for (let i = 0; i < count; i++) {
        const mat = new THREE.MeshStandardMaterial({
          color: i % 3 === 0 ? entry.plan.roofColor : entry.plan.wallColor,
          roughness: 0.85,
          metalness: 0.08,
        });
        const mesh = new THREE.Mesh(debrisGeos[i % debrisGeos.length], mat);
        mesh.position.set(
          cx + (Math.random() - 0.5) * entry.plan.width * 0.7,
          cy + (Math.random() - 0.3) * 1.4,
          cz + (Math.random() - 0.5) * entry.plan.depth * 0.7
        );
        const angle = Math.random() * Math.PI * 2;
        const speed = (toolId === 'explosive-charge' ? 5.8 : 3.6) * (0.45 + Math.random() * 0.85);
        scene.add(mesh);
        debrisList.push({
          mesh,
          vx: Math.cos(angle) * speed,
          vy: 3.2 + Math.random() * 5.2,
          vz: Math.sin(angle) * speed,
          rx: (Math.random() - 0.5) * 9,
          ry: (Math.random() - 0.5) * 9,
          rz: (Math.random() - 0.5) * 9,
          age: 0,
          maxAge: 1.8 + Math.random() * 0.9,
          halfHeight: 0.16,
        });
      }

      // Ground shockwave ring
      const ringColor =
        toolId === 'explosive-charge'
          ? 0xf59e0b
          : toolId === 'precision-cutter'
            ? 0x2563eb
            : 0x64748b;
      const ringMesh = new THREE.Mesh(
        new THREE.RingGeometry(0.6, 0.92, 24),
        new THREE.MeshBasicMaterial({
          color: ringColor,
          side: THREE.DoubleSide,
          transparent: true,
          opacity: 0.75,
        })
      );
      ringMesh.rotation.x = -Math.PI / 2;
      ringMesh.position.set(cx, 0.4, cz);
      scene.add(ringMesh);
      shockwaves.push({
        mesh: ringMesh,
        age: 0,
        maxAge: 0.48,
        maxScale: toolId === 'explosive-charge' ? 6.4 : 3.2,
      });

      requestRender();
    };
    spawnBurstRef.current = spawnBurst;

    // Pointer raycasting (with drag threshold so orbiting never accidentally strikes)
    const raycaster = new THREE.Raycaster();
    const pointerNdc = new THREE.Vector2();
    let downX = 0;
    let downY = 0;
    let lastHoverCheck = 0;

    const getHitBuildingId = (clientX: number, clientY: number): string | null => {
      const rect = renderer.domElement.getBoundingClientRect();
      if (rect.width === 0 || rect.height === 0) return null;
      pointerNdc.x = ((clientX - rect.left) / rect.width) * 2 - 1;
      pointerNdc.y = -((clientY - rect.top) / rect.height) * 2 + 1;
      raycaster.setFromCamera(pointerNdc, camera);
      const visibleHits = interactables.filter((m) => m.parent?.visible);
      const hits = raycaster.intersectObjects(visibleHits, false);
      if (hits.length === 0) return null;
      return (hits[0].object.userData.buildingId as string) ?? null;
    };

    const onPointerDown = (e: PointerEvent) => {
      downX = e.clientX;
      downY = e.clientY;
    };

    const onPointerUp = (e: PointerEvent) => {
      const moveDist = Math.hypot(e.clientX - downX, e.clientY - downY);
      if (moveDist > 6) return;
      const hitId = getHitBuildingId(e.clientX, e.clientY);
      if (!hitId) return;
      const toolId = selectedToolRef.current;
      const result = onStrikeRef.current(hitId);
      for (const affectedId of result.affectedBuildingIds) {
        spawnBurst(affectedId, toolId, result.newlyCollapsedIds.includes(affectedId));
      }
    };

    const onPointerMove = (e: PointerEvent) => {
      const now = performance.now();
      if (now - lastHoverCheck < 50) return;
      lastHoverCheck = now;
      const hitId = getHitBuildingId(e.clientX, e.clientY);
      if (hitId) {
        const entry = visualMap.get(hitId);
        if (entry && entry.group.visible) {
          hoverRing.visible = true;
          hoverRing.position.set(entry.plan.x, 0.38, entry.plan.z);
          const s = Math.max(entry.plan.width, entry.plan.depth) * 0.45;
          hoverRing.scale.set(s, s, 1);
          renderer.domElement.style.cursor = 'crosshair';
          setHoveredName(`${entry.plan.name} · ${entry.plan.hp}/${entry.plan.maxHp} HP`);
          if (!continuousActive) requestRender();
          return;
        }
      }
      if (hoverRing.visible) {
        hoverRing.visible = false;
        renderer.domElement.style.cursor = 'grab';
        setHoveredName(null);
        if (!continuousActive) requestRender();
      }
    };

    const onControlsChange = () => {
      if (!continuousActive) requestRender();
    };
    controls.addEventListener('change', onControlsChange);

    const onResetCam = () => {
      camera.position.copy(defaultCamPos);
      controls.target.copy(defaultTarget);
      controls.update();
      requestRender();
    };
    window.addEventListener('ksv-demo-reset-camera', onResetCam);

    const onContextLost = (e: Event) => {
      e.preventDefault();
      setWebglError('WebGL context lost. Reload or reset the viewport to resume.');
    };
    renderer.domElement.addEventListener('webglcontextlost', onContextLost);
    renderer.domElement.addEventListener('pointerdown', onPointerDown);
    renderer.domElement.addEventListener('pointerup', onPointerUp);
    renderer.domElement.addEventListener('pointermove', onPointerMove);

    const resizeObserver = new ResizeObserver(() => {
      if (!container || disposed) return;
      const w = Math.max(1, container.clientWidth);
      const h = Math.max(1, container.clientHeight);
      camera.aspect = w / h;
      camera.updateProjectionMatrix();
      renderer.setSize(w, h);
      requestRender();
    });
    resizeObserver.observe(container);

    // Initial render
    renderFrame();
    if (autoOrbitRef.current && !isSoftwareGl) {
      requestRender();
    }

    return () => {
      disposed = true;
      resizeObserver.disconnect();
      window.removeEventListener('ksv-demo-reset-camera', onResetCam);
      controls.removeEventListener('change', onControlsChange);
      controls.dispose();
      renderer.domElement.removeEventListener('webglcontextlost', onContextLost);
      renderer.domElement.removeEventListener('pointerdown', onPointerDown);
      renderer.domElement.removeEventListener('pointerup', onPointerUp);
      renderer.domElement.removeEventListener('pointermove', onPointerMove);

      scene.traverse((obj) => {
        if ((obj as THREE.Mesh).isMesh) {
          const m = obj as THREE.Mesh;
          m.geometry?.dispose();
          if (Array.isArray(m.material)) {
            m.material.forEach((mat) => mat.dispose());
          } else {
            m.material?.dispose();
          }
        }
      });
      debrisGeos.forEach((g) => g.dispose());
      envTarget.dispose();
      renderer.dispose();
    };
  }, [seedKey]);

  // Trigger render loop when autoOrbit toggles
  useEffect(() => {
    requestRenderRef.current?.();
  }, [autoOrbit]);

  if (webglError) {
    return (
      <div className="flex h-full w-full flex-col items-center justify-center rounded-xl bg-[#E3E9F1] p-8 text-center">
        <p className="font-display text-lg font-bold text-[#0F172A]">3D WebGL Viewport Paused</p>
        <p className="mt-2 max-w-md text-xs text-[#475569]">{webglError}</p>
      </div>
    );
  }

  return (
    <div className="relative h-full w-full select-none">
      <div
        ref={containerRef}
        data-testid="demolition-3d-canvas"
        aria-label="Interactive 3D procedural coastal settlement demolition sandbox"
        className="h-full w-full cursor-grab active:cursor-grabbing"
      />

      {/* Quiet top-left target inspection readout (solid opaque surface — zero backdrop-filter over WebGL) */}
      <div className="pointer-events-none absolute top-3 left-3 flex flex-wrap items-center gap-2">
        <div className="rounded-lg border border-[#CBD5E1] bg-[#F4F7FB] px-3 py-1.5 text-[11px] font-medium text-[#0F172A] shadow-sm">
          {hoveredName ? (
            <span className="font-mono tabular-nums">{hoveredName}</span>
          ) : (
            <span>Click any structure to fracture · Drag to orbit</span>
          )}
        </div>
      </div>

      {/* Quiet top-right reset camera button */}
      <button
        type="button"
        onClick={resetCameraCallback}
        className="neo-button absolute top-3 right-3 rounded-lg px-2.5 py-1.5 text-[11px] font-semibold text-[#0F172A]"
      >
        Reset View
      </button>
    </div>
  );
}
