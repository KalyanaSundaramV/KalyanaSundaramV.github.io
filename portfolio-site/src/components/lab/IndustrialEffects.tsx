import { useEffect, useMemo, useRef } from "react";
import { useFrame, useThree } from "@react-three/fiber";
import {
  ACESFilmicToneMapping, LinearToneMapping, NeutralToneMapping,
  ReinhardToneMapping, Vector2, WebGLRenderTarget, type ToneMapping,
} from "three";
import { EffectComposer } from "three/examples/jsm/postprocessing/EffectComposer.js";
import { RenderPass } from "three/examples/jsm/postprocessing/RenderPass.js";
import { OutputPass } from "three/examples/jsm/postprocessing/OutputPass.js";
import { GTAOPass } from "three/examples/jsm/postprocessing/GTAOPass.js";
import { UnrealBloomPass } from "three/examples/jsm/postprocessing/UnrealBloomPass.js";
import { ShaderPass } from "three/examples/jsm/postprocessing/ShaderPass.js";
import { SMAAPass } from "three/examples/jsm/postprocessing/SMAAPass.js";
import { FXAAShader } from "three/examples/jsm/shaders/FXAAShader.js";
import { RenderGpuTimer } from "@/industrial/m3/m31g/renderGpuTimer";
import type { IndustrialGraphicsSettings } from "./IndustrialGraphicsStudio";

const modes: Record<IndustrialGraphicsSettings["tone"], ToneMapping> = {
  aces: ACESFilmicToneMapping,
  neutral: NeutralToneMapping,
  reinhard: ReinhardToneMapping,
  linear: LinearToneMapping,
};
/**
 * Real Three.js passes. No extra Rapier actors; material stylization remains
 * in DestructionLab. Positive render priority owns the render loop.
 */
