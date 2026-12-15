import { useLayoutEffect, useMemo, useRef } from 'react';
import { RigidBody, CuboidCollider } from '@react-three/rapier';
import { BoxGeometry, CylinderGeometry, ConeGeometry, IcosahedronGeometry, TorusGeometry, BufferGeometry, Float32BufferAttribute, Color, Group, Object3D, InstancedMesh, MeshStandardMaterial } from 'three';
import type { BuildingPartSpec, EnvironmentLayout } from '../../../../lib/destruction';
import { architecturalTexture } from '../../assets/architecturalTextures';
import { planCivicArt, planCivicAccents, civicObstacleBoxes, type CivicPiece, type CivicPrimitive, type CivicQuality } from './art';

const civicObj = new Object3D();
const civicColor = new Color();

function geometry(shape:CivicPrimitive):BufferGeometry {
  if(shape==='cylinder')return new CylinderGeometry(.5,.5,1,16);
  if(shape==='cone')return new ConeGeometry(.5,1,12);
  if(shape==='sphere')return new IcosahedronGeometry(.5,1);
  if(shape==='torus'){const g=new TorusGeometry(.46,.04,6,24);g.rotateX(Math.PI/2);g.scale(1,12.5,1);return g;}
  if(shape==='roof'){
    const v=[[-.5,-.5,-.5],[.5,-.5,-.5],[.5,-.5,.5],[-.5,-.5,.5],[-.35,.5,0],[.35,.5,0]];
    const faces=[[0,4,5],[0,5,1],[3,2,5],[3,5,4],[0,3,4],[1,5,2],[0,1,2],[0,2,3]];
    const positions = faces.flatMap(f=>f.flatMap(i=>v[i]));
    // Author planar UVs so pitched terracotta roof tiles align smoothly along slopes
    const uvs: number[] = [];
    for (let i = 0; i < positions.length; i += 3) {
      const px = positions[i];
      const py = positions[i + 1];
      const pz = positions[i + 2];
      uvs.push(px + 0.5, (pz + 0.5) * 0.75 + (py + 0.5) * 0.5);
    }
    const g=new BufferGeometry();
    g.setAttribute('position',new Float32BufferAttribute(positions,3));
    g.setAttribute('uv',new Float32BufferAttribute(uvs,2));
    g.computeVertexNormals();
    return g;
  }
  return new BoxGeometry(1,1,1);
}

type CivicMaterialKind = 'masonry' | 'roof' | 'foliage' | 'emissive';

function materialKindFor(shape: CivicPrimitive, isEmissive: boolean): CivicMaterialKind {
  if (isEmissive) return 'emissive';
  if (shape === 'roof') return 'roof';
  if (shape === 'sphere' || shape === 'cone') return 'foliage';
  return 'masonry';
}

/** Spatially bounded instancing with shared unit geometries, textured architectural
 * materials (limestone ashlar, terracotta roof tiles, dappled foliage), and
 * capacity-pooled buffers so hero fracture updates never reallocate shaders
 * or geometries per strike. All resources dispose cleanly on unmount. */
