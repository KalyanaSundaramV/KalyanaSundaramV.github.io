import { ArrowDownRight, Box, FileDown, Mail } from 'lucide-react';
import { HERO_PROOF_METRICS, IMAGES, PROFILE } from '../data/portfolioData';
import { SafeImage } from './SafeImage';

export function Hero() {
  return (
    <section id="top" className="border-b border-[#D5DEE9] neo-canvas">
      <div className="w-full px-4 sm:px-6 lg:px-8 pt-12 pb-12 lg:pt-16 lg:pb-16">
        {/* Split-screen hero with sculpted neomorphic workbench frame */}
        <div className="grid grid-cols-1 items-stretch gap-10 lg:grid-cols-12 lg:gap-12">
          <div className="flex flex-col justify-between lg:col-span-6">
            <div>
              <p className="text-sm font-semibold text-[#334155]">
                {PROFILE.role} <span aria-hidden="true">·</span> {PROFILE.location}{' '}
                <span aria-hidden="true">·</span>{' '}
                <span className="text-[#1D4ED8]">Open to Senior Roles &amp; Contracts</span>
              </p>

              <h1
                className="mt-4 max-w-xl font-display font-bold tracking-tight text-[#0F172A] [text-wrap:balance]"
                style={{ fontSize: 'clamp(2.25rem, 3.85vw, 3.45rem)', lineHeight: 1.07 }}
              >
                {PROFILE.headline}
              </h1>

              <p className="mt-5 max-w-[62ch] text-base leading-relaxed text-[#334155]">
                {PROFILE.lead}
              </p>
            </div>

            <div className="mt-8 pt-2">
              <div className="flex flex-wrap items-center gap-3.5">
                <a
                  href={PROFILE.resumePdf}
                  target="_blank"
                  rel="noopener noreferrer"
                  className="neo-btn-primary inline-flex items-center gap-2 rounded-xl px-5 py-3 text-sm font-semibold text-white whitespace-nowrap shrink-0 focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-[#2563EB]"
                >
                  <FileDown className="h-4 w-4" aria-hidden="true" />
                  Download Resume
                </a>

                <a
                  href="#projects"
                  className="neo-button inline-flex items-center gap-2 rounded-xl px-4 py-3 text-sm font-semibold text-[#0F172A] hover:text-[#1D4ED8] whitespace-nowrap shrink-0 focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-[#2563EB]"
                >
                  Inspect Project Dossiers
                  <ArrowDownRight className="h-4 w-4 text-[#2563EB]" aria-hidden="true" />
                </a>

                <a
                  href="#demo-3d"
                  className="neo-button inline-flex items-center gap-2 rounded-xl px-4 py-3 text-sm font-semibold text-[#0F172A] hover:text-[#1D4ED8] whitespace-nowrap shrink-0 focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-[#2563EB]"
                >
                  <Box className="h-4 w-4 text-[#2563EB]" aria-hidden="true" />
                  Launch Live 3D Demo
                </a>
              </div>

              <p className="mt-4 text-xs font-medium text-[#475569]">
                Hiring for a full-time role or Unity/tools contract?{' '}
                <a
                  href="#contact"
                  className="inline-flex items-center gap-1 font-semibold text-[#1D4ED8] hover:underline hover:underline-offset-4"
                >
                  <Mail className="h-3.5 w-3.5" aria-hidden="true" />
                  Start an enquiry directly
                </a>
              </p>
            </div>
          </div>

          <div className="lg:col-span-6">
            <div className="neo-frame h-full min-h-[280px] rounded-[24px] lg:min-h-[380px]">
              <div className="h-full w-full overflow-hidden rounded-[18px] bg-[#E3E9F1]">
                <SafeImage
                  src={IMAGES.heroWorkbench}
                  alt="Minimalist game and tools engineering workstation displaying a 3D procedural city mesh and node pipeline graph"
                  fallbackTitle="Game & Tools Engineering Workbench"
                  fallbackSubtitle="Unity 6 URP · Procedural Settlements · Native Pipelines"
                  className="h-full w-full object-cover"
                />
              </div>
            </div>
          </div>
        </div>

        {/* Full-width 4-column sculpted neomorphic quantitative proof strip */}
        <div className="mt-12 grid grid-cols-1 gap-5 sm:grid-cols-2 lg:grid-cols-4">
          {HERO_PROOF_METRICS.map((item) => (
            <div
              key={item.label}
              className="neo-raised rounded-2xl p-5"
            >
              <p className="font-mono text-2xl font-semibold tracking-tight text-[#0F172A] tabular-nums">
                {item.value}
              </p>
              <p className="mt-1 text-sm font-semibold text-[#1D4ED8]">{item.label}</p>
              <p className="mt-1.5 text-xs leading-relaxed text-[#475569]">{item.detail}</p>
            </div>
          ))}
        </div>
      </div>
    </section>
  );
}
