import React from "react";
import { ChevronDown, Settings } from "lucide-react";
import { LabGlassPanel } from "./LabGlassPrimitives";

export type IndustrialGraphicsSettings = {
  practicalLights: number;
  indirect: number;
  sun: number;
  exposure: number;
  tone: "aces" | "neutral" | "reinhard" | "linear";
  post: boolean;
  bloom: boolean;
  bloomStrength: number;
  bloomThreshold: number;
  bloomRadius: number;
  ao: boolean;
  aoStrength: number;
  aoRadius: number;
  aoQuality: "low" | "medium" | "high";
  aa: "native" | "fxaa" | "smaa";
  resolution: number;
  haze: number;
  debrisDetail: "low" | "medium" | "high";
};
export const DEFAULT_GRAPHICS: IndustrialGraphicsSettings = {
  practicalLights: 2, indirect: 1.65, sun: 2.2, exposure: 1.22,
  tone:"aces",post:true,
  bloom:false,bloomStrength:.14,bloomThreshold:.82,bloomRadius:.3,
  ao:true,aoStrength:.48,aoRadius:.34,aoQuality:"low",
  aa:"native",resolution:1,haze:.32,debrisDetail:"medium"
};
export type GraphicsQuality = "low" | "medium" | "high" | "ultra";
export type GraphicsDevice = "mobile" | "laptop" | "pc";

/** Real renderer presets: these values feed IndustrialEffects and scene lights. */
export const QUALITY_PRESETS: Record<GraphicsQuality, IndustrialGraphicsSettings> = {
  low: {
    ...DEFAULT_GRAPHICS, practicalLights: 0, indirect: 1.75,
    bloom: false, ao: false, post: false, aa: "native",
    resolution: 0.75, haze: 0.22, debrisDetail: "low"
  },
  medium: {
    ...DEFAULT_GRAPHICS, practicalLights: 1, indirect: 1.60,
    bloom: false, ao: true, aoStrength: 0.32, aoQuality: "low",
    post: true, aa: "native", resolution: 0.9, debrisDetail: "medium"
  },
  high: { ...DEFAULT_GRAPHICS, resolution: 1, aoQuality: "low", debrisDetail: "high" },
  ultra: {
    ...DEFAULT_GRAPHICS, practicalLights: 4, indirect: 1.65,
    bloom: true, bloomStrength: 0.20, bloomThreshold: 0.9,
    bloomRadius: 0.28, ao: true, aoStrength: 0.68,
    aoQuality: "high", aa: "smaa", resolution: 1.2, debrisDetail: "high"
  }
};
export const DEVICE_DEFAULTS: Record<GraphicsDevice, GraphicsQuality> = {
  mobile: "low", laptop: "medium", pc: "high"
};

