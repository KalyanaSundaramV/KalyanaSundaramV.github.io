import {useEffect,useMemo,useRef} from "react";
import {useFrame,useThree} from "@react-three/fiber";
import {InstancedMesh,InstancedBufferAttribute,PlaneGeometry,ShaderMaterial,
  Object3D,DynamicDrawUsage,Color,DataTexture,RGBAFormat,LinearFilter} from "three";
import type {FeedbackBus,Material} from "./contracts";
import type {GraphicsQuality} from "../../../components/lab/IndustrialGraphicsStudio";

const CAPACITY=96;
const DECAL_CAPACITY=32;

const puffVertex=`
attribute float puffAlpha;
attribute float puffSeed;
attribute vec3 puffTint;
varying vec2 vUv;
varying float vAlpha;
varying float vSeed;
varying vec3 vTint;
void main(){
  vUv=uv;
  vAlpha=puffAlpha;
  vSeed=puffSeed;
  vTint=puffTint;
  vec4 center=modelViewMatrix*instanceMatrix*vec4(0.,0.,0.,1.);
  float radiusX=length(instanceMatrix[0].xyz);
  float radiusY=length(instanceMatrix[1].xyz);
  // Pull puff center gently toward camera in view space so billboards spawned on
  // walls or floors never slice sharply along a straight geometric intersection line.
  center.z+=min(0.46, max(radiusX, radiusY)*0.48);
  center.x+=position.x*radiusX;
  center.y+=position.y*radiusY;
  gl_Position=projectionMatrix*center;
}`;

const puffFragment=`
varying vec2 vUv;
varying float vAlpha;
varying float vSeed;
varying vec3 vTint;
uniform sampler2D puffMap;
void main(){
  vec2 p=vUv-.5;
  float dist=length(p);
  if(dist>=.485)discard;
  // Analytical double-feathered radial guard BEFORE UV rotation guarantees zero
  // square/plane clipping from any orbit angle, wall adjacency, or billboard spin.
  float radialGuard=smoothstep(.475,.14,dist);
  radialGuard*=radialGuard*(3.-2.*radialGuard);
  float a=vSeed*2.39996323;
  float c=cos(a),s=sin(a);
  // Scale rotated lookup well inside the inscribed circle so texture borders are never sampled.
  vec2 uv=mat2(c,-s,s,c)*(p*1.12)+.5;
  vec4 texel=texture2D(puffMap,uv);
  float opacity=texel.a*radialGuard*vAlpha;
  if(opacity<.012)discard;
  // Soft top-lit mineral/timber dust shading (warm sunlit haze, never dark soot).
  float lift=.90+.14*clamp(vUv.y,0.,1.);
  gl_FragColor=vec4(vTint*texel.r*lift,opacity);
  #include <tonemapping_fragment>
  #include <colorspace_fragment>
}`;

const decalVertex=`
attribute float decalAlpha;
attribute float decalSeed;
attribute vec3 decalTint;
varying vec2 vUv;
varying float vAlpha;
varying float vSeed;
varying vec3 vTint;
void main(){
  vUv=uv;
  vAlpha=decalAlpha;
  vSeed=decalSeed;
  vTint=decalTint;
  gl_Position=projectionMatrix*modelViewMatrix*instanceMatrix*vec4(position,1.);
}`;

const decalFragment=`
varying vec2 vUv;
varying float vAlpha;
varying float vSeed;
varying vec3 vTint;
uniform sampler2D decalMap;
void main(){
  vec2 p=vUv-.5;
  float dist=length(p);
  if(dist>=.495)discard;
  float radialGuard=smoothstep(.49,.16,dist);
  float a=vSeed*2.39996323;
  float c=cos(a),s=sin(a);
  vec2 uv=mat2(c,-s,s,c)*(p*1.08)+.5;
  vec4 texel=texture2D(decalMap,uv);
  float opacity=texel.a*radialGuard*vAlpha;
  if(opacity<.008)discard;
  gl_FragColor=vec4(vTint*texel.r,opacity);
  #include <tonemapping_fragment>
  #include <colorspace_fragment>
}`;

function hash2(x:number,y:number){
  const h=Math.sin(x*127.1+y*311.7)*43758.5453123;
  return h-Math.floor(h);
}
function valueNoise(x:number,y:number){
  const ix=Math.floor(x),iy=Math.floor(y);
  let fx=x-ix,fy=y-iy;
  fx=fx*fx*(3-2*fx);fy=fy*fy*(3-2*fy);
  const a=hash2(ix,iy)*(1-fx)+hash2(ix+1,iy)*fx;
  const b=hash2(ix,iy+1)*(1-fx)+hash2(ix+1,iy+1)*fx;
  return a*(1-fy)+b*fy;
}

