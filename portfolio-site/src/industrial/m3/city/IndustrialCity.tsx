import { useEffect, useLayoutEffect, useMemo, useRef } from "react";
import {
  BoxGeometry, Color, ConeGeometry, CylinderGeometry, DoubleSide,
  InstancedMesh, Matrix4, MeshStandardMaterial, Object3D, OctahedronGeometry,
  SphereGeometry, TorusGeometry, Float32BufferAttribute, BufferGeometry,
  type Plane,
} from "three";
import { mergeGeometries } from "three/examples/jsm/utils/BufferGeometryUtils.js";
import { industrialSurface } from "@/components/lab/industrialTextures";
import { M3_ROAD_GRAPH } from "./roadGraph";
import { M3_PARCELS, type Parcel } from "./parcels";
import { buildCityMeshes, buildingGeometry } from "./geometry";
import { createDistrictSurfaceMaterials } from "./districtSurface";
import { M31_DISTRICT_DECOR } from "./districtDetails";
import type { CityBox } from "./cityLayout";

/**
 * M3.1-C industrial district environment-art module.
 * Background parcels & silos are merged per material palette into static batched
 * meshes (~100+ draw calls -> ~12 draw calls) with 100% preserved silhouettes,
 * UVs, textures, and shadows.
 */
const graph=M3_ROAD_GRAPH;
const parcels=M3_PARCELS;
const surfaces=createDistrictSurfaceMaterials();
const palette=["#b07f67","#c6b49b","#8f9c98","#ae967e","#b76f5c",
  "#b7a58c","#8f9184","#cbbba1","#879693","#bba28c"];
const roofMaterial=new MeshStandardMaterial({color:"#777f7d",
  roughness:.88,metalness:.14,side:DoubleSide});
const windowMaterial=new MeshStandardMaterial({color:"#ffffff",metalness:.12,roughness:.44});
const steelMaterial=new MeshStandardMaterial({color:"#ffffff",metalness:.23,roughness:.76});
const trimMaterial=new MeshStandardMaterial({color:"#ffffff",roughness:.93});
const utilMaterial=new MeshStandardMaterial({color:"#ffffff",metalness:.17,roughness:.80});
const yardMaterial=new MeshStandardMaterial({color:"#ffffff",roughness:1});
const leafMaterial=new MeshStandardMaterial({color:"#ffffff",roughness:.99,flatShading:true});
const hydrantMaterial=new MeshStandardMaterial({color:"#ffffff",roughness:.72,metalness:.32});
const signMaterial=new MeshStandardMaterial({color:"#ffffff",roughness:.62,metalness:.24});
const bollardMaterial=new MeshStandardMaterial({color:"#ffffff",roughness:.68,metalness:.42});
const poleMaterial=new MeshStandardMaterial({color:"#ffffff",roughness:.92,metalness:.10});
const barrierMaterial=new MeshStandardMaterial({color:"#ffffff",roughness:.58,metalness:.50});
const baseBox=new BoxGeometry(1,1,1);
const foliageShape=new OctahedronGeometry(1,1);

/** Normalize geometry to non-indexed {position, normal, uv} for safe BufferGeometryUtils merging. */
function normalizeForMerge(source: BufferGeometry, transform: Matrix4): BufferGeometry {
  const g = source.index ? source.toNonIndexed() : source.clone();
  g.applyMatrix4(transform);
  if (!g.attributes.normal) g.computeVertexNormals();
  const count = g.attributes.position.count;
  if (!g.attributes.uv) {
    g.setAttribute("uv", new Float32BufferAttribute(new Float32Array(count * 2), 2));
  }
  for (const name of Object.keys(g.attributes)) {
    if (name !== "position" && name !== "normal" && name !== "uv") {
      g.deleteAttribute(name);
    }
  }
  g.clearGroups();
  return g;
}

