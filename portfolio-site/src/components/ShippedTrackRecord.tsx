import { useState } from 'react';
import { RotateCcw, SlidersHorizontal } from 'lucide-react';
import type { PrivateMetricsMap, ProjectDossier } from '../types/portfolio';

interface ShippedTrackRecordProps {
  projects: ProjectDossier[];
  privateOverrides: PrivateMetricsMap;
  onSaveOverrides: (next: PrivateMetricsMap) => void;
  onResetOverrides: () => void;
  onOpenProject: (project: ProjectDossier) => void;
}

const TRACK_RECORD_IDS = ['king-cube', 'ludo-hero', 'bombay-play-prototypes', 'ledgerpulse', 'ludo-demolition'];

export function ShippedTrackRecord({
  projects,
  privateOverrides,
  onSaveOverrides,
  onResetOverrides,
  onOpenProject,
}: ShippedTrackRecordProps) {
  const [editorOpen, setEditorOpen] = useState(false);
  const [draft, setDraft] = useState<PrivateMetricsMap>(privateOverrides);
  const [savedNotice, setSavedNotice] = useState(false);

  const featuredRecords = TRACK_RECORD_IDS.map((id) =>
    projects.find((p) => p.id === id)
  ).filter((p): p is ProjectDossier => Boolean(p));

  const handleToggleEditor = () => {
    if (!editorOpen) {
      setDraft(privateOverrides);
      setSavedNotice(false);
    }
    setEditorOpen((prev) => !prev);
  };

  const handleFieldChange = (
    projectId: string,
    field: 'revenue' | 'installsOrUsers' | 'retentionOrNote',
    value: string
  ) => {
    setDraft((prev) => ({
      ...prev,
      [projectId]: {
        ...prev[projectId],
        [field]: value,
      },
    }));
  };

  const handleApply = (e: React.FormEvent) => {
    e.preventDefault();
    onSaveOverrides(draft);
    setSavedNotice(true);
    setEditorOpen(false);
  };

  const handleReset = () => {
    setDraft({});
    onResetOverrides();
    setSavedNotice(false);
  };

  const hasCustomValues = Object.values(privateOverrides).some(
    (entry) =>
      Boolean(entry.revenue?.trim()) ||
      Boolean(entry.installsOrUsers?.trim()) ||
      Boolean(entry.retentionOrNote?.trim())
  );

  return (
    <section id="track-record" className="scroll-mt-16 border-b border-[#D5DEE9] neo-canvas">
      <div className="w-full px-4 sm:px-6 lg:px-8 py-16">
        <div className="flex flex-wrap items-end justify-between gap-6">
          <div className="max-w-2xl">
            <p className="text-xs font-semibold text-[#1D4ED8]">01. Proven Commercial Track Record</p>
            <h2 className="mt-2 font-display text-3xl font-bold tracking-tight text-[#0F172A] [text-wrap:balance]">
              Shipped titles, greenlit studio prototypes, and verifiable delivery
            </h2>
            <p className="mt-3 text-sm leading-relaxed text-[#334155]">
              A transparent outcome ledger for hiring leads and clients—covering release stage,
              studio funding scale, F2P economy ownership, and shipped results. Studio NDA numbers
              stay private by default, with local customization available for interview packets.
            </p>
          </div>

          <div className="flex items-center gap-3">
            {hasCustomValues ? (
              <button
                type="button"
                onClick={handleReset}
                className="neo-button inline-flex items-center gap-1.5 rounded-xl px-3.5 py-2 text-xs font-semibold text-[#334155] hover:text-[#0F172A] whitespace-nowrap shrink-0"
              >
                <RotateCcw className="h-3.5 w-3.5" aria-hidden="true" />
                Reset Private Figures
              </button>
            ) : null}

            <button
              type="button"
              onClick={handleToggleEditor}
              aria-expanded={editorOpen}
              aria-pressed={editorOpen}
              className="neo-button inline-flex items-center gap-2 rounded-xl px-4 py-2 text-xs font-semibold text-[#0F172A] hover:text-[#1D4ED8] whitespace-nowrap shrink-0"
            >
              <SlidersHorizontal className="h-3.5 w-3.5 text-[#2563EB]" aria-hidden="true" />
              {editorOpen ? 'Close Commercial Editor' : 'Customize Commercial Figures'}
            </button>
          </div>
        </div>

        {savedNotice ? (
          <p role="status" className="mt-4 text-xs font-semibold text-[#1D4ED8]">
            Private commercial metrics updated across the track record table and project cards.
          </p>
        ) : null}

        {/* Optional local private revenue / installs customizer in recessed tactile tray */}
        {editorOpen ? (
          <form
            onSubmit={handleApply}
            className="neo-card mt-6 rounded-2xl p-6"
          >
            <div className="flex flex-wrap items-baseline justify-between gap-2">
              <h3 className="font-display text-base font-bold text-[#0F172A]">
                Attach Private Revenue, Installs &amp; Retention Figures (Local Browser Only)
              </h3>
              <p className="text-xs text-[#475569]">
                Stored only in your browser localStorage for custom recruiter screenshots or PDF export.
              </p>
            </div>

            <div className="mt-5 grid grid-cols-1 gap-5 md:grid-cols-2">
              {featuredRecords.map((record) => {
                const current = draft[record.id] ?? {};
                return (
                  <div
                    key={record.id}
                    className="neo-raised space-y-3 rounded-xl p-4"
                  >
                    <p className="text-sm font-semibold text-[#0F172A]">
                      {record.name}{' '}
                      <span className="font-normal text-[#475569]">
                        · {record.commercial.releaseStage}
                      </span>
                    </p>
                    <div className="grid grid-cols-1 gap-3 sm:grid-cols-2">
                      <div>
                        <label
                          htmlFor={`rev-${record.id}`}
                          className="block text-xs font-medium text-[#334155]"
                        >
                          Revenue / Monetization Figure
                        </label>
                        <input
                          id={`rev-${record.id}`}
                          type="text"
                          value={current.revenue ?? ''}
                          onChange={(e) =>
                            handleFieldChange(record.id, 'revenue', e.target.value)
                          }
                          placeholder="e.g. $12K gross / Studio NDA"
                          className="neo-input mt-1 w-full rounded-lg px-3 py-2 text-xs text-[#0F172A]"
                        />
                      </div>
                      <div>
                        <label
                          htmlFor={`reach-${record.id}`}
                          className="block text-xs font-medium text-[#334155]"
                        >
                          Installs / Active Users
                        </label>
                        <input
                          id={`reach-${record.id}`}
                          type="text"
                          value={current.installsOrUsers ?? ''}
                          onChange={(e) =>
                            handleFieldChange(record.id, 'installsOrUsers', e.target.value)
                          }
                          placeholder="e.g. 50,000+ Play installs"
                          className="neo-input mt-1 w-full rounded-lg px-3 py-2 text-xs text-[#0F172A]"
                        />
                      </div>
                    </div>
                  </div>
                );
              })}
            </div>

            <div className="mt-6 flex items-center justify-end gap-3 border-t border-[#D5DEE9] pt-4">
              <button
                type="button"
                onClick={() => setEditorOpen(false)}
                className="neo-button rounded-xl px-4 py-2 text-xs font-semibold text-[#334155] hover:text-[#0F172A]"
              >
                Cancel
              </button>
              <button
                type="submit"
                className="neo-btn-primary rounded-xl px-4 py-2 text-xs font-semibold text-white"
              >
                Apply Commercial Figures
              </button>
            </div>
          </form>
        ) : null}

        {/* Sculpted neomorphic commercial ledger card */}
        <div className="neo-card mt-8 overflow-hidden rounded-2xl p-2 sm:p-4">
          <div className="overflow-x-auto rounded-xl">
            <table className="w-full min-w-[780px] border-collapse text-left text-sm">
              <thead>
                <tr className="border-b border-[#CBD5E1] text-xs font-semibold text-[#475569]">
                  <th className="px-3 py-3">Title &amp; Platform</th>
                  <th className="px-3 py-3">Stage &amp; Studio</th>
                  <th className="px-3 py-3">Monetization &amp; Economy Architecture</th>
                  <th className="px-3 py-3">Commercial / Delivery Outcome</th>
                  <th className="px-3 py-3 text-right">Dossier</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-[#D8E1EC]">
                {featuredRecords.map((project) => (
                  <tr
                    key={project.id}
                    className="align-top transition-colors hover:bg-white/45"
                  >
                    <td className="px-3 py-4">
                      <p className="font-display font-semibold text-[#0F172A]">{project.name}</p>
                      <p className="mt-0.5 text-xs text-[#475569]">
                        {project.platform} · <span className="font-mono tabular-nums">{project.timeframe}</span>
                      </p>
                    </td>
                    <td className="px-3 py-4">
                      <p className="text-xs font-semibold text-[#1D4ED8]">
                        {project.commercial.releaseStage}
                      </p>
                      <p className="mt-0.5 text-xs text-[#334155]">
                        {project.commercial.studioOrContext}
                      </p>
                    </td>
                    <td className="max-w-[260px] px-3 py-4 text-xs leading-relaxed text-[#334155]">
                      {project.commercial.monetizationModel}
                    </td>
                    <td className="max-w-[280px] px-3 py-4">
                      <p className="font-mono text-xs leading-relaxed text-[#0F172A] tabular-nums">
                        {project.commercial.revenueOrReachDefault}
                      </p>
                      <p className="mt-1 text-[11px] text-[#475569]">{project.commercial.teamScale}</p>
                    </td>
                    <td className="px-3 py-4 text-right">
                      <button
                        type="button"
                        onClick={() => onOpenProject(project)}
                        className="neo-button rounded-lg px-3 py-1.5 text-xs font-semibold text-[#1D4ED8] whitespace-nowrap"
                      >
                        Inspect
                      </button>
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        </div>
      </div>
    </section>
  );
}
