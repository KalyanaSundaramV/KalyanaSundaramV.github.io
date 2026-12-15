import { RigidBody, CuboidCollider } from "@react-three/rapier";
import { useLayoutEffect, useRef } from 'react';
import { BoxGeometry, Color, InstancedMesh, LOD, Matrix4, MeshStandardMaterial, Quaternion, Vector3, Group } from 'three';
import type { BuildingPartSpec, EnvironmentLayout } from '../../../../lib/destruction';
import { architecturalTexture } from '../../assets/architecturalTextures';
import { metroHeroAccents, type MetroBox } from './hero';
import { metroBuildingBoxes, metroStreetBoxes } from './district';
import { METRO_ART } from './config';

const roles:MetroBox['role'][]=['mass','trim','glazing','light','facade'];

function createMetroMaterials(): Record<MetroBox['role'], MeshStandardMaterial> {
  const claddingMap = architecturalTexture('concreteCladding');
  const metalMap = architecturalTexture('brushedMetal');
  const glassMap = architecturalTexture('curtainGlass');
  const facadeMap = architecturalTexture('commercialFacade');
  return {
    mass: new MeshStandardMaterial({ roughness: 0.86, ...(claddingMap ? { map: claddingMap } : {}) }),
    trim: new MeshStandardMaterial({ roughness: 0.56, metalness: 0.22, ...(metalMap ? { map: metalMap } : {}) }),
    glazing: new MeshStandardMaterial({ roughness: 0.30, metalness: 0.24, ...(glassMap ? { map: glassMap } : {}) }),
    light: new MeshStandardMaterial({ roughness: 0.62, emissive: '#c4985e', emissiveIntensity: 0.30 }),
    facade: new MeshStandardMaterial({ roughness: 0.38, metalness: 0.18, ...(facadeMap ? { map: facadeMap } : {}) }),
  };
}

function createKit(){
  const geometry=new BoxGeometry(1,1,1);
  const materials=createMetroMaterials();
  const matrix=new Matrix4(), q=new Quaternion(), pos=new Vector3(), scale=new Vector3(), up=new Vector3(0,1,0), color=new Color();
  const meshes:InstancedMesh[]=[];
  function batch(boxes:readonly MetroBox[], shadows:boolean){
    const root=new Group();
    for(const role of roles){
      const data=boxes.filter(b=>b.role===role);if(!data.length)continue;
      const mesh=new InstancedMesh(geometry,materials[role],data.length);
      for(const [i,b] of data.entries()){
        q.setFromAxisAngle(up,b.yaw??0);matrix.compose(pos.fromArray(b.position),q,scale.fromArray(b.scale));
        mesh.setMatrixAt(i,matrix);mesh.setColorAt(i,color.set(b.color));
      }
      mesh.instanceMatrix.needsUpdate=true;if(mesh.instanceColor)mesh.instanceColor.needsUpdate=true;
      mesh.computeBoundingBox();mesh.computeBoundingSphere();mesh.castShadow=shadows&&role==='mass';mesh.receiveShadow=role!=='light';
      mesh.raycast=()=>{};root.add(mesh);meshes.push(mesh);
    }
    return root;
  }
  return {batch,dispose(){for(const mesh of meshes)mesh.dispose();geometry.dispose();Object.values(materials).forEach(m=>m.dispose());}};
}
/** Per-building spatial batches. Background glass is intentionally opaque;
 * only the actual destructible hero uses the shared transparent fracture glass.
 * Three LOD handles distance with hysteresis and textured commercial facades on far LOD.
 */