/** Extract a specific materialIndex range from an ExtrudeGeometry into an independent BufferGeometry. */
function sliceGeometryByMaterialIndex(source: BufferGeometry, targetMatIndex: number, transform: Matrix4): BufferGeometry | null {
  const nonIndexed = source.index ? source.toNonIndexed() : source;
  const groups = nonIndexed.groups.filter((gr) => gr.materialIndex === targetMatIndex && gr.count > 0);
  if (groups.length === 0) return null;
  const totalVerts = groups.reduce((acc, gr) => acc + gr.count, 0);
  const posSrc = nonIndexed.attributes.position.array as Float32Array;
  const normSrc = nonIndexed.attributes.normal.array as Float32Array;
  const uvSrc = nonIndexed.attributes.uv?.array as Float32Array | undefined;
  const pos = new Float32Array(totalVerts * 3);
  const norm = new Float32Array(totalVerts * 3);
  const uv = new Float32Array(totalVerts * 2);
  let cursor = 0;
  for (const gr of groups) {
    pos.set(posSrc.subarray(gr.start * 3, (gr.start + gr.count) * 3), cursor * 3);
    norm.set(normSrc.subarray(gr.start * 3, (gr.start + gr.count) * 3), cursor * 3);
    if (uvSrc) uv.set(uvSrc.subarray(gr.start * 2, (gr.start + gr.count) * 2), cursor * 2);
    cursor += gr.count;
  }
  const out = new BufferGeometry();
  out.setAttribute("position", new Float32BufferAttribute(pos, 3));
  out.setAttribute("normal", new Float32BufferAttribute(norm, 3));
  out.setAttribute("uv", new Float32BufferAttribute(uv, 2));
  out.applyMatrix4(transform);
  return out;
}

interface BatchedBuildings {
  wallBatches: Array<{ paletteIndex: number; geometry: BufferGeometry }>;
  roofBatch: BufferGeometry | null;
  steelBatch: BufferGeometry | null;
}

function buildBatchedDistrictBuildings(list: readonly Parcel[]): BatchedBuildings {
  const wallsByPalette: BufferGeometry[][] = palette.map(() => []);
  const roofs: BufferGeometry[] = [];
  const steels: BufferGeometry[] = [];

  const parcelObj = new Object3D();
  const localObj = new Object3D();
  const combined = new Matrix4();

  const pushTransformed = (
    target: BufferGeometry[],
    geom: BufferGeometry,
    px: number, py: number, pz: number,
    rx = 0, ry = 0, rz = 0,
    sx = 1, sy = 1, sz = 1,
  ) => {
    localObj.position.set(px, py, pz);
    localObj.rotation.set(rx, ry, rz);
    localObj.scale.set(sx, sy, sz);
    localObj.updateMatrix();
    combined.multiplyMatrices(parcelObj.matrix, localObj.matrix);
    target.push(normalizeForMerge(geom, combined));
    geom.dispose();
  };

  for (const parcel of list) {
    const idx = Math.max(0, palette.indexOf(parcel.color));
    const w = parcel.widthM, d = parcel.depthM, h = parcel.heightM;
    parcelObj.position.set(parcel.center[0], parcel.center[1], parcel.center[2]);
    parcelObj.rotation.set(0, parcel.yaw, 0);
    parcelObj.scale.set(1, 1, 1);
    parcelObj.updateMatrix();

    if (parcel.kind === "silo") {
      const r = Math.min(w, d);
      pushTransformed(wallsByPalette[idx], new CylinderGeometry(r * 0.43, r * 0.46, h, 16), 0, h * 0.5, 0);
      pushTransformed(roofs, new ConeGeometry(r * 0.46, 0.72, 16), 0, h + 0.35, 0);
      for (const t of [0.22, 0.54, 0.85]) {
        pushTransformed(steels, new TorusGeometry(r * 0.454, 0.07, 5, 16), 0, h * t, 0);
      }
      continue;
    }

    const extrude = buildingGeometry(parcel);
    const roofCap = sliceGeometryByMaterialIndex(extrude, 0, parcelObj.matrix);
    const wallSides = sliceGeometryByMaterialIndex(extrude, 1, parcelObj.matrix);
    extrude.dispose();
    if (roofCap) roofs.push(roofCap);
    if (wallSides) wallsByPalette[idx].push(wallSides);

    if (parcel.roof === "sawtooth") {
      for (let k = 0; k < 3; k++) {
        pushTransformed(roofs, new BoxGeometry(w * 0.32, 0.16, d * 0.96), -w * 0.31 + k * w * 0.31, h + 0.33, 0, 0, 0, -0.19);
      }
    } else if (parcel.roof === "gable") {
      pushTransformed(roofs, new BoxGeometry(w * 0.55, 0.14, d * 0.99), -w * 0.24, h + 0.29, 0, 0, 0, 0.14);
      pushTransformed(roofs, new BoxGeometry(w * 0.55, 0.14, d * 0.99), w * 0.24, h + 0.29, 0, 0, 0, -0.14);
    } else if (parcel.roof === "barrel") {
      pushTransformed(roofs, new SphereGeometry(1, 14, 7, 0, Math.PI * 2, 0, Math.PI / 2), 0, h + 0.28, 0, 0, 0, 0, w * 0.48, 0.53, d * 0.48);
    } else if (parcel.roof === "flat") {
      pushTransformed(roofs, new BoxGeometry(w * 0.97, 0.16, d * 0.97), 0, h + 0.09, 0);
    }
  }

  const wallBatches: Array<{ paletteIndex: number; geometry: BufferGeometry }> = [];
  wallsByPalette.forEach((geoms, paletteIndex) => {
    if (geoms.length === 0) return;
    const merged = mergeGeometries(geoms, false);
    geoms.forEach((g) => g.dispose());
    if (merged) {
      merged.computeBoundingSphere();
      wallBatches.push({ paletteIndex, geometry: merged });
    }
  });

  const roofBatch = roofs.length > 0 ? mergeGeometries(roofs, false) : null;
  roofs.forEach((g) => g.dispose());
  roofBatch?.computeBoundingSphere();

  const steelBatch = steels.length > 0 ? mergeGeometries(steels, false) : null;
  steels.forEach((g) => g.dispose());
  steelBatch?.computeBoundingSphere();

  return { wallBatches, roofBatch, steelBatch };
}

