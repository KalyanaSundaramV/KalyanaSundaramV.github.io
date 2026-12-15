import { useEffect, useLayoutEffect, useMemo, useRef } from "react";
import {
  BufferGeometry, Color, DoubleSide, Float32BufferAttribute, FrontSide, InstancedMesh,
  Object3D, type Texture,
} from "three";
import { envSurfaceTexture } from "@/components/lab/industrialTextures";
import type { BuildingPartSpec, EnvironmentLayout } from "@/lib/destruction";
import { RURAL, ruralUnit, type RuralQuality } from "./config";
import { RuralInstances, type RuralInstance } from "./RuralInstances";
import { planFarmDetails } from "./parcelDetails";
import { planRuralArt, type RuralCrop, type RuralRibbon,
  type RuralGroundDetail } from "./geometry";

function GeometryStrip({
  vertices,
  uvs,
  colors,
  color,
  shadows = false,
  texture,
  polygonOffsetFactor = 0,
}: {
  vertices: readonly number[];
  uvs?: readonly number[];
  colors?: readonly number[];
  color: string;
  shadows?: boolean;
  texture?: Texture | null;
  polygonOffsetFactor?: number;
}) {
  const geometry = useMemo(() => {
    const buffer = new BufferGeometry();
    buffer.setAttribute("position", new Float32BufferAttribute(vertices, 3));
    if (colors && colors.length === vertices.length) {
      buffer.setAttribute("color", new Float32BufferAttribute(colors, 3));
    }
    if (uvs && uvs.length === (vertices.length / 3) * 2) {
      buffer.setAttribute("uv", new Float32BufferAttribute(uvs, 2));
    } else {
      const fallbackUvs = new Float32Array((vertices.length / 3) * 2);
      for (let i = 0, j = 0; i < vertices.length; i += 3, j += 2) {
        fallbackUvs[j] = vertices[i] * 0.24;
        fallbackUvs[j + 1] = vertices[i + 2] * 0.24;
      }
      buffer.setAttribute("uv", new Float32BufferAttribute(fallbackUvs, 2));
    }
    buffer.computeVertexNormals();
    return buffer;
  }, [vertices, uvs, colors]);
  useEffect(() => () => geometry.dispose(), [geometry]);
  return (
    <mesh geometry={geometry} receiveShadow={shadows} raycast={() => {}}>
      <meshStandardMaterial
        color={colors ? "#ffffff" : color}
        map={texture}
        vertexColors={Boolean(colors)}
        roughness={0.98}
        side={FrontSide}
        polygonOffset={polygonOffsetFactor !== 0}
        polygonOffsetFactor={polygonOffsetFactor}
        polygonOffsetUnits={polygonOffsetFactor}
      />
    </mesh>
  );
}

function Track({ segment, texture }: { segment: RuralRibbon; texture: Texture | null }) {
  const offsetFactor = segment.kind === "rut" ? -4 : segment.kind === "track" ? -3 : -2;
  return (
    <GeometryStrip
      vertices={segment.vertices}
      uvs={segment.uvs}
      colors={segment.colors}
      color={segment.color}
      texture={segment.colors ? texture : undefined}
      polygonOffsetFactor={offsetFactor}
      shadows
    />
  );
}

/** Opaque, folded blade clusters with solid tapered stems/seed heads; no alpha cards. */
function cropGeometry(variant: RuralCrop["variant"]) {
  const vertices: number[] = [];
  const tri=(a:number[],b:number[],c:number[])=>vertices.push(...a,...b,...c);
  const count=variant==='sprout'?5:variant==='grain'?4:3;
  for(let i=0;i<count;i++){
    const angle=i*Math.PI*2/count, x=Math.cos(angle), z=Math.sin(angle), dx=-z*.045,dz=x*.045;
    const base=[x*.025,0,z*.025], mid=[x*.12,.40,z*.12], tip=[x*.24,.75,z*.24];
    const l=[mid[0]+dx,mid[1],mid[2]+dz],r=[mid[0]-dx,mid[1],mid[2]-dz],ridge=[mid[0],mid[1]+.025,mid[2]];
    tri(base,l,ridge);tri(base,ridge,r);tri(l,tip,ridge);tri(ridge,tip,r);
    if(variant==='grain'){
      const c=[x*.10,.58,z*.10], t=[x*.13,.85,z*.13], l2=[c[0]+dx,c[1]+.13,c[2]+dz],r2=[c[0]-dx,c[1]+.13,c[2]-dz];
      tri(c,l2,t);tri(c,t,r2);tri(c,r2,l2);tri(l2,r2,t);
    }
  }
  const g=new BufferGeometry();g.setAttribute('position',new Float32BufferAttribute(vertices,3));g.computeVertexNormals();return g;
}
function Crops({ variant, crops }: {variant:RuralCrop['variant'];crops:readonly RuralCrop[]}) {
  const mesh=useRef<InstancedMesh>(null);
  const geometry=useMemo(()=>cropGeometry(variant),[variant]);
  useEffect(()=>()=>geometry.dispose(),[geometry]);
  const color=variant==='grain'?RURAL.palette.grain:variant==='sprout'?RURAL.palette.sprout:RURAL.palette.straw;
  useLayoutEffect(()=>{
    if(!mesh.current)return;
    const dummy=new Object3D(),tint=new Color();
    crops.forEach((crop,index)=>{
      dummy.position.set(...crop.position);dummy.rotation.set(0,crop.yaw,0);
      dummy.scale.set(.85,crop.height/.85,.85);dummy.updateMatrix();mesh.current?.setMatrixAt(index,dummy.matrix);
      tint.set(color).multiplyScalar(.78+ruralUnit(RURAL.seed,`${crop.sourceFieldId}:${crop.position.join(',')}`)*.38);
      mesh.current?.setColorAt(index,tint);
    });
    mesh.current.instanceMatrix.needsUpdate=true;
    if(mesh.current.instanceColor)mesh.current.instanceColor.needsUpdate=true;
    mesh.current.computeBoundingSphere();
  },[crops,color]);
  if(!crops.length)return null;
  return <instancedMesh key={crops.length} ref={mesh} args={[undefined,undefined,crops.length]} geometry={geometry} raycast={()=>{}}>
    <meshStandardMaterial color="#ffffff" roughness={1} side={DoubleSide}/>
  </instancedMesh>;
}

