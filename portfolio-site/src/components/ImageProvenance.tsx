const verifiedUnityFiles = new Set(["architecture-guard.png", "building-prefab-authoring.png", "building-workshop.png", "destruction-planner-preview.png", "house-generator.png", "mobile-resolutions.png", "organic-settlement-preview.png", "popup-creator.png", "progression-debugger.png", "project-validator.png", "projectpulse-analyzer.png", "reusable-systems-package-exporter.png", "style-guide-editor-local-comfyui.png", "tool-effect-authoring.png"]);
export function provenance(src: string) {
  if (src.includes('/assets/unity-tools/')) {
    return verifiedUnityFiles.has(src.split('/').pop() ?? '') ? 'Unity Editor capture' : 'UI concept preview';
  }
  if (src.includes('/assets/projects/')) return 'Illustrative project preview';
  return '';
}
export function imageAlt(src: string, original: string, title: string) {
  const label = provenance(src);
  return label ? label + ': ' + title : original;
}
export function ImageProvenance({src, overlay=true}: {src:string; overlay?:boolean}) {
  const label = provenance(src);
  return label ? <span className={(overlay ? 'pointer-events-none absolute left-2 top-2 z-10 ' : 'mb-2 inline-block ') + 'rounded bg-[#0f172a] px-2 py-1 font-medium text-[11px] text-white'}>{label}</span> : null;
}
