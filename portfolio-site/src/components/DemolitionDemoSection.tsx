import { useCallback, useEffect, useState } from 'react';
import { Play } from 'lucide-react';
import { DEMO_PLAY_REQUEST_EVENT } from '@/lib/events';
import { DemoStage, type DemoPhase } from './DemoStage';
import './lab/labDesignSystem.css';

export function DemolitionDemoSection() {
  const [demoPhase, setDemoPhase] = useState<DemoPhase>('poster');

  const demoLoading = demoPhase === 'loading';
  const demoLive = demoPhase === 'live';
  const demoUnavailable = demoPhase === 'unavailable';

  const handleOpenDemo = useCallback(() => {
    if (demoLoading) return;
    window.dispatchEvent(new Event('portfolio-demo-open-request'));
  }, [demoLoading]);

  const handlePlayAndStrike = useCallback(() => {
    if (demoLoading) return;
    window.dispatchEvent(new Event(DEMO_PLAY_REQUEST_EVENT));
  }, [demoLoading]);

  // If the visitor navigates directly to #demo-3d (e.g. "Launch Live 3D Demo" in Hero),
  // open the interactive 3D Rapier demo automatically without an extra click.
  useEffect(() => {
    const openOnDemoHash = () => {
      if (window.location.hash === '#demo-3d') {
        window.dispatchEvent(new Event('portfolio-demo-open-request'));
      }
    };
    openOnDemoHash();
    window.addEventListener('hashchange', openOnDemoHash);
    return () => window.removeEventListener('hashchange', openOnDemoHash);
  }, []);

  return (
    <section id="demo-3d" className="scroll-mt-16 border-b border-[#D5DEE9] neo-band-alt">
      <div className="w-full px-4 sm:px-6 lg:px-8 py-16">
        <div className="flex flex-wrap items-end justify-between gap-6">
          <div className="max-w-2xl">
            <p className="text-xs font-semibold text-[#1D4ED8]">
              02. Interactive 3D Engineering Demo
            </p>
            <h2 className="mt-2 font-display text-3xl font-bold tracking-tight text-[#0F172A] [text-wrap:balance]">
              Live 3D Structural Destruction &amp; Procedural District Lab
            </h2>
            <p className="mt-3 text-sm leading-relaxed text-[#334155]">
              Real-time React Three Fiber and Rapier 3D physics sandbox featuring part-level
              structural fracture, progressive collapse analysis, contract objectives, heavy
              machinery, and five procedural environments.
            </p>
          </div>

          <div className="flex flex-wrap items-center gap-3">
            <button
              id="demo-section-play-btn"
              type="button"
              aria-controls="interactive-demo"
              disabled={demoLoading}
              onClick={demoLive ? handlePlayAndStrike : handleOpenDemo}
              className="neo-btn-primary inline-flex items-center gap-2 rounded-xl px-4 py-2.5 text-xs font-semibold text-white whitespace-nowrap shrink-0 disabled:opacity-60 focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-[#2563EB]"
            >
              <Play className="h-3.5 w-3.5" aria-hidden="true" />
              {demoLoading
                ? 'Loading 3D Scene...'
                : demoUnavailable
                  ? 'Retry 3D Demo'
                  : demoLive
                    ? 'Trigger Active Tool'
                    : 'Play Interactive Demo'}
            </button>
          </div>
        </div>

        {/* Hardware-Framed Interactive 3D Rapier Destruction Lab */}
        <div className="neo-frame mt-8 rounded-[22px]">
          <div className="relative h-[620px] w-full overflow-hidden rounded-2xl bg-[#DDE5EC] sm:h-[700px] lg:h-[82vh] lg:min-h-[780px] lg:max-h-[960px]">
            <div className="demolition-lab-host h-full w-full rounded-2xl">
              <DemoStage
                darkMode={false}
                onPhaseChange={setDemoPhase}
                focusReturnId="demo-section-play-btn"
              />
            </div>

            {demoPhase === 'poster' || demoPhase === 'unavailable' ? (
              <div className="pointer-events-none absolute inset-0 z-20 flex flex-col justify-between bg-gradient-to-t from-[#101A22]/70 via-transparent to-transparent p-3.5 sm:p-5">
                {/* Top-left scene label matching the live lab HUD geometry */}
                <div className="flex items-center justify-between gap-3">
                  <div className="inline-flex items-center gap-2 rounded-[11px] border border-[#F1E2CB]/35 bg-[#16232C]/80 px-3 py-1.5 text-[11px] font-semibold tracking-wide text-[#F6F3ED] shadow-[inset_0_1px_0_rgba(255,255,255,0.16),0_8px_22px_rgba(0,0,0,0.32)]">
                    <span className="h-2 w-2 rounded-full bg-[#FF7A2E]" aria-hidden="true" />
                    <span>Industrial Block · Rapier 3D Physics Sandbox</span>
                  </div>
                </div>

                {/* Bottom-center layered-glass launch dock matching the live tool dock */}
                <div className="pointer-events-auto mx-auto flex w-full max-w-[680px] flex-col items-center gap-2 text-center">
                  <div className="flex flex-wrap items-center justify-center gap-3 rounded-[14px] border border-[#F1E2CB]/38 bg-[#14212B]/86 px-3.5 py-2.5 shadow-[inset_0_1px_0_rgba(255,255,255,0.16),0_18px_40px_rgba(0,0,0,0.45)] sm:flex-nowrap sm:gap-4 sm:px-4">
                    <span className="hidden text-xs font-medium text-[#CFD9E0] sm:inline whitespace-nowrap">
                      5 Worlds · 5 Tools · Part-Level Fracture
                    </span>

                    <button
                      type="button"
                      onClick={handleOpenDemo}
                      className="inline-flex cursor-pointer items-center gap-2 rounded-[11px] border border-[#FFCC94]/85 bg-gradient-to-br from-[#FF7A2E] to-[#E45610] px-5 py-2.5 text-sm font-semibold text-white shadow-[inset_0_1px_0_rgba(255,245,230,0.3),0_8px_20px_rgba(224,108,38,0.36)] transition-transform duration-150 hover:brightness-105 active:scale-[0.98] focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-white whitespace-nowrap"
                    >
                      <Play className="h-4 w-4 fill-current" aria-hidden="true" />
                      {demoUnavailable ? 'Retry Interactive 3D Demo' : 'Play Interactive 3D Demo'}
                    </button>
                  </div>
                  <p className="text-xs font-medium text-[#F6F3ED]/92 drop-shadow-[0_1px_2px_rgba(0,0,0,0.65)]">
                    Click any building part to target · Orbit, zoom, switch tools &amp; environments
                  </p>
                </div>
              </div>
            ) : null}

            {demoLoading ? (
              <div className="pointer-events-none absolute inset-0 z-20 flex items-end justify-center bg-gradient-to-t from-[#101A22]/50 via-transparent to-transparent p-5">
                <div className="inline-flex items-center gap-2.5 rounded-[12px] border border-[#F1E2CB]/38 bg-[#14212B]/88 px-4 py-2.5 text-xs font-semibold text-[#F6F3ED] shadow-[inset_0_1px_0_rgba(255,255,255,0.16),0_14px_32px_rgba(0,0,0,0.42)]">
                  <span
                    className="h-3.5 w-3.5 animate-spin rounded-full border-2 border-[#F1E2CB]/30 border-t-[#FF7A2E]"
                    aria-hidden="true"
                  />
                  <span>Initializing Rapier 3D Physics &amp; Industrial District...</span>
                </div>
              </div>
            ) : null}
          </div>
        </div>

        {/* Quiet technical spec bar below viewport */}
        <div className="neo-inset mt-4 flex flex-wrap items-center justify-between gap-3 rounded-xl px-4 py-2.5 text-xs">
          <span className="font-mono text-[#0F172A]">
            React Three Fiber · Rapier 3D Physics · Procedural Fracture &amp; Structural Support
          </span>
          <span className="text-[#475569]">
            5 Environments · 5 Demolition Tools · Contracts · Fullscreen Supported
          </span>
        </div>
      </div>
    </section>
  );
}