/** Instanced low-poly shrubs and stone clusters; all are non-colliding. */
function TerrainDetails({ kind, items }: {
  kind: RuralGroundDetail["kind"]; items: readonly RuralGroundDetail[];
}) {
  const mesh = useRef<InstancedMesh>(null);
  useLayoutEffect(() => {
    if (!mesh.current) return;
    const dummy = new Object3D();
    items.forEach((detail, index) => {
      dummy.position.set(...detail.position);
      dummy.rotation.set(0, detail.yaw, 0);
      dummy.scale.set(...detail.scale);
      dummy.updateMatrix();
      mesh.current?.setMatrixAt(index, dummy.matrix);
    });
    mesh.current.instanceMatrix.needsUpdate = true;
    mesh.current.computeBoundingSphere();
  }, [items]);
  if (!items.length) return null;
  return (
    <instancedMesh ref={mesh} args={[undefined, undefined, items.length]}
      raycast={() => {}} count={items.length}>
      <icosahedronGeometry args={[0.7, 0]} />
      <meshStandardMaterial color={kind === "shrub" ?
        RURAL.palette.foliage : RURAL.palette.stone} roughness={1} />
    </instancedMesh>
  );
}

/**
 * Standalone Rural replacement visuals. Call ONLY for scene.id === "homestead".
 * The original layout remains authoritative for actors, obstacles and physics.
 * This kit never registers bodies, events, global materials or intervals.
 */
export function RuralLandscapeKit({
  layout,
  parts,
  seed = RURAL.seed,
  quality = "medium",
}: {
  layout: EnvironmentLayout;
  parts: readonly BuildingPartSpec[];
  seed?: number;
  quality?: RuralQuality;
}) {
  const gravel = useMemo(() => envSurfaceTexture("gravelTrack"), []);
  const art = useMemo(() => planRuralArt(layout, seed, quality, parts),
    [layout, seed, quality, parts]);
  const cropGroups = useMemo(() => ({
    batches: (['grain','sprout','straw'] as const)
      .map(variant=>({id:variant,variant,crops:art.crops.filter(c=>c.variant===variant)}))
      .filter(b=>b.crops.length),
  }), [art]);
  const detailGroups = useMemo(() => ({
    shrub: art.terrainDetails.filter(d => d.kind === "shrub"),
    stone: art.terrainDetails.filter(d => d.kind === "stone"),
  }), [art]);
  const farm = useMemo(()=>planFarmDetails(layout,parts,seed,quality),[layout,parts,seed,quality]);
  const fenceItems=useMemo(()=>{
    const items:RuralInstance[]=[];
    for(const fence of [...art.fences,...farm.fences]){
      const c=Math.cos(fence.rotation),s=Math.sin(fence.rotation);
      for(let i=0;i<fence.postCount;i++){
        const x=-fence.width/2+i*fence.width/Math.max(1,fence.postCount-1);
        items.push({position:[fence.position[0]+x*c,fence.height/2,fence.position[2]-x*s],scale:[.13,fence.height,.14],rotation:[0,fence.rotation,0],color:RURAL.palette.beam});
      }
      for(const level of [.32,.72])items.push({position:[fence.position[0],fence.height*level,fence.position[2]],scale:[fence.width,.095,.12],rotation:[0,fence.rotation,0],color:RURAL.palette.fence});
    }
    return items;
  },[art,farm]);
  return (
    <group name="W07-Rural-Visual-Kit">
      {art.plots.map(plot => (
        <GeometryStrip key={plot.id} vertices={plot.vertices}
          color={plot.color} texture={gravel} polygonOffsetFactor={-1} shadows />
      ))}
      {art.ribbons.map(segment => <Track key={segment.id} segment={segment} texture={gravel} />)}
      {cropGroups.batches.map(b=><Crops key={`${b.id}:${b.variant}`} variant={b.variant} crops={b.crops}/>)}
      <TerrainDetails kind="shrub" items={detailGroups.shrub} />
      <TerrainDetails kind="stone" items={detailGroups.stone} />
      <RuralInstances items={fenceItems} />
      <RuralInstances items={farm.boxes} shadows />
      <RuralInstances items={farm.cylinders} shape="cylinder" shadows />
      <RuralInstances items={farm.cones} shape="cone" shadows />
      <RuralInstances items={farm.shrubs} shape="sphere" />
    </group>
  );
}

/** Filtering helper for the deferred shared integration seam only. */
export function ruralLegacyVisualIds(
  layout: EnvironmentLayout,
): { surfaceIds: ReadonlySet<string>; propIds: ReadonlySet<string> } {
  return {
    surfaceIds: new Set(layout.surfaces.filter(s => s.kind === "path").map(s => s.id)),
    propIds: new Set(layout.props
      .filter(p => p.kind === "field" || p.kind === "fence" || p.kind === "mountain")
      .map(p => p.id)),
  };
}