export function MetroDistrict({layout}:{layout:EnvironmentLayout}){
  const host=useRef<Group>(null);
  useLayoutEffect(()=>{
    const parent=host.current;if(!parent)return;
    const kit=createKit(), root=new Group();root.name='Metro-Core-District';
    for(const prop of layout.props){
      if(prop.kind!=='building')continue;
      const lod=new LOD();lod.name=prop.id;
      lod.position.set(prop.position[0],0,prop.position[2]);lod.rotation.y=prop.rotation;
      const near=kit.batch(metroBuildingBoxes(prop),true), far=kit.batch(metroBuildingBoxes(prop,true),true);
      lod.addLevel(near,0);lod.addLevel(far,METRO_ART.lodDistance,METRO_ART.lodHysteresis);far.visible=false;root.add(lod);
    }
    root.add(kit.batch(metroStreetBoxes(layout),true));
    parent.add(root);return ()=>{parent.remove(root);kit.dispose();};
  },[layout]);
  return <>
    <group ref={host} dispose={null}/>
    <RigidBody type="fixed" colliders={false}>
      {layout.props.filter(p=>p.kind==="building").map(p=>
        <CuboidCollider key={p.id}
          position={[p.position[0],p.scale[1]/2,p.position[2]]}
          rotation={[0,p.rotation,0]}
          args={[p.scale[0]*.48,p.scale[1]/2,p.scale[2]*.48]} />)}
    </RigidBody>
  </>;
}
/** Updates existing instanced buffers in place on revision/reset without
 * reallocating geometries or materials per strike. Visual-only attachments
 * disappear on any owner damage so they never float across a surviving hole. */
export function MetroHeroAccents({parts,fractures,revisions}:{parts:readonly BuildingPartSpec[];fractures:Readonly<Record<string,unknown>>;revisions:Readonly<Record<string,number>>}){
  const host=useRef<Group>(null);
  const poolRef=useRef<{
    root:Group;
    geometry:BoxGeometry;
    materials:Record<MetroBox['role'],MeshStandardMaterial>;
    slots:Partial<Record<MetroBox['role'],{mesh:InstancedMesh;capacity:number}>>;
  }|null>(null);
  useLayoutEffect(()=>{
    const parent=host.current;if(!parent)return;
    const geometry=new BoxGeometry(1,1,1);
    const materials=createMetroMaterials();
    const root=new Group();root.name='Metro-Core-Attached-Details';
    const slots:Partial<Record<MetroBox['role'],{mesh:InstancedMesh;capacity:number}>>={};
    parent.add(root);
    poolRef.current={root,geometry,materials,slots};
    return ()=>{
      parent.remove(root);
      for(const slot of Object.values(slots))slot?.mesh.dispose();
      geometry.dispose();
      Object.values(materials).forEach(m=>m.dispose());
      poolRef.current=null;
    };
  },[]);
  useLayoutEffect(()=>{
    const pool=poolRef.current;if(!pool)return;
    const boxes=metroHeroAccents(parts,fractures,revisions);
    const matrix=new Matrix4(), q=new Quaternion(), pos=new Vector3(), scale=new Vector3(), up=new Vector3(0,1,0), color=new Color();
    for(const role of roles){
      const data=boxes.filter(b=>b.role===role);
      let slot=pool.slots[role];
      if(!data.length){
        if(slot){slot.mesh.count=0;slot.mesh.visible=false;}
        continue;
      }
      if(!slot||data.length>slot.capacity){
        if(slot){pool.root.remove(slot.mesh);slot.mesh.dispose();}
        const capacity=data.length;
        const mesh=new InstancedMesh(pool.geometry,pool.materials[role],capacity);
        mesh.castShadow=role==='mass';mesh.receiveShadow=role!=='light';mesh.raycast=()=>{};
        pool.root.add(mesh);
        slot={mesh,capacity};
        pool.slots[role]=slot;
      }
      const {mesh}=slot;
      for(let i=0;i<data.length;i++){
        const b=data[i];
        q.setFromAxisAngle(up,b.yaw??0);matrix.compose(pos.fromArray(b.position),q,scale.fromArray(b.scale));
        mesh.setMatrixAt(i,matrix);mesh.setColorAt(i,color.set(b.color));
      }
      mesh.count=data.length;mesh.visible=true;
      mesh.instanceMatrix.needsUpdate=true;if(mesh.instanceColor)mesh.instanceColor.needsUpdate=true;
      mesh.computeBoundingBox();mesh.computeBoundingSphere();
    }
  },[parts,fractures,revisions]);
  return <group ref={host} dispose={null}/>;
}