/** Bake an organic multi-lobe soft cloud strictly fading to alpha=0 well inside
 * the inscribed circle (r <= 0.68) so rotation never reveals quad borders. */
function makePuffMap(){
  const n=128, data=new Uint8Array(n*n*4);
  const lobes:[number,number,number,number][]=[
    [0,0,0.42,1.0],
    [-0.19,0.12,0.34,0.82],
    [0.20,0.09,0.33,0.80],
    [-0.14,-0.16,0.31,0.74],
    [0.15,-0.14,0.30,0.75],
    [0.03,0.20,0.27,0.70],
    [-0.24,-0.04,0.24,0.62],
    [0.23,-0.05,0.24,0.60],
  ];
  for(let y=0;y<n;y++)for(let x=0;x<n;x++){
    const u=x/(n-1)*2-1, v=y/(n-1)*2-1;
    const r=Math.hypot(u,v);
    const fbm=valueNoise(u*3.4+11.3,v*3.4+4.7)*.52
      +valueNoise(u*7.2+2.1,v*7.2+9.4)*.31
      +valueNoise(u*14.0+7.5,v*14.0+1.8)*.17;
    let lobeDensity=0;
    for(let l=0;l<lobes.length;l++){
      const [lx,ly,lr,lw]=lobes[l];
      const d=Math.hypot(u-lx,v-ly)/lr;
      if(d<1){
        const s=1-d*d;
        lobeDensity=Math.max(lobeDensity,s*s*lw);
      }
    }
    // Strict outer radial envelope reaching 0 by r=0.64 (well inside inscribed circle).
    const warpedR=r+(fbm-0.5)*0.11;
    const outer=Math.max(0,Math.min(1,(0.64-warpedR)/0.44));
    const envelope=outer*outer*(3-2*outer);
    const alpha=Math.max(0,Math.min(1,lobeDensity*envelope*(0.56+0.58*fbm)));
    const shade=0.84+0.13*fbm+0.07*Math.max(0,v+0.4);
    const i=(y*n+x)*4;
    const lum=Math.round(255*Math.min(1,shade));
    data[i]=data[i+1]=data[i+2]=lum;
    data[i+3]=r>=0.65?0:Math.round(255*alpha);
  }
  const texture=new DataTexture(data,n,n,RGBAFormat);
  texture.minFilter=texture.magFilter=LinearFilter;
  texture.generateMipmaps=false;
  texture.needsUpdate=true;
  return texture;
}

/** Bake a soft irregular radial dust patch for temporary ground/rubble dust decals. */
function makeDecalMap(){
  const n=64, data=new Uint8Array(n*n*4);
  for(let y=0;y<n;y++)for(let x=0;x<n;x++){
    const u=x/(n-1)*2-1, v=y/(n-1)*2-1;
    const r=Math.hypot(u,v);
    const grit=valueNoise(u*4.2+5.1,v*4.2+3.7)*.60+valueNoise(u*10.5+1.3,v*10.5+8.9)*.40;
    const warp=r+(grit-0.5)*0.16;
    const falloff=Math.max(0,Math.min(1,(0.65-warp)/0.50));
    const smooth=falloff*falloff*(3-2*falloff);
    const i=(y*n+x)*4;
    const lum=Math.round(255*(0.82+0.18*grit));
    data[i]=data[i+1]=data[i+2]=lum;
    data[i+3]=r>=0.66?0:Math.round(255*smooth*(0.55+0.45*grit));
  }
  const texture=new DataTexture(data,n,n,RGBAFormat);
  texture.minFilter=texture.magFilter=LinearFilter;
  texture.generateMipmaps=false;
  texture.needsUpdate=true;
  return texture;
}

type Puff={
  x:number;y:number;z:number;
  vx:number;vy:number;vz:number;
  age:number;life:number;
  radius:number;aspect:number;
  seed:number;spin:number;
  strength:number;major:boolean;
  r:number;g:number;b:number;
};

type GroundDecal={
  x:number;z:number;
  age:number;life:number;
  radius:number;seed:number;
  opacity:number;
  r:number;g:number;b:number;
};

type RollWindow={
  start:number;
  volume:number;
  wx:number;wy:number;wz:number;weight:number;
  brickWeight:number;
  events:number;
  lastMajor:number;
};