function Instances({items,material,geometry=baseBox}:{
  items:readonly CityBox[];material:MeshStandardMaterial;geometry?:BufferGeometry;
}){
  const ref=useRef<InstancedMesh>(null);
  useLayoutEffect(()=>{
    const mesh=ref.current;if(!mesh)return;
    const transform=new Object3D();
    const color=new Color();
    items.forEach((item,i)=>{
      transform.position.set(...item.position);
      transform.rotation.set(0,item.yaw??0,0);
      transform.scale.set(...item.scale);
      transform.updateMatrix();
      mesh.setMatrixAt(i,transform.matrix);
      mesh.setColorAt(i,color.set(item.color));
    });
    mesh.instanceMatrix.needsUpdate=true;
    if(mesh.instanceColor)mesh.instanceColor.needsUpdate=true;
    mesh.computeBoundingSphere();
  },[items]);
  if(items.length===0)return null;
  return <instancedMesh ref={ref} args={[geometry,material,items.length]}
    receiveShadow={false} castShadow={false} frustumCulled/>;
}

function Layer({geometry,material}:{
  geometry:BufferGeometry;material:MeshStandardMaterial;
}){
  return <mesh geometry={geometry} material={material} receiveShadow
    castShadow={false} frustumCulled={false}/>;
}