function NumberControl({title,value,min,max,step,onChange}:{
  title:string;value:number;min:number;max:number;step:number;onChange:(v:number)=>void
}){
  return (
    <label className="lab-graphics-field">
      <span className="lab-graphics-range-row">
        <span>{title}</span>
        <b className="lab-graphics-value">{value.toFixed(step>=1?0:2)}</b>
      </span>
      <input
        className="lab-graphics-range"
        aria-label={title}
        type="range"
        min={min}
        max={max}
        step={step}
        value={value}
        onChange={event=>onChange(Number(event.currentTarget.value))}
      />
    </label>
  );
}
function Toggle({title,checked,onChange}:{
  title:string;checked:boolean;onChange:(v:boolean)=>void
}){
  return (
    <label className="lab-graphics-toggle">
      <span>{title}</span>
      <input
        type="checkbox"
        checked={checked}
        onChange={e=>onChange(e.currentTarget.checked)}
      />
    </label>
  );
}
export function IndustrialGraphicsStudio({
  settings,
  onChange,
  onReset,
  fps,
  open: controlledOpen,
  onOpenChange,
  triggerLabel = "Graphics",
}: {
  settings: IndustrialGraphicsSettings;
  onChange: (value: IndustrialGraphicsSettings) => void;
  onReset: () => void;
  fps: number;
  open?: boolean;
  onOpenChange?: (next: boolean) => void;
  triggerLabel?: string;
}) {
  const [internalOpen, setInternalOpen] = React.useState(false);
  const open = controlledOpen ?? internalOpen;
  const toggleOpen = () => {
    const next = !open;
    if (onOpenChange) onOpenChange(next);
    else setInternalOpen(next);
  };
  const [quality, setQuality] = React.useState<GraphicsQuality | "custom">("high");
  const [device, setDevice] = React.useState<GraphicsDevice>("pc");
  function change<K extends keyof IndustrialGraphicsSettings>(key: K, value: IndustrialGraphicsSettings[K]) {
    setQuality("custom");
    onChange({ ...settings, [key]: value });
  }
  function selectQuality(next: GraphicsQuality) {
    setQuality(next);
    onChange({ ...QUALITY_PRESETS[next] });
  }
  function selectDevice(next: GraphicsDevice) {
    setDevice(next);
    selectQuality(DEVICE_DEFAULTS[next]);
  }
  function savePreset() {
    const blob = new Blob([JSON.stringify(settings, null, 2)], { type: "application/json" });
    const url = URL.createObjectURL(blob);
    const a = document.createElement("a");
    a.href = url;
    a.download = "industrial-m26-graphics.json";
    a.click();
    window.setTimeout(() => URL.revokeObjectURL(url), 1000);
  }
  return (
    <>
      <button
        type="button"
        className="lab-hud-trigger"
        data-open={open}
        onClick={toggleOpen}
        aria-expanded={open}
        aria-controls="lab-graphics-popover"
        aria-label={open ? "Close graphics" : triggerLabel}
      >
        <Settings size={14} aria-hidden="true" />
        <span>{triggerLabel}</span>
        <ChevronDown size={14} className="lab-trigger-caret" aria-hidden="true" />
      </button>
      <LabGlassPanel
        id="lab-graphics-popover"
        title="Graphics Studio"
        ariaLabel="Graphics Studio"
        align="right"
        open={open}
        onClose={() => {
          if (onOpenChange) onOpenChange(false);
          else setInternalOpen(false);
        }}
        closeLabel="Close graphics studio"
        className="lab-graphics-popover"
        bodyTestId="graphics-studio-scroll"
        headerMeta={
          <small className="lab-graphics-fps" data-healthy={fps >= 58}>
            {fps} FPS
          </small>
        }
        headerAddon={
          <>
            <label className="lab-graphics-toggle lab-graphics-toggle-featured">
              <span>Subtle scattering bloom</span>
              <input
                data-testid="bloom-toggle"
                aria-label="Subtle scattering bloom"
                type="checkbox"
                checked={settings.bloom}
                onChange={e => change("bloom", e.currentTarget.checked)}
              />
            </label>
            <small className="lab-graphics-note">
              Applies live across all five environments.
            </small>
          </>
        }
      >
        <h4 className="lab-graphics-section lab-graphics-section-first">Performance presets</h4>
            <label className="lab-graphics-field">
              Device starting profile
              <select
                className="lab-graphics-select"
                aria-label="Device performance profile"
                value={device}
                onChange={e=>selectDevice(e.target.value as GraphicsDevice)}
              >
                <option value="mobile">Mobile · low GPU budget</option>
                <option value="laptop">Laptop · balanced</option>
                <option value="pc">Desktop PC · visual quality</option>
              </select>
            </label>
            <label className="lab-graphics-field">
              Graphics quality
              <select
                className="lab-graphics-select"
                aria-label="Graphics quality preset"
                value={quality}
                onChange={e=>{if(e.target.value!=="custom")selectQuality(e.target.value as GraphicsQuality)}}
              >
                <option value="custom" disabled>Custom · manually adjusted</option>
                <option value="low">Low · maximum performance</option>
                <option value="medium">Medium · balanced</option>
                <option value="high">High · detailed (recommended PC)</option>
                <option value="ultra">Ultra · demanding GPU</option>
              </select>
            </label>
            <p className="lab-graphics-note">
              Presets change real lighting, AO, bloom, AA and render resolution. The FPS counter reports observed performance.
            </p>
            <h4 className="lab-graphics-section">Lighting &amp; atmosphere</h4>
            <NumberControl title="Extra practical lights" min={0} max={4} step={1} value={settings.practicalLights} onChange={v=>change("practicalLights",v)}/>
            <NumberControl title="Indirect light multiplier" min={.3} max={2.5} step={.05} value={settings.indirect} onChange={v=>change("indirect",v)}/>
            <NumberControl title="Sun intensity" min={.5} max={3} step={.05} value={settings.sun} onChange={v=>change("sun",v)}/>
            <NumberControl title="Atmospheric haze" min={0} max={1} step={.05} value={settings.haze} onChange={v=>change("haze",v)}/>
            <h4 className="lab-graphics-section">Tone &amp; post-processing</h4>
            <Toggle title="Enable post FX" checked={settings.post} onChange={v=>change("post",v)}/>
            <label className="lab-graphics-field">
              Tone mapping
              <select
                className="lab-graphics-select"
                aria-label="Tone mapping"
                value={settings.tone}
                onChange={e=>change("tone",e.target.value as IndustrialGraphicsSettings["tone"])}
              >
                <option value="aces">ACES Filmic</option>
                <option value="neutral">Neutral</option>
                <option value="reinhard">Reinhard</option>
                <option value="linear">Linear</option>
              </select>
            </label>
            <NumberControl title="Exposure" min={.6} max={2} step={.05} value={settings.exposure} onChange={v=>change("exposure",v)}/>
            <fieldset aria-label="Bloom parameters" disabled={!settings.bloom} className="lab-graphics-fieldset">
              <NumberControl title="Bloom strength" min={0} max={.65} step={.01} value={settings.bloomStrength} onChange={v=>change("bloomStrength",v)}/>
              <NumberControl title="Bloom threshold" min={.5} max={1.5} step={.05} value={settings.bloomThreshold} onChange={v=>change("bloomThreshold",v)}/>
              <NumberControl title="Bloom radius" min={0} max={1} step={.05} value={settings.bloomRadius} onChange={v=>change("bloomRadius",v)}/>
            </fieldset>
            <h4 className="lab-graphics-section">Ambient occlusion (GTAO)</h4>
            <Toggle title="Ambient occlusion" checked={settings.ao} onChange={v=>change("ao",v)}/>
            {settings.ao && <>
              <NumberControl title="AO intensity" min={0} max={1.5} step={.05} value={settings.aoStrength} onChange={v=>change("aoStrength",v)}/>
              <NumberControl title="AO radius" min={.1} max={1.5} step={.05} value={settings.aoRadius} onChange={v=>change("aoRadius",v)}/>
              <label className="lab-graphics-field">
                AO quality
                <select
                  className="lab-graphics-select"
                  aria-label="AO quality"
                  value={settings.aoQuality}
                  onChange={e=>change("aoQuality",e.target.value as IndustrialGraphicsSettings["aoQuality"])}
                >
                  <option value="low">Low · 6 samples</option>
                  <option value="medium">Medium · 10 samples</option>
                  <option value="high">High · 16 samples</option>
                </select>
              </label>
            </>}
            <h4 className="lab-graphics-section">Debris visual detail</h4>
            <label className="lab-graphics-field">
              Fracture detail
              <select
                className="lab-graphics-select"
                aria-label="Debris visual detail"
                value={settings.debrisDetail}
                onChange={e=>change("debrisDetail",e.target.value as IndustrialGraphicsSettings["debrisDetail"])}
              >
                <option value="low">Low · simple chips</option>
                <option value="medium">Medium · textured masonry</option>
                <option value="high">High · textured chipped pieces</option>
              </select>
            </label>
            <p className="lab-graphics-note">Rubble detail affects geometry and breakup budget; Ultra is not a 60 FPS guarantee.</p>
            <h4 className="lab-graphics-section">Anti-aliasing</h4>
            <label className="lab-graphics-field">
              AA type
              <select
                className="lab-graphics-select"
                aria-label="Anti aliasing mode"
                value={settings.aa}
                onChange={e=>change("aa",e.target.value as IndustrialGraphicsSettings["aa"])}
              >
                <option value="native">Native MSAA</option>
                <option value="fxaa">FXAA</option>
                <option value="smaa">SMAA</option>
              </select>
            </label>
            <NumberControl title="Resolution multiplier" min={.75} max={1.5} step={.05} value={settings.resolution} onChange={v=>change("resolution",v)}/>
            <div className="lab-graphics-actions">
              <button type="button" className="lab-graphics-btn lab-graphics-btn-secondary" onClick={onReset}>
                Reset quality
              </button>
              <button type="button" className="lab-graphics-btn lab-graphics-btn-primary" onClick={savePreset}>
                Export preset
              </button>
            </div>
        <p className="lab-graphics-note">60 FPS is a target, not a guarantee. Reduce resolution, AO and bloom if performance drops.</p>
      </LabGlassPanel>
    </>
  );
}