function CivicBatches({pieces,shadow}:{pieces:readonly CivicPiece[];shadow:boolean}){
  const host=useRef<Group>(null);
  const poolRef=useRef<{
    geometries:Map<CivicPrimitive,BufferGeometry>;
    materials:Record<CivicMaterialKind,MeshStandardMaterial>;
    slots:Map<string,{mesh:InstancedMesh;capacity:number;emissive:boolean}>;
  }|null>(null);
  useLayoutEffect(()=>{
    const parent=host.current;if(!parent)return;
    const masonryMap = architecturalTexture('limestoneAshlar');
    const roofMap = architecturalTexture('terracottaTile');
    const foliageMap = architecturalTexture('foliageCanopy');
    const pool={
      geometries:new Map<CivicPrimitive,BufferGeometry>(),
      materials:{
        masonry:new MeshStandardMaterial({color:'#ffffff',roughness:.88,metalness:0,...(masonryMap?{map:masonryMap}:{})}),
        roof:new MeshStandardMaterial({color:'#ffffff',roughness:.84,metalness:.04,...(roofMap?{map:roofMap}:{})}),
        foliage:new MeshStandardMaterial({color:'#ffffff',roughness:.94,metalness:0,...(foliageMap?{map:foliageMap}:{})}),
        emissive:new MeshStandardMaterial({color:'#ffffff',roughness:.86,metalness:0,emissive:'#e5b66f',emissiveIntensity:.65}),
      },
      slots:new Map<string,{mesh:InstancedMesh;capacity:number;emissive:boolean}>(),
    };
    poolRef.current=pool;
    return ()=>{
      for(const {mesh} of pool.slots.values()){parent.remove(mesh);mesh.dispose();}
      pool.slots.clear();
      for(const g of pool.geometries.values())g.dispose();
      pool.geometries.clear();
      Object.values(pool.materials).forEach(m=>m.dispose());
      poolRef.current=null;
    };
  },[]);
  useLayoutEffect(()=>{
    const parent=host.current, pool=poolRef.current;if(!parent||!pool)return;
    const groups=new Map<string,CivicPiece[]>();
    for(const p of pieces){const key=`${p.shape}/${p.emissive?1:0}/${Math.floor(p.at[0]/18)}/${Math.floor(p.at[2]/18)}`;const g=groups.get(key)??[];g.push(p);groups.set(key,g);}
    for(const [key,slot] of pool.slots){
      if(!groups.has(key)){slot.mesh.count=0;slot.mesh.visible=false;}
    }
    for(const [key,group] of groups){
      const first=group[0], isEmissive=Boolean(first.emissive);
      const matKind=materialKindFor(first.shape,isEmissive);
      let slot=pool.slots.get(key);
      if(!slot||group.length>slot.capacity){
        if(slot){parent.remove(slot.mesh);slot.mesh.dispose();}
        let geom=pool.geometries.get(first.shape);
        if(!geom){geom=geometry(first.shape);pool.geometries.set(first.shape,geom);}
        const capacity=group.length;
        const mesh=new InstancedMesh(geom,pool.materials[matKind],capacity);
        mesh.receiveShadow=true;mesh.raycast=()=>{};
        parent.add(mesh);
        slot={mesh,capacity,emissive:isEmissive};
        pool.slots.set(key,slot);
      }
      const {mesh}=slot;
      mesh.castShadow=shadow&&!isEmissive;
      for(let i=0;i<group.length;i++){
        const p=group[i];
        civicObj.position.set(...p.at);civicObj.scale.set(...p.size);civicObj.rotation.set(0,p.yaw??0,0);civicObj.updateMatrix();
        mesh.setMatrixAt(i,civicObj.matrix);mesh.setColorAt(i,civicColor.set(p.color));
      }
      mesh.count=group.length;mesh.visible=true;
      mesh.instanceMatrix.needsUpdate=true;if(mesh.instanceColor)mesh.instanceColor.needsUpdate=true;
      mesh.computeBoundingSphere();
    }
  },[pieces,shadow]);
  return <group ref={host} name="civic-batches" dispose={null}/>;
}
export function CivicLandscapeKit({layout,quality}:{layout:EnvironmentLayout;quality:CivicQuality}){
  const pieces=useMemo(()=>planCivicArt(layout,quality),[layout,quality]);
  const obstacles=useMemo(()=>civicObstacleBoxes(layout),[layout]);
  return <><CivicBatches pieces={pieces} shadow={quality!=='low'}/><RigidBody type='fixed' colliders={false}>{obstacles.map(b=><CuboidCollider key={b.id} args={b.half} position={b.at} rotation={[0,b.yaw,0]}/>)}</RigidBody></>;
}
export function CivicHeroAccents({parts,fractures,revisions}:{parts:readonly BuildingPartSpec[];fractures:Readonly<Record<string,unknown>>;revisions:Readonly<Record<string,number>>}){
  const pieces=useMemo(()=>planCivicAccents(parts,fractures,revisions),[parts,fractures,revisions]);return <CivicBatches pieces={pieces} shadow={false}/>;
}
export function CivicLighting({darkMode,weatherIntensity,sun=1,indirect=1,practicalLights=0}:{darkMode:boolean;weatherIntensity:number;sun?:number;indirect?:number;practicalLights?:number}){
  const lampPositions:[number,number,number][]=[
    [4.6,3.4,7.4],
    [-4.8,3.6,8.2],
    [13.2,3.6,6.8],
    [4.6,3.5,-7.6],
  ];
  return <><ambientLight color={darkMode?'#b0becb':'#fff0db'} intensity={(darkMode?.18:.45)*indirect*weatherIntensity}/><hemisphereLight args={[darkMode?'#708597':'#e5edf2',darkMode?'#393d35':'#b6a38b',(darkMode?.45:.82)*indirect*weatherIntensity]}/><directionalLight castShadow position={[-24,36,25]} color={darkMode?'#b9cce8':'#ffe0b3'} intensity={(darkMode?.72:2.1)*sun*weatherIntensity} shadow-mapSize-width={2048} shadow-mapSize-height={2048} shadow-camera-left={-35} shadow-camera-right={35} shadow-camera-top={35} shadow-camera-bottom={-35} shadow-camera-near={2} shadow-camera-far={100} shadow-normalBias={.035} shadow-bias={-.00025}/><directionalLight position={[20,12,-20]} color='#c5d5d7' intensity={.3*indirect*weatherIntensity}/>{Array.from({length:Math.min(4,Math.max(0,practicalLights))},(_,index)=><pointLight key={index} position={lampPositions[index]} color={index===0?'#ffe0b0':'#ffc98c'} intensity={(index===0?2.0:1.05)*weatherIntensity} distance={index===0?12:9} decay={2}/>)}</>;
}
