import { ArrowUpRight } from 'lucide-react';
import type { ProjectDossier } from '../types/portfolio';
import { SafeImage } from './SafeImage';
import { ImageProvenance, imageAlt } from './ImageProvenance';

interface ProjectCardProps {
  project: ProjectDossier;
  onOpenCaseStudy: (project: ProjectDossier) => void;
}

export function ProjectCard({ project, onOpenCaseStudy }: ProjectCardProps) {
  return (
    <article
      data-testid={`project-card-${project.id}`}
      className="neo-card neo-card-interactive flex flex-col overflow-hidden rounded-[22px]"
    >
      {/* Top horizontal layout on desktop: hardware-framed visual left, immediate dossier summary right */}
      <div className="grid grid-cols-1 lg:grid-cols-12">
        <div className="p-4 lg:col-span-4 lg:p-5">
          <div className="neo-inset relative aspect-[4/3] h-full overflow-hidden rounded-2xl p-1.5 lg:aspect-auto">
            <div className="relative h-full w-full overflow-hidden rounded-xl bg-[#E3E9F1]">
                <ImageProvenance src={project.image} />
              <SafeImage
                src={project.image}
                alt={imageAlt(project.image, project.imageAlt, project.name)}
                fallbackTitle={project.name}
                fallbackSubtitle={project.subtitle}
                className="h-full w-full object-cover"
              />
            </div>
          </div>
        </div>

        <div className="flex flex-col justify-between p-6 pt-2 lg:col-span-8 lg:p-7 lg:pl-2">
          <div>
            {/* Clean unboxed metadata row — zero pills */}
            <div className="flex flex-wrap items-center gap-x-2 gap-y-1 text-xs font-medium text-[#475569]">
              <span className="font-mono font-semibold text-[#0F172A] tabular-nums">{project.index}</span>
              <span aria-hidden="true">·</span>
              <span className="font-semibold text-[#1D4ED8]">{project.statusLabel}</span>
              <span aria-hidden="true">·</span>
              <span>{project.platform}</span>
              <span aria-hidden="true">·</span>
              <span className="font-mono tabular-nums">{project.timeframe}</span>
            </div>

            <div className="mt-2 flex flex-wrap items-baseline justify-between gap-4">
              <div>
                <h3 className="font-display text-2xl font-bold tracking-tight text-[#0F172A]">
                  {project.name}
                </h3>
                <p className="mt-0.5 text-sm font-medium text-[#334155]">{project.subtitle}</p>
              </div>
              <p className="text-xs font-medium text-[#475569]">{project.role}</p>
            </div>

            <p className="mt-3 max-w-[74ch] text-sm leading-relaxed text-[#334155]">
              {project.summary}
            </p>
          </div>

          {/* Immediate 3-pillar recruiter specification grid inside recessed tactile wells */}
          <div className="mt-6 grid grid-cols-1 gap-4 md:grid-cols-3">
            <div className="neo-inset rounded-xl p-4">
              <h4 className="text-xs font-semibold tracking-wide text-[#0F172A]">
                Technical Stack
              </h4>
              <p className="mt-2 font-mono text-xs leading-relaxed text-[#334155]">
                {project.technicalStack.join(' / ')}
              </p>
              <div className="mt-3 border-t border-[#CBD5E1]/70 pt-2.5">
                <p className="text-xs font-semibold text-[#0F172A]">Commercial &amp; Model</p>
                <p className="mt-0.5 text-xs leading-relaxed text-[#475569]">
                  {project.commercial.monetizationModel}
                </p>
              </div>
            </div>

            <div className="neo-inset rounded-xl p-4">
              <h4 className="text-xs font-semibold tracking-wide text-[#0F172A]">
                Specific Design Choices
              </h4>
              <ul className="mt-2 space-y-2 text-xs leading-relaxed text-[#334155]">
                {project.designChoices.slice(0, 2).map((choice) => (
                  <li key={choice} className="flex gap-2">
                    <span className="text-[#64748B] select-none" aria-hidden="true">
                      –
                    </span>
                    <span>{choice}</span>
                  </li>
                ))}
              </ul>
            </div>

            <div className="neo-inset rounded-xl p-4">
              <h4 className="text-xs font-semibold tracking-wide text-[#0F172A]">
                Quantifiable Impact
              </h4>
              <ul className="mt-2 space-y-2 text-xs leading-relaxed text-[#334155]">
                {project.quantifiableImpact.slice(0, 2).map((impact) => (
                  <li key={impact} className="flex gap-2">
                    <span className="text-[#2563EB] select-none" aria-hidden="true">
                      –
                    </span>
                    <span>{impact}</span>
                  </li>
                ))}
              </ul>
              <p className="mt-2.5 font-mono text-[11px] leading-snug font-medium text-[#0F172A] tabular-nums">
                {project.commercial.revenueOrReachDefault}
              </p>
            </div>
          </div>

          <div className="mt-5 flex flex-wrap items-center justify-between gap-4 border-t border-[#D5DEE9] pt-4">
            <div className="flex flex-wrap items-center gap-x-2.5 gap-y-1 text-xs text-[#475569]">
              {project.metrics.slice(0, 3).map((metric, idx) => (
                <span key={metric.label} className="inline-flex items-center gap-1.5 tabular-nums">
                  {idx > 0 ? (
                    <span className="text-[#94A3B8]" aria-hidden="true">
                      ·
                    </span>
                  ) : null}
                  <span>{metric.label}:</span>
                  <strong className="font-mono font-semibold text-[#0F172A]">
                    {metric.value}
                  </strong>
                </span>
              ))}
            </div>

            <button
              type="button"
              onClick={() => onOpenCaseStudy(project)}
              className="neo-button inline-flex items-center gap-1.5 rounded-xl px-4 py-2 text-xs font-semibold text-[#0F172A] hover:text-[#1D4ED8] whitespace-nowrap shrink-0 focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-[#2563EB]"
            >
              Read Full Case Study
              <ArrowUpRight className="h-3.5 w-3.5 text-[#2563EB]" aria-hidden="true" />
            </button>
          </div>
        </div>
      </div>
    </article>
  );
}