export function IndustrialEffects({
  settings, active, efficiencyTier = 0,
}: {settings: IndustrialGraphicsSettings;active:boolean;efficiencyTier?:0|1|2|3}) {
  const { gl, scene, camera, size, setDpr }=useThree();
  const composer=useRef<EffectComposer|null>(null);
  const aoRef=useRef<GTAOPass|null>(null);
  const bloomRef=useRef<UnrealBloomPass|null>(null);
  const fxaaRef=useRef<ShaderPass|null>(null);
  const timerRef=useRef<RenderGpuTimer|null>(null);
  const latest=useRef({settings,size,efficiencyTier});
  latest.current={settings,size,efficiencyTier};
  const softwareGl=useMemo(()=>{
    try{
      const ctx=gl.getContext();
      const ext=ctx.getExtension("WEBGL_debug_renderer_info");
      const param=ext?ext.UNMASKED_RENDERER_WEBGL:ctx.RENDERER;
      const rendererName=String(ctx.getParameter(param)??"");
      return /SwiftShader|llvmpipe|softpipe|Software|Basic Render/i.test(rendererName);
    }catch{
      return false;
    }
  },[gl]);
  const postEnabled=active && !softwareGl && settings.post &&
    (settings.ao || settings.bloom || settings.aa!=="native");
  const graphicsDpr=useMemo(()=>softwareGl?1:Math.min(2,(window.devicePixelRatio||1)*settings.resolution),
    [settings.resolution,softwareGl]);
  useEffect(()=>{
    if(!active)return;
    setDpr(graphicsDpr);
    return ()=>setDpr(softwareGl?1:Math.min(1.2,window.devicePixelRatio||1));
  },[active,graphicsDpr,setDpr,softwareGl]);

  useEffect(()=>{
    if(!active)return;
    const originalTone=gl.toneMapping;
    const originalExposure=gl.toneMappingExposure;
    gl.toneMapping=modes[settings.tone];
    gl.toneMappingExposure=settings.exposure;
    return ()=>{
      gl.toneMapping=originalTone;
      gl.toneMappingExposure=originalExposure;
    };
  },[active,gl,settings.tone,settings.exposure]);

  // Only topology/projection changes rebuild the pass graph. Resize and
  // parameter changes reuse the existing allocations and shader programs.
  useEffect(()=>{
    if(!postEnabled)return;
    const current=latest.current;
    const pixelRatio=gl.getPixelRatio();
    const logicalW=Math.max(1,Math.round(current.size.width));
    const logicalH=Math.max(1,Math.round(current.size.height));
    const w=Math.max(1,Math.round(logicalW*pixelRatio));
    const h=Math.max(1,Math.round(logicalH*pixelRatio));
    const target=new WebGLRenderTarget(logicalW,logicalH,{
      depthBuffer:true,
      samples:settings.aa==="native"?4:0,
    });
    const fx=new EffectComposer(gl,target);
    fx.setPixelRatio(pixelRatio);
    const colorPass = new RenderPass(scene,camera);
    const renderColor = colorPass.render.bind(colorPass);
    colorPass.render = (...args: Parameters<RenderPass["render"]>) => {
      renderColor(...args);
      // The color pass has just rendered the current scene's shadows.
      // Subsequent GTAO/normal and fullscreen passes use the same transforms.
      // Reuse only within THIS composer frame, never across simulation frames.
      gl.shadowMap.autoUpdate = false;
    };
    fx.addPass(colorPass);
    if(settings.ao){
      const ao=new GTAOPass(scene,camera,w,h);
      aoRef.current=ao;
      fx.addPass(ao);
    }
    if(settings.bloom){
      const bloom=new UnrealBloomPass(
        new Vector2(w,h),current.settings.bloomStrength,current.settings.bloomRadius,current.settings.bloomThreshold
      );
      bloomRef.current=bloom;
      fx.addPass(bloom);
    }
    if(settings.aa==="fxaa"){
      const aa=new ShaderPass(FXAAShader);
      aa.material.uniforms.resolution.value.set(1/w,1/h);
      fxaaRef.current=aa;
      fx.addPass(aa);
    }else if(settings.aa==="smaa"){
      fx.addPass(new SMAAPass());
    }
    fx.addPass(new OutputPass());
    composer.current=fx;
    return ()=>{
      if(composer.current===fx){
        composer.current=null;
        aoRef.current=null;
        bloomRef.current=null;
        fxaaRef.current=null;
      }
      // EffectComposer.dispose releases its own targets; individual passes
      // also own GPU textures/render targets/materials.
      for(const pass of fx.passes)pass.dispose();
      fx.dispose();
    };
  },[postEnabled,gl,scene,camera,settings.ao,settings.bloom,settings.aa]);

  useEffect(()=>{
    const fx=composer.current;
    if(!fx)return;
    const ratio=gl.getPixelRatio();
    fx.setPixelRatio(ratio);
    fx.setSize(size.width,size.height);
    const w=Math.max(1,Math.round(size.width*ratio));
    const h=Math.max(1,Math.round(size.height*ratio));
    fxaaRef.current?.material.uniforms.resolution.value.set(1/w,1/h);
  },[postEnabled,gl,scene,camera,size.width,size.height,graphicsDpr,settings.ao,settings.bloom,settings.aa]);

  useEffect(()=>{
    const ao=aoRef.current;
    if(!ao)return;
    ao.blendIntensity=settings.aoStrength;
    const baseSamples=settings.aoQuality==="high"?16:settings.aoQuality==="medium"?10:6;
    const gtaoSamples=efficiencyTier>=2?Math.max(6,baseSamples-4):efficiencyTier===1?Math.max(8,baseSamples-2):baseSamples;
    const pdSamples=settings.aoQuality==="high"?(efficiencyTier>=2?8:12):6;
    ao.updateGtaoMaterial({radius:settings.aoRadius,samples:gtaoSamples});
    ao.updatePdMaterial({samples:pdSamples});
  },[postEnabled,gl,scene,camera,settings.aa,settings.ao,settings.bloom,
    settings.aoStrength,settings.aoQuality,settings.aoRadius,efficiencyTier]);

  useEffect(()=>{
    const bloom=bloomRef.current;
    if(!bloom)return;
    bloom.strength=settings.bloomStrength;
    bloom.radius=settings.bloomRadius;
    bloom.threshold=settings.bloomThreshold;
  },[postEnabled,gl,scene,camera,settings.aa,settings.ao,settings.bloom,
    settings.bloomStrength,settings.bloomRadius,settings.bloomThreshold]);

  useEffect(()=>{
    if(!active||softwareGl)return;
    const context=gl.getContext() as WebGL2RenderingContext;
    const timer=new RenderGpuTimer(context);
    timerRef.current=timer;
    return ()=>{timerRef.current=null;timer.dispose();};
  },[active,gl,softwareGl]);

  // With R3F render priority > 0, we must explicitly render even without FX.
  useFrame(({gl,scene,camera})=>{
    const timer=timerRef.current;
    timer?.begin();
    try{
      if(postEnabled&&composer.current){
        const originalAutoUpdate=gl.shadowMap.autoUpdate;
        try { composer.current.render(); }
        finally { gl.shadowMap.autoUpdate=originalAutoUpdate; }
      }else gl.render(scene,camera);
    }finally{
      timer?.end();
    }
  },2);
  return null;
}
