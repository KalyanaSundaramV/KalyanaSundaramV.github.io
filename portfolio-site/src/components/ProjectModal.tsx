import { useEffect, useState } from 'react';
import { Box, X } from 'lucide-react';
import { DESTRUCTION_PIPELINE } from '../data/portfolioData';
import type { ProjectDossier } from '../types/portfolio';
import { LedgerPulseDemo } from './LedgerPulseDemo';
import { SafeImage } from './SafeImage';
import { ImageProvenance, imageAlt } from './ImageProvenance';

interface ProjectModalProps {
  project: ProjectDossier | null;
  onClose: () => void;
}

export function ProjectModal({ project, onClose }: ProjectModalProps) {
  const [activePipelineIndex, setActivePipelineIndex] = useState(0);

  useEffect(() => {
    if (!project) return;
    setActivePipelineIndex(0);

    const handleKeyDown = (event: KeyboardEvent) => {
      if (event.key === 'Escape') {
        onClose();
      }
    };

    const previousOverflow = document.body.style.overflow;
    document.body.style.overflow = 'hidden';
    window.addEventListener('keydown', handleKeyDown);

    return () => {
      document.body.style.overflow = previousOverflow;
      window.removeEventListener('keydown', handleKeyDown);
    };
  }, [project, onClose]);

  if (!project) return null;

  const activeStage = DESTRUCTION_PIPELINE[activePipelineIndex];

  const handleJumpTo3DDemo = () => {
    onClose();
    window.setTimeout(() => {
      document.getElementById('demo-3d')?.scrollIntoView({ behavior: 'smooth' });
    }, 80);
  };

  return (
    <div
      role="dialog"
      aria-modal="true"
      aria-labelledby="modal-project-title"
      className="fixed inset-0 z-50 flex items-center justify-center bg-[#0F172A]/60 p-4 backdrop-blur-[2px] sm:p-6"
      onClick={(e) => {
        if (e.target === e.currentTarget) {
          onClose();
        }
      }}
    >
      <div className="neo-stage relative flex max-h-[92vh] w-full max-w-4xl flex-col overflow-hidden rounded-[24px] border border-white/80 shadow-2xl">
        {/* Sticky modal header */}
        <div className="flex items-start justify-between gap-4 border-b border-[#D5DEE9] bg-[#EEF2F7] px-6 py-4 sm:px-8">
          <div>
            <p className="text-xs font-medium text-[#475569]">
              <span className="font-mono font-semibold text-[#0F172A] tabular-nums">{project.index}</span>
              <span aria-hidden="true"> · </span>
              <span className="font-semibold text-[#1D4ED8]">{project.statusLabel}</span>
              <span aria-hidden="true"> · </span>
              <span>{project.platform}</span>
              <span aria-hidden="true"> · </span>
              <span className="font-mono tabular-nums">{project.timeframe}</span>
            </p>
            <h2
              id="modal-project-title"
              className="mt-1 font-display text-2xl font-bold tracking-tight text-[#0F172A]"
            >
              {project.name}
            </h2>
          </div>

          <button
            type="button"
            onClick={onClose}
            aria-label={`Close ${project.name} case study`}
            className="neo-button inline-flex h-10 w-10 items-center justify-center rounded-xl text-[#0F172A] shrink-0 focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-[#2563EB]"
          >
            <X className="h-5 w-5" />
          </button>
        </div>

        {/* Scrollable body */}
        <div className="overflow-y-auto px-6 py-6 sm:px-8 sm:py-7">
          <div className="grid grid-cols-1 gap-6 md:grid-cols-12">
            <div className="neo-frame overflow-hidden rounded-2xl md:col-span-5">
              <div className="relative h-full overflow-hidden rounded-xl bg-[#E3E9F1]">
                <ImageProvenance src={project.image} />
                <SafeImage
                  src={project.image}
                  alt={imageAlt(project.image, project.imageAlt, project.name)}
                  fallbackTitle={project.name}
                  fallbackSubtitle={project.subtitle}
                  className="h-full max-h-[260px] w-full object-cover md:max-h-none"
                />
              </div>
            </div>

            <div className="flex flex-col justify-between md:col-span-7">
              <div>
                <p className="text-sm font-semibold text-[#0F172A]">{project.role}</p>
                <p className="mt-2.5 text-sm leading-relaxed text-[#334155]">
                  {project.longSummary}
                </p>
              </div>

              <div className="mt-5 grid grid-cols-2 gap-3">
                {project.metrics.map((m) => (
                  <div key={m.label} className="neo-raised rounded-xl p-3">
                    <p className="font-mono text-sm font-semibold text-[#0F172A] tabular-nums">
                      {m.value}
                    </p>
                    <p className="text-xs font-semibold text-[#1D4ED8]">{m.label}</p>
                    {m.context ? (
                      <p className="text-[11px] text-[#475569]">{m.context}</p>
                    ) : null}
                  </div>
                ))}
              </div>
            </div>
          </div>

          {/* Structured Recruiter Specification Matrix */}
          <div className="mt-8 grid grid-cols-1 gap-5 md:grid-cols-2">
            <div className="neo-inset rounded-2xl p-5">
              <h3 className="font-display text-base font-bold text-[#0F172A]">
                Technical Stack &amp; Capabilities
              </h3>
              <p className="mt-2.5 font-mono text-xs leading-relaxed text-[#0F172A]">
                {project.technicalStack.join(' / ')}
              </p>
              <p className="mt-4 text-xs font-semibold text-[#475569]">Core Systems Owned</p>
              <p className="mt-1.5 text-xs leading-relaxed text-[#334155]">
                {project.capabilities.join(' · ')}
              </p>
            </div>

            <div className="neo-inset rounded-2xl p-5">
              <h3 className="font-display text-base font-bold text-[#0F172A]">
                Commercial &amp; Delivery Context
              </h3>
              <dl className="mt-2.5 space-y-2 text-xs">
                <div className="flex flex-col">
                  <dt className="font-semibold text-[#475569]">Release &amp; Studio Context</dt>
                  <dd className="text-[#0F172A]">
                    {project.commercial.releaseStage} · {project.commercial.studioOrContext}
                  </dd>
                </div>
                <div className="flex flex-col">
                  <dt className="font-semibold text-[#475569]">Monetization &amp; Economy Model</dt>
                  <dd className="text-[#0F172A]">{project.commercial.monetizationModel}</dd>
                </div>
                <div className="flex flex-col">
                  <dt className="font-semibold text-[#475569]">Revenue / Reach Outcome</dt>
                  <dd className="font-mono text-[#0F172A] tabular-nums">
                    {project.commercial.revenueOrReachDefault}
                  </dd>
                </div>
              </dl>
            </div>
          </div>

          {/* Specific Design Choices */}
          <div className="mt-8 border-t border-[#D5DEE9] pt-6">
            <h3 className="font-display text-lg font-bold text-[#0F172A]">
              Specific Design &amp; Engineering Choices
            </h3>
            <ul className="mt-3 space-y-2.5 text-sm leading-relaxed text-[#334155]">
              {project.designChoices.map((choice) => (
                <li key={choice} className="flex gap-3">
                  <span className="font-mono font-semibold text-[#1D4ED8]" aria-hidden="true">
                    0{project.designChoices.indexOf(choice) + 1}.
                  </span>
                  <span>{choice}</span>
                </li>
              ))}
            </ul>
          </div>

          {/* Quantifiable User & Studio Impact */}
          <div className="mt-8 border-t border-[#D5DEE9] pt-6">
            <h3 className="font-display text-lg font-bold text-[#0F172A]">
              Quantifiable User &amp; Studio Impact
            </h3>
            <ul className="mt-3 space-y-2.5 text-sm leading-relaxed text-[#334155]">
              {project.quantifiableImpact.map((impact) => (
                <li key={impact} className="flex gap-3">
                  <span className="text-[#2563EB]" aria-hidden="true">
                    –
                  </span>
                  <span>{impact}</span>
                </li>
              ))}
            </ul>
          </div>

          {/* Contextual Interactive Demo: LedgerPulse Neomorphic Craft */}
          {project.interactiveDemo === 'ledgerpulse-neo' ? (
            <div className="mt-8 border-t border-[#D5DEE9] pt-6">
              <LedgerPulseDemo />
            </div>
          ) : null}

          {/* Contextual Interactive Demo: Ludo Demolition 5-Stage Pipeline + Jump to Live 3D Sandbox */}
          {project.interactiveDemo === 'destruction-pipeline' ? (
            <div className="mt-8 border-t border-[#D5DEE9] pt-6">
              <div className="flex flex-wrap items-center justify-between gap-4">
                <div>
                  <h3 className="font-display text-lg font-bold text-[#0F172A]">
                    Interactive 5-Stage Destruction Pipeline
                  </h3>
                  <p className="mt-1 text-xs text-[#475569]">
                    Select any runtime stage to inspect data boundaries and mobile profiling contracts.
                  </p>
                </div>

                <button
                  type="button"
                  onClick={handleJumpTo3DDemo}
                  className="neo-btn-primary inline-flex items-center gap-1.5 rounded-xl px-4 py-2 text-xs font-semibold text-white whitespace-nowrap shrink-0"
                >
                  <Box className="h-3.5 w-3.5" aria-hidden="true" />
                  Try Live 3D Sandbox
                </button>
              </div>

              <div
                role="tablist"
                aria-label="Destruction pipeline stages"
                className="neo-inset mt-4 flex flex-wrap gap-1.5 rounded-xl p-1.5"
              >
                {DESTRUCTION_PIPELINE.map((stage, idx) => (
                  <button
                    key={stage.step}
                    type="button"
                    role="tab"
                    aria-selected={idx === activePipelineIndex}
                    onClick={() => setActivePipelineIndex(idx)}
                    className={`rounded-lg px-3 py-2 text-xs font-semibold transition-all whitespace-nowrap shrink-0 ${
                      idx === activePipelineIndex
                        ? 'neo-seg-active text-[#1D4ED8]'
                        : 'text-[#475569] hover:text-[#0F172A]'
                    }`}
                  >
                    {stage.step}. {stage.name}
                  </button>
                ))}
              </div>

              <div className="neo-raised mt-4 rounded-xl p-5">
                <p className="font-mono text-xs font-semibold text-[#1D4ED8]">
                  Stage {activeStage.step} · {activeStage.name}
                </p>
                <p className="mt-2 text-sm font-medium text-[#0F172A]">
                  {activeStage.items.join(' · ')}
                </p>
                <p className="mt-2 text-xs leading-relaxed text-[#334155]">
                  {activeStage.engineeringNote}
                </p>
              </div>
            </div>
          ) : null}

          {/* Deep Case Study Architecture Sections */}
          <div className="mt-8 border-t border-[#D5DEE9] pt-6">
            <h3 className="font-display text-lg font-bold text-[#0F172A]">
              Architecture &amp; Production Notes
            </h3>
            <div className="mt-4 grid grid-cols-1 gap-4 sm:grid-cols-2">
              {project.caseStudySections.map((section) => (
                <div key={section.title} className="neo-raised space-y-1.5 rounded-xl p-4">
                  <p className="text-xs font-semibold text-[#1D4ED8]">{section.kicker}</p>
                  <h4 className="font-display text-base font-semibold text-[#0F172A]">
                    {section.title}
                  </h4>
                  <p className="text-xs leading-relaxed text-[#334155]">{section.body}</p>
                </div>
              ))}
            </div>
          </div>

          {project.notice ? (
            <div className="neo-inset mt-8 rounded-xl p-4 text-xs leading-relaxed text-[#334155]">
              {project.notice}
            </div>
          ) : null}
        </div>
      </div>
    </div>
  );
}