const CONCRETE_TINT=new Color("#aba193");
const BRICK_TINT=new Color("#b59d88");
const WOOD_TINT=new Color("#b8a589");
const HAZE_TINT=new Color("#a79e90");
const DECAL_CONCRETE=new Color("#9e9587");
const DECAL_BRICK=new Color("#a8927e");
const DECAL_WOOD=new Color("#9e8e74");

const dusty=(material:Material)=>material==="brick"||material==="concrete"||material==="wood";
const clamp=(n:number,lo:number,hi:number)=>Math.max(lo,Math.min(hi,n));

/** Two draw calls total (expanding demolition dust puffs + temporary localized ground dust decals).
 * No lights, no physics bodies, no external textures. Driven by actual removed material and
 * ground impacts; rolling aggregation spawns broader low-lying beige-gray demolition clouds on
 * major collapses while keeping local strikes crisp and bounded. */
export function IndustrialDust({bus,quality,playbackRate=1}:{bus:FeedbackBus;quality:GraphicsQuality;playbackRate?:number}){
  const {gl}=useThree();
  const mesh=useRef<InstancedMesh>(null);
  const decalMesh=useRef<InstancedMesh>(null);
  const puffs=useRef<Puff[]>([]);
  const decals=useRef<GroundDecal[]>([]);
  const clock=useRef(0);
  const lastLocalSpeech=useRef(-Infinity);
  const lastMajorSpeech=useRef(-Infinity);
  const sequence=useRef(0);
  const roll=useRef<RollWindow>({start:-10,volume:0,wx:0,wy:0,wz:0,weight:0,brickWeight:0,events:0,lastMajor:-10});

  const dummy=useMemo(()=>new Object3D(),[]);
  const alpha=useMemo(()=>new InstancedBufferAttribute(new Float32Array(CAPACITY),1).setUsage(DynamicDrawUsage),[]);
  const seeds=useMemo(()=>new InstancedBufferAttribute(new Float32Array(CAPACITY),1).setUsage(DynamicDrawUsage),[]);
  const tints=useMemo(()=>new InstancedBufferAttribute(new Float32Array(CAPACITY*3),3).setUsage(DynamicDrawUsage),[]);
  const geom=useMemo(()=>{
    const g=new PlaneGeometry(2,2);
    g.setAttribute("puffAlpha",alpha);
    g.setAttribute("puffSeed",seeds);
    g.setAttribute("puffTint",tints);
    return g;
  },[alpha,seeds,tints]);

  const decalAlpha=useMemo(()=>new InstancedBufferAttribute(new Float32Array(DECAL_CAPACITY),1).setUsage(DynamicDrawUsage),[]);
  const decalSeeds=useMemo(()=>new InstancedBufferAttribute(new Float32Array(DECAL_CAPACITY),1).setUsage(DynamicDrawUsage),[]);
  const decalTints=useMemo(()=>new InstancedBufferAttribute(new Float32Array(DECAL_CAPACITY*3),3).setUsage(DynamicDrawUsage),[]);
  const decalGeom=useMemo(()=>{
    const g=new PlaneGeometry(2,2);
    g.rotateX(-Math.PI/2);
    g.setAttribute("decalAlpha",decalAlpha);
    g.setAttribute("decalSeed",decalSeeds);
    g.setAttribute("decalTint",decalTints);
    return g;
  },[decalAlpha,decalSeeds,decalTints]);

  const puffMap=useMemo(makePuffMap,[]);
  const decalMap=useMemo(makeDecalMap,[]);

  const material=useMemo(()=>new ShaderMaterial({
    vertexShader:puffVertex,
    fragmentShader:puffFragment,
    transparent:true,
    depthWrite:false,
    depthTest:true,
    toneMapped:true,
    uniforms:{puffMap:{value:puffMap}},
  }),[puffMap]);

  const decalMaterial=useMemo(()=>new ShaderMaterial({
    vertexShader:decalVertex,
    fragmentShader:decalFragment,
    transparent:true,
    depthWrite:false,
    depthTest:true,
    polygonOffset:true,
    polygonOffsetFactor:-1,
    polygonOffsetUnits:-2,
    toneMapped:true,
    uniforms:{decalMap:{value:decalMap}},
  }),[decalMap]);

  useEffect(()=>()=>{
    geom.dispose();material.dispose();puffMap.dispose();
    decalGeom.dispose();decalMaterial.dispose();decalMap.dispose();
  },[geom,material,puffMap,decalGeom,decalMaterial,decalMap]);

  useEffect(()=>{
    const addDecal=(x:number,z:number,radius:number,opacity:number,materialKind:"brick"|"concrete"|"wood")=>{
      const decalLimit=quality==="low"?14:quality==="medium"?22:DECAL_CAPACITY;
      const list=decals.current;
      const tint=materialKind==="brick"?DECAL_BRICK:materialKind==="wood"?DECAL_WOOD:DECAL_CONCRETE;
      // Merge into an existing nearby decal to avoid overdraw stacking.
      for(let i=0;i<list.length;i++){
        const d=list[i];
        if(Math.hypot(d.x-x,d.z-z)<1.25){
          d.radius=Math.min(3.8,Math.max(d.radius,radius*1.08));
          d.opacity=Math.min(0.42,Math.max(d.opacity,opacity)+0.06);
          d.age=Math.min(d.age,0.5);
          d.life=Math.max(d.life,30);
          return;
        }
      }
      if(list.length>=decalLimit){
        // Replace oldest decal cleanly.
        let oldestIdx=0, oldestRatio=-1;
        for(let i=0;i<list.length;i++){
          const ratio=list[i].age/list[i].life;
          if(ratio>oldestRatio){oldestRatio=ratio;oldestIdx=i;}
        }
        list.splice(oldestIdx,1);
      }
      const id=++sequence.current;
      list.push({
        x,z,age:0,life:28+(id%5)*2.0,
        radius:clamp(radius,0.55,3.4),
        seed:id%997,
        opacity:clamp(opacity,0.14,0.40),
        r:tint.r,g:tint.g,b:tint.b,
      });
    };

    const emitCloudNotice=(position:readonly [number,number,number],strength:number,major:boolean)=>{
      const now=clock.current;
      if(major){
        if(now-lastMajorSpeech.current<0.9)return;
        lastMajorSpeech.current=now;
        lastLocalSpeech.current=now;
      }else{
        if(strength<0.16||now-lastLocalSpeech.current<1.3)return;
        lastLocalSpeech.current=now;
      }
      const eventId=`dust-${++sequence.current}`;
      gl.domElement.dispatchEvent(new CustomEvent("m3-simulation-event",{detail:{
        id:eventId,
        type:"dust",
        position,
        radius:major?8.5+strength*6.5:5.4+strength*5.6,
        severity:major?Math.max(0.65,strength):strength,
      }}));
    };

    const spawnMajorCloud=(x:number,y:number,z:number,intensity:number,brickRatio:number)=>{
      const limit=quality==="low"?32:quality==="medium"?56:CAPACITY;
      const list=puffs.current;
      const want=Math.min(quality==="low"?5:8,Math.max(3,Math.round(3+intensity*5)));
      // Evict oldest small local puffs if needed so major demolition clouds remain visible.
      if(list.length+want>limit){
        let need=list.length+want-limit;
        for(let i=0;i<list.length&&need>0;i++){
          if(!list[i].major){list.splice(i,1);i--;need--;}
        }
      }
      const count=Math.min(limit-list.length,want);
      if(count<=0)return;
      const baseR=HAZE_TINT.r*(1-brickRatio*0.45)+BRICK_TINT.r*(brickRatio*0.45);
      const baseG=HAZE_TINT.g*(1-brickRatio*0.45)+BRICK_TINT.g*(brickRatio*0.45);
      const baseB=HAZE_TINT.b*(1-brickRatio*0.45)+BRICK_TINT.b*(brickRatio*0.45);
      for(let i=0;i<count;i++){
        const id=++sequence.current;
        const angle=id*2.39996323;
        const ring=0.35+(i/Math.max(1,count))*1.15;
        const drift=0.9+intensity*1.45;
        const jitter=0.94+(id%7)*0.02;
        list.push({
          x:x+Math.cos(angle)*ring,
          y:Math.max(0.32,Math.min(y,2.2)+0.15+(i%3)*0.18),
          z:z+Math.sin(angle)*ring,
          vx:Math.cos(angle)*drift,
          vy:0.18+intensity*0.16,
          vz:Math.sin(angle)*drift,
          age:0,
          life:3.2+intensity*1.8+(id%4)*0.22,
          radius:0.95+intensity*0.85+(i%3)*0.14,
          aspect:1.25+(id%3)*0.12,
          seed:id%997,
          spin:((id%2===0?1:-1)*(0.12+(id%5)*0.03)),
          strength:clamp(0.55+intensity*0.45,0.55,1),
          major:true,
          r:Math.min(1,baseR*jitter),
          g:Math.min(1,baseG*jitter),
          b:Math.min(1,baseB*jitter),
        });
      }
      addDecal(x,z,1.35+intensity*1.65,0.22+intensity*0.16,brickRatio>0.55?"brick":"concrete");
      emitCloudNotice([x,Math.max(0.4,Math.min(y,2.2)),z],clamp(0.55+intensity*0.45,0.55,1),true);
    };

    return bus.subscribe(event=>{
      if(event.type==="reset"){
        puffs.current.length=0;
        decals.current.length=0;
        clock.current=0;
        lastLocalSpeech.current=-Infinity;
        lastMajorSpeech.current=-Infinity;
        sequence.current=0;
        roll.current={start:-10,volume:0,wx:0,wy:0,wz:0,weight:0,brickWeight:0,events:0,lastMajor:-10};
        if(mesh.current)mesh.current.count=0;
        if(decalMesh.current)decalMesh.current.count=0;
        return;
      }

      if(event.type==="collapse"){
        const [x,y,z]=event.position;
        if(![x,y,z].every(Number.isFinite))return;
        const strength=clamp(event.strength,0.25,1);
        const now=clock.current;
        if(now-roll.current.lastMajor>=0.45){
          roll.current.lastMajor=now;
          spawnMajorCloud(x,y,z,strength,event.material==="brick"?0.7:0.25);
        }
        return;
      }

      if(event.type!=="dust")return;
      if(!dusty(event.material))return;
      if(!Number.isFinite(event.strength)||event.strength<=0.015)return;
      const [x,y,z]=event.position;
      if(![x,y,z].every(Number.isFinite))return;

      const limit=quality==="low"?32:quality==="medium"?56:CAPACITY;
      const strength=clamp(event.strength,0.06,1);
      const isGround=event.source==="ground";
      const isBrick=event.material==="brick";
      const isWood=event.material==="wood";
      const matKey:"brick"|"concrete"|"wood"=isBrick?"brick":isWood?"wood":"concrete";
      const tint=isBrick?BRICK_TINT:isWood?WOOD_TINT:CONCRETE_TINT;
      const count=Math.min(limit-puffs.current.length,Math.max(1,Math.ceil(strength*(isGround?4:isWood?2.5:3.5))));
      if(count>0){
        for(let i=0;i<count;i++){
          const id=++sequence.current;
          const angle=id*2.39996323;
          const drift=(isGround?0.55:0.34)+strength*(isGround?1.05:0.68);
          const jitter=0.95+(id%5)*0.02;
          puffs.current.push({
            x:x+Math.cos(angle)*0.18,
            y:Math.max(0.18,y+0.08),
            z:z+Math.sin(angle)*0.18,
            vx:Math.cos(angle)*drift,
            vy:isGround?0.24+strength*0.16:0.20+strength*0.12,
            vz:Math.sin(angle)*drift,
            age:0,
            life:(isGround?2.1:isWood?1.5:1.7)+strength*1.3+(id%4)*0.14,
            radius:(isGround?0.36:isWood?0.24:0.28)+strength*0.44,
            aspect:isGround?1.18:1.04+(id%3)*0.06,
            seed:id%997,
            spin:((id%2===0?1:-1)*(0.18+(id%4)*0.05)),
            strength:isWood?strength*0.75:strength,
            major:false,
            r:Math.min(1,tint.r*jitter),
            g:Math.min(1,tint.g*jitter),
            b:Math.min(1,tint.b*jitter),
          });
        }
        emitCloudNotice(event.position,strength,false);
      }

      if(isGround || y<3.6 && strength>=0.24){
        addDecal(x,z,0.6+strength*1.15,(0.14+strength*0.14)*(isWood?0.65:1),matKey);
      }

      // Rolling 0.40s aggregation over actual removed dusty material & ground impacts.
      const now=clock.current;
      const w=roll.current;
      if(now-w.start>0.40){
        w.start=now;w.volume=0;w.wx=0;w.wy=0;w.wz=0;w.weight=0;w.brickWeight=0;w.events=0;
      }
      const contrib=Math.max(0.05,event.volume??strength*0.26);
      w.volume+=contrib;
      w.wx+=x*contrib;w.wy+=y*contrib;w.wz+=z*contrib;w.weight+=contrib;
      if(isBrick)w.brickWeight+=contrib;
      w.events++;
      if(w.volume>=0.42 && w.events>=2 && now-w.lastMajor>=0.45){
        const inv=1/Math.max(1e-6,w.weight);
        const intensity=clamp((w.volume-0.25)/1.4,0.3,1);
        const brickRatio=w.brickWeight*inv;
        // Capture the weighted source before clearing the rolling accumulator.
        // Otherwise aggregated dust and its callout incorrectly originate at world zero.
        const cx=w.wx*inv,cy=w.wy*inv,cz=w.wz*inv;
        w.lastMajor=now;
        w.volume=0;w.wx=0;w.wy=0;w.wz=0;w.weight=0;w.brickWeight=0;w.events=0;
        spawnMajorCloud(cx,cy,cz,intensity,brickRatio);
      }
    });
  },[bus,gl,quality]);

  useFrame((_,delta)=>{
    if(playbackRate<=0)return;
    const dt=Math.min(0.1,Math.max(0,delta))*playbackRate;
    clock.current+=dt;

    const target=mesh.current;
    const list=puffs.current;
    if(target){
      if(!list.length){
        if(target.count!==0)target.count=0;
      }else{
        let write=0;
        for(let i=0;i<list.length;i++){
          const puff=list[i];
          puff.age+=dt;
          if(puff.age>=puff.life)continue;
          list[write]=puff;
          const t=puff.age, k=t/puff.life;
          const drag=puff.major?1.05:1.45;
          const drift=(1-Math.exp(-t*drag))/drag;
          const rise=puff.vy*t-(puff.major?0.05:0.09)*t*t;
          dummy.position.set(
            puff.x+puff.vx*drift,
            Math.max(puff.major?0.28:0.18,puff.y+rise),
            puff.z+puff.vz*drift
          );
          const growth=puff.major?(0.92+2.15*Math.pow(k,0.78)):(0.84+2.25*k);
          const r=puff.radius*growth;
          dummy.scale.set(r*puff.aspect,r*(puff.major?0.86:1.0),r);
          dummy.rotation.set(0,0,0);
          dummy.updateMatrix();
          target.setMatrixAt(write,dummy.matrix);
          const fadeIn=Math.min(1,t/(puff.major?0.18:0.11));
          const fadeOut=(1-k)*(1-k);
          const baseAlpha=puff.major?(0.22+0.18*puff.strength):(0.19+0.23*puff.strength);
          alpha.setX(write,baseAlpha*fadeIn*fadeOut);
          seeds.setX(write,puff.seed+t*puff.spin);
          tints.setXYZ(write,puff.r,puff.g,puff.b);
          write++;
        }
        list.length=write;
        target.count=write;
        target.instanceMatrix.needsUpdate=true;
        alpha.needsUpdate=true;
        seeds.needsUpdate=true;
        tints.needsUpdate=true;
      }
    }

    const dTarget=decalMesh.current;
    const dList=decals.current;
    if(dTarget){
      if(!dList.length){
        if(dTarget.count!==0)dTarget.count=0;
      }else{
        let write=0;
        for(let i=0;i<dList.length;i++){
          const d=dList[i];
          d.age+=dt;
          if(d.age>=d.life)continue;
          dList[write]=d;
          const k=d.age/d.life;
          const fadeIn=Math.min(1,d.age/0.45);
          const fadeOut=k>0.72?Math.max(0,1-(k-0.72)/0.28):1;
          dummy.position.set(d.x,0.028+(write%5)*0.0006,d.z);
          dummy.rotation.set(0,0,0);
          dummy.scale.set(d.radius,1,d.radius);
          dummy.updateMatrix();
          dTarget.setMatrixAt(write,dummy.matrix);
          decalAlpha.setX(write,d.opacity*fadeIn*fadeOut);
          decalSeeds.setX(write,d.seed);
          decalTints.setXYZ(write,d.r,d.g,d.b);
          write++;
        }
        dList.length=write;
        dTarget.count=write;
        dTarget.instanceMatrix.needsUpdate=true;
        decalAlpha.needsUpdate=true;
        decalSeeds.needsUpdate=true;
        decalTints.needsUpdate=true;
      }
    }
  });

  return (
    <>
      <instancedMesh ref={mesh} args={[geom,material,CAPACITY]} count={0}
        frustumCulled={false} castShadow={false} receiveShadow={false} raycast={()=>{}} />
      <instancedMesh ref={decalMesh} args={[decalGeom,decalMaterial,DECAL_CAPACITY]} count={0}
        frustumCulled={false} castShadow={false} receiveShadow={false} raycast={()=>{}} />
    </>
  );
}
