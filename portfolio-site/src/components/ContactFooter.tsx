import { useState } from 'react';
import { Check, Copy, ExternalLink, FileDown, Mail, Printer } from 'lucide-react';
import { PROFILE } from '../data/portfolioData';
import type { ProjectDossier } from '../types/portfolio';
import { buildRecruiterSummaryText } from '../utils/portfolioLogic';

interface ContactFooterProps {
  projects: ProjectDossier[];
}

export function ContactFooter({ projects }: ContactFooterProps) {
  const [copiedEmail, setCopiedEmail] = useState(false);
  const [copiedBrief, setCopiedBrief] = useState(false);

  const copyToClipboard = async (text: string, onDone: () => void) => {
    try {
      await navigator.clipboard.writeText(text);
      onDone();
    } catch {
      const area = document.createElement('textarea');
      area.value = text;
      area.style.position = 'fixed';
      area.style.opacity = '0';
      document.body.appendChild(area);
      area.select();
      document.execCommand('copy');
      document.body.removeChild(area);
      onDone();
    }
  };

  const handleCopyEmail = () => {
    copyToClipboard(PROFILE.email, () => {
      setCopiedEmail(true);
      window.setTimeout(() => setCopiedEmail(false), 2200);
    });
  };

  const handleCopyRecruiterBrief = () => {
    const brief = buildRecruiterSummaryText(projects, PROFILE.name, PROFILE.email);
    copyToClipboard(brief, () => {
      setCopiedBrief(true);
      window.setTimeout(() => setCopiedBrief(false), 2600);
    });
  };

  return (
    <footer id="contact" className="scroll-mt-16 neo-band-alt">
      <div className="w-full px-4 sm:px-6 lg:px-8 py-16">
        <div className="neo-card rounded-[24px] p-7 sm:p-9">
          <div className="grid grid-cols-1 gap-8 lg:grid-cols-12 lg:items-end">
            <div className="lg:col-span-7">
              <p className="text-xs font-semibold text-[#1D4ED8]">
                06. Hiring, Contracts &amp; Project Enquiries
              </p>
              <h2 className="mt-2 font-display text-3xl font-bold tracking-tight text-[#0F172A] [text-wrap:balance]">
                Ready to accelerate your next game, Unity pipeline, or technical build.
              </h2>
              <p className="mt-3 max-w-[62ch] text-sm leading-relaxed text-[#334155]">
                {PROFILE.availability} Whether you need a Senior or Lead Unity/C# engineer to ship
                core gameplay and LiveOps, a technical lead to turn studio concepts into greenlit
                vertical slices, or a specialist to build production editor tooling, let&apos;s talk.
              </p>
            </div>

            <div className="flex flex-wrap items-center gap-3 lg:col-span-5 lg:justify-end">
              <a
                href={`mailto:${PROFILE.email}?subject=Role%20or%20Contract%20Enquiry%20%E2%80%94%20Kalyana%20Sundaram%20V`}
                className="neo-btn-primary inline-flex items-center justify-center gap-2 rounded-xl px-5 py-2.5 text-sm font-semibold text-white whitespace-nowrap shrink-0"
              >
                <Mail className="h-4 w-4" aria-hidden="true" />
                Enquire · {PROFILE.email}
              </a>

              <button
                type="button"
                onClick={handleCopyEmail}
                className="neo-button inline-flex items-center gap-1.5 rounded-xl px-4 py-2.5 text-xs font-semibold text-[#0F172A] whitespace-nowrap shrink-0"
              >
                {copiedEmail ? (
                  <Check className="h-3.5 w-3.5 text-[#2563EB]" aria-hidden="true" />
                ) : (
                  <Copy className="h-3.5 w-3.5" aria-hidden="true" />
                )}
                {copiedEmail ? 'Email Copied' : 'Copy Email'}
              </button>
            </div>
          </div>

          {/* Recruiter & hiring manager actions */}
          <div className="mt-8 flex flex-wrap items-center justify-between gap-4 border-t border-[#D5DEE9] pt-6">
            <div className="flex flex-wrap items-center gap-3">
              <a
                href={PROFILE.resumePdf}
                target="_blank"
                rel="noopener noreferrer"
                className="neo-button inline-flex items-center gap-1.5 rounded-xl px-3.5 py-2 text-xs font-semibold text-[#0F172A] hover:text-[#1D4ED8] whitespace-nowrap shrink-0"
              >
                <FileDown className="h-3.5 w-3.5 text-[#2563EB]" aria-hidden="true" />
                Download Resume (PDF)
              </a>

              <button
                type="button"
                onClick={handleCopyRecruiterBrief}
                className="neo-button inline-flex items-center gap-1.5 rounded-xl px-3.5 py-2 text-xs font-semibold text-[#0F172A] hover:text-[#1D4ED8] whitespace-nowrap shrink-0"
              >
                {copiedBrief ? (
                  <Check className="h-3.5 w-3.5 text-[#2563EB]" aria-hidden="true" />
                ) : (
                  <Copy className="h-3.5 w-3.5" aria-hidden="true" />
                )}
                {copiedBrief ? 'Recruiter Brief Copied' : 'Copy Recruiter Summary'}
              </button>

              <button
                type="button"
                onClick={() => window.print()}
                className="no-print neo-button inline-flex items-center gap-1.5 rounded-xl px-3.5 py-2 text-xs font-semibold text-[#0F172A] hover:text-[#1D4ED8] whitespace-nowrap shrink-0"
              >
                <Printer className="h-3.5 w-3.5" aria-hidden="true" />
                Print / Save PDF Dossier
              </button>
            </div>

            <div className="flex flex-wrap items-center gap-5 text-xs font-medium text-[#334155]">
              <a
                href={PROFILE.portfolioUrl}
                target="_blank"
                rel="noopener noreferrer"
                className="inline-flex items-center gap-1 hover:text-[#1D4ED8] hover:underline"
              >
                kalyanasundaramv.github.io
                <ExternalLink className="h-3 w-3" aria-hidden="true" />
              </a>
              <a
                href={PROFILE.linkedin}
                target="_blank"
                rel="noopener noreferrer"
                className="hover:text-[#1D4ED8] hover:underline"
              >
                LinkedIn
              </a>
              <a
                href={PROFILE.github}
                target="_blank"
                rel="noopener noreferrer"
                className="hover:text-[#1D4ED8] hover:underline"
              >
                GitHub
              </a>
              <span className="text-[#475569]">
                © {new Date().getFullYear()} {PROFILE.name} · {PROFILE.location}
              </span>
            </div>
          </div>
        </div>
      </div>
    </footer>
  );
}