export function M3IndustrialCity({
  hideRoadSurfaces = false,
  roadClippingPlanes,
  onRoadStats,
}: {
  hideRoadSurfaces?: boolean;
  roadClippingPlanes?: Plane[];
  onRoadStats?: (stats: { totalTriangles: number; drawCalls: number }) => void;
} = {}){
  const meshes=useMemo(()=>buildCityMeshes(graph),[]);
  const materials=useMemo(()=>palette.map((color,i)=>new MeshStandardMaterial({
    color,map:industrialSurface(i%3===0?"brick":i%3===1?"concrete":"plaster"),
    roughness:.95,side:DoubleSide})),[]);
  const batchedBuildings=useMemo(()=>buildBatchedDistrictBuildings(parcels),[]);

  useEffect(()=>()=>{
    batchedBuildings.wallBatches.forEach((b)=>b.geometry.dispose());
    batchedBuildings.roofBatch?.dispose();
    batchedBuildings.steelBatch?.dispose();
  },[batchedBuildings]);

  useEffect(()=>{
    if(!onRoadStats)return;
    const roadGeoms=[
      meshes.gravel,
      meshes.shoulders!==meshes.gravel?meshes.shoulders:null,
      meshes.asphalt,meshes.gutters,
      meshes.sidewalks,meshes.curbs,meshes.iron,meshes.markings,
    ].filter((g): g is BufferGeometry => Boolean(g));
    const totalTriangles=roadGeoms.reduce((sum,g)=>
      sum+Math.floor((g.attributes.position?.count??0)/3),0);
    onRoadStats({totalTriangles,drawCalls:roadGeoms.length});
  },[meshes,onRoadStats]);

  // Isolated clipped material clones ONLY when split-view comparison is active;
  // default live materials remain completely untouched.
  const activeSurfaces=useMemo(()=>{
    if(!roadClippingPlanes||roadClippingPlanes.length===0)return surfaces;
    const clone=(m:MeshStandardMaterial)=>{
      const c=m.clone();
      c.clippingPlanes=roadClippingPlanes;
      c.clipShadows=false;
      c.needsUpdate=true;
      return c;
    };
    return {
      terrain:surfaces.terrain,
      aggregate:clone(surfaces.aggregate),
      asphalt:clone(surfaces.asphalt),
      gutter:clone(surfaces.gutter),
      concrete:clone(surfaces.concrete),
      curb:clone(surfaces.curb),
      iron:clone(surfaces.iron),
      markings:clone(surfaces.markings),
    };
  },[roadClippingPlanes]);

  useEffect(()=>{
    if(activeSurfaces===surfaces)return;
    return ()=>{
      activeSurfaces.aggregate.dispose();
      activeSurfaces.asphalt.dispose();
      activeSurfaces.gutter.dispose();
      activeSurfaces.concrete.dispose();
      activeSurfaces.curb.dispose();
      activeSurfaces.iron.dispose();
      activeSurfaces.markings.dispose();
    };
  },[activeSurfaces]);

  return <group name="M3.1-C Industrial District" dispose={null}>
    <Layer geometry={meshes.ground} material={activeSurfaces.terrain}/>
    {!hideRoadSurfaces && <>
      <Layer geometry={meshes.gravel} material={activeSurfaces.aggregate}/>
      {meshes.shoulders!==meshes.gravel && <Layer geometry={meshes.shoulders} material={activeSurfaces.aggregate}/>}
      <Layer geometry={meshes.asphalt} material={activeSurfaces.asphalt}/>
      {meshes.gutters && <Layer geometry={meshes.gutters} material={activeSurfaces.gutter}/>}
      <Layer geometry={meshes.sidewalks} material={activeSurfaces.concrete}/>
      <Layer geometry={meshes.curbs} material={activeSurfaces.curb}/>
      {meshes.iron && <Layer geometry={meshes.iron} material={activeSurfaces.iron}/>}
      <Layer geometry={meshes.markings} material={activeSurfaces.markings}/>
    </>}
    <group name="M3.1-C Batched Background Buildings">
      {batchedBuildings.wallBatches.map((batch)=>(
        <mesh key={batch.paletteIndex} geometry={batch.geometry} material={materials[batch.paletteIndex]} castShadow receiveShadow />
      ))}
      {batchedBuildings.roofBatch && (
        <mesh geometry={batchedBuildings.roofBatch} material={roofMaterial} receiveShadow />
      )}
      {batchedBuildings.steelBatch && (
        <mesh geometry={batchedBuildings.steelBatch} material={steelMaterial} />
      )}
    </group>
    <Instances items={M31_DISTRICT_DECOR.yard} material={yardMaterial}/>
    <Instances items={M31_DISTRICT_DECOR.windows} material={windowMaterial}/>
    <Instances items={M31_DISTRICT_DECOR.trim} material={trimMaterial}/>
    <Instances items={M31_DISTRICT_DECOR.metal} material={steelMaterial}/>
    <Instances items={M31_DISTRICT_DECOR.fixtures} material={utilMaterial}/>
    <Instances items={M31_DISTRICT_DECOR.utility} material={steelMaterial}/>
    <Instances items={M31_DISTRICT_DECOR.grates} material={steelMaterial}/>
    <Instances items={M31_DISTRICT_DECOR.hydrants} material={hydrantMaterial}/>
    <Instances items={M31_DISTRICT_DECOR.signs} material={signMaterial}/>
    <Instances items={M31_DISTRICT_DECOR.bollards} material={bollardMaterial}/>
    <Instances items={M31_DISTRICT_DECOR.utilityPoles} material={poleMaterial}/>
    <Instances items={M31_DISTRICT_DECOR.barriers} material={barrierMaterial}/>
    <Instances items={M31_DISTRICT_DECOR.vegetation}
      material={leafMaterial} geometry={foliageShape}/>
  </group>;
}
