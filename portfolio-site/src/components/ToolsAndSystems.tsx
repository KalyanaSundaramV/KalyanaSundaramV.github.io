import { ImageProvenance, imageAlt } from './ImageProvenance';
import { useEffect, useMemo, useState } from 'react';
import { ChevronLeft, ChevronRight, Maximize2, Search, X } from 'lucide-react';
import { GAME_SYSTEMS, TOOL_GROUPS, TOOL_SUITES } from '../data/portfolioData';
import { filterEditorToolGroups } from '../utils/portfolioLogic';

type ActiveTab = 'suites' | 'utilities' | 'systems';

interface LightboxItem {
  title: string;
  description: string;
  image: string;
  imageAlt: string;
  badge?: string;
  menuPath?: string;
}

const STATUS_OPTIONS = ['All', 'Production', 'Automatic', 'Debug', 'Partial', 'Legacy'] as const;

export function ToolsAndSystems() {
  const [activeTab, setActiveTab] = useState<ActiveTab>('suites');
  const [statusFilter, setStatusFilter] = useState<string>('All');
  const [toolQuery, setToolQuery] = useState('');
  const [lightboxItems, setLightboxItems] = useState<LightboxItem[]>([]);
  const [lightboxIndex, setLightboxIndex] = useState<number | null>(null);

  const filteredGroups = useMemo(
    () => filterEditorToolGroups(TOOL_GROUPS, { status: statusFilter, query: toolQuery }),
    [statusFilter, toolQuery]
  );

  const totalUtilities = useMemo(
    () => TOOL_GROUPS.reduce((sum, g) => sum + g.tools.length, 0),
    []
  );

  const visibleUtilitiesCount = useMemo(
    () => filteredGroups.reduce((sum, g) => sum + g.tools.length, 0),
    [filteredGroups]
  );

  const visibleUtilityLightboxItems = useMemo<LightboxItem[]>(
    () =>
      filteredGroups.flatMap((group) =>
        group.tools
          .filter((tool) => Boolean(tool.image))
          .map((tool) => ({
            title: tool.title,
            description: tool.description,
            image: tool.image!,
            imageAlt: tool.imageAlt ?? `Unity 6 Editor screenshot of ${tool.title}`,
            badge: tool.status,
            menuPath: tool.menuPath,
          }))
      ),
    [filteredGroups]
  );

  const suiteLightboxItems = useMemo<LightboxItem[]>(
    () =>
      TOOL_SUITES.filter((s) => Boolean(s.image)).map((s) => ({
        title: s.title,
        description: s.solution,
        image: s.image!,
        imageAlt: s.imageAlt ?? `Unity 6 Editor screenshot of ${s.title}`,
        badge: s.category,
      })),
    []
  );

  const activeLightbox =
    lightboxIndex !== null && lightboxItems[lightboxIndex] ? lightboxItems[lightboxIndex] : null;

  useEffect(() => {
    if (lightboxIndex === null) return;
    const onKeyDown = (e: KeyboardEvent) => {
      if (e.key === 'Escape') {
        setLightboxIndex(null);
      } else if (e.key === 'ArrowRight') {
        setLightboxIndex((prev) =>
          prev === null ? null : (prev + 1) % lightboxItems.length
        );
      } else if (e.key === 'ArrowLeft') {
        setLightboxIndex((prev) =>
          prev === null ? null : (prev - 1 + lightboxItems.length) % lightboxItems.length
        );
      }
    };
    window.addEventListener('keydown', onKeyDown);
    return () => window.removeEventListener('keydown', onKeyDown);
  }, [lightboxIndex, lightboxItems.length]);

  const openSuiteLightbox = (title: string) => {
    const idx = suiteLightboxItems.findIndex((i) => i.title === title);
    if (idx >= 0) {
      setLightboxItems(suiteLightboxItems);
      setLightboxIndex(idx);
    }
  };

  const openUtilityLightbox = (title: string) => {
    const idx = visibleUtilityLightboxItems.findIndex((i) => i.title === title);
    if (idx >= 0) {
      setLightboxItems(visibleUtilityLightboxItems);
      setLightboxIndex(idx);
    }
  };

  return (
    <section id="tools" className="scroll-mt-16 border-b border-[#D5DEE9] neo-band-alt">
      <div className="w-full px-4 sm:px-6 lg:px-8 py-16">
        <div className="flex flex-wrap items-end justify-between gap-6">
          <div className="max-w-2xl">
            <p className="text-xs font-semibold text-[#1D4ED8]">
              04. Production Tooling &amp; Reusable Systems
            </p>
            <h2 className="mt-2 font-display text-3xl font-bold tracking-tight text-[#0F172A] [text-wrap:balance]">
              Unity editor pipelines engineered to multiply studio velocity
            </h2>
            <p className="mt-3 text-sm leading-relaxed text-[#334155]">
              Instead of burning sprint hours on repetitive prefab wiring, manual catalog syncing,
              or fragile builds, I engineer reusable Unity Editor tools with strict validation gates
              that let artists, designers, and engineers ship faster. Click any tool capture below to
              inspect full-size.
            </p>
          </div>

          <div
            role="tablist"
            aria-label="Tools and systems views"
            className="neo-inset flex flex-wrap items-center gap-1 rounded-2xl p-1.5"
          >
            <button
              type="button"
              role="tab"
              aria-selected={activeTab === 'suites'}
              onClick={() => setActiveTab('suites')}
              className={`rounded-xl px-3.5 py-2 text-xs font-semibold transition-all whitespace-nowrap shrink-0 ${
                activeTab === 'suites'
                  ? 'neo-seg-active text-[#1D4ED8]'
                  : 'text-[#475569] hover:text-[#0F172A]'
              }`}
            >
              Tooling Suites ({TOOL_SUITES.length})
            </button>
            <button
              type="button"
              role="tab"
              aria-selected={activeTab === 'utilities'}
              onClick={() => setActiveTab('utilities')}
              className={`rounded-xl px-3.5 py-2 text-xs font-semibold transition-all whitespace-nowrap shrink-0 ${
                activeTab === 'utilities'
                  ? 'neo-seg-active text-[#1D4ED8]'
                  : 'text-[#475569] hover:text-[#0F172A]'
              }`}
            >
              Editor Utilities ({totalUtilities})
            </button>
            <button
              type="button"
              role="tab"
              aria-selected={activeTab === 'systems'}
              onClick={() => setActiveTab('systems')}
              className={`rounded-xl px-3.5 py-2 text-xs font-semibold transition-all whitespace-nowrap shrink-0 ${
                activeTab === 'systems'
                  ? 'neo-seg-active text-[#1D4ED8]'
                  : 'text-[#475569] hover:text-[#0F172A]'
              }`}
            >
              Game Systems ({GAME_SYSTEMS.length})
            </button>
          </div>
        </div>

        {/* Tab 1: 6 Core Unity Tooling Suites */}
        {activeTab === 'suites' ? (
          <div className="mt-10 grid grid-cols-1 gap-6 md:grid-cols-2 lg:grid-cols-3">
            {TOOL_SUITES.map((suite, index) => (
              <article
                key={suite.slug}
                className="neo-card flex flex-col justify-between overflow-hidden rounded-2xl"
              >
                <div>
                  {suite.image ? (
                    <button
                      type="button"
                      onClick={() => openSuiteLightbox(suite.title)}
                      className="group relative block w-full overflow-hidden border-b border-[#D5DEE9] bg-[#141820] text-left focus:outline-none focus-visible:ring-2 focus-visible:ring-[#2563EB]"
                      aria-label={`Inspect UI preview for ${suite.title}`}
                    >
                      <img
                        src={suite.image}
                        alt={imageAlt(suite.image, suite.imageAlt ?? suite.title, suite.title)}
                        loading="lazy"
                        referrerPolicy="no-referrer"
                        className="aspect-video w-full object-cover object-center transition-transform duration-300 group-hover:scale-[1.02]"
                      />
                      <ImageProvenance src={suite.image} />
                      <span className="pointer-events-none absolute right-2.5 bottom-2.5 inline-flex items-center gap-1 rounded-lg bg-[#0F172A]/85 px-2.5 py-1 text-[11px] font-medium text-white opacity-90 transition-opacity group-hover:opacity-100">
                        <Maximize2 className="h-3 w-3" aria-hidden="true" />
                        Inspect UI
                      </span>
                    </button>
                  ) : null}

                  <div className="p-6">
                    <p className="text-xs font-medium text-[#475569]">
                      <span className="font-mono font-semibold text-[#0F172A] tabular-nums">
                        0{index + 1}
                      </span>{' '}
                      · {suite.category}
                    </p>
                    <h3 className="mt-2 font-display text-lg font-bold text-[#0F172A]">
                      {suite.title}
                    </h3>

                    <dl className="mt-4 space-y-3 text-xs leading-relaxed">
                      <div>
                        <dt className="font-semibold text-[#0F172A]">Bottleneck</dt>
                        <dd className="mt-0.5 text-[#334155]">{suite.problem}</dd>
                      </div>
                      <div>
                        <dt className="font-semibold text-[#0F172A]">Engineering Solution</dt>
                        <dd className="mt-0.5 text-[#334155]">{suite.solution}</dd>
                      </div>
                      <div>
                        <dt className="font-semibold text-[#1D4ED8]">Production Result</dt>
                        <dd className="mt-0.5 text-[#0F172A]">{suite.result}</dd>
                      </div>
                    </dl>
                  </div>
                </div>

                <p className="mx-6 mb-5 border-t border-[#D5DEE9] pt-3 font-mono text-[11px] text-[#475569]">
                  {suite.technologies.join(' / ')}
                </p>
              </article>
            ))}
          </div>
        ) : null}

        {/* Tab 2: 39 Unity Editor Utilities with Filter + Search + Full Screenshots */}
        {activeTab === 'utilities' ? (
          <div className="mt-8">
            <div className="flex flex-wrap items-center justify-between gap-4 border-b border-[#D5DEE9] pb-5">
              <div className="neo-inset flex flex-wrap items-center gap-1 rounded-2xl p-1">
                {STATUS_OPTIONS.map((status) => (
                  <button
                    key={status}
                    type="button"
                    onClick={() => setStatusFilter(status)}
                    className={`rounded-xl px-3 py-1.5 text-xs font-semibold transition-all whitespace-nowrap shrink-0 ${
                      statusFilter === status
                        ? 'neo-seg-active text-[#1D4ED8]'
                        : 'text-[#475569] hover:text-[#0F172A]'
                    }`}
                  >
                    {status}
                  </button>
                ))}
              </div>

              <div className="flex items-center gap-3">
                <div className="relative">
                  <Search
                    className="pointer-events-none absolute top-1/2 left-3 h-3.5 w-3.5 -translate-y-1/2 text-[#475569]"
                    aria-hidden="true"
                  />
                  <label htmlFor="tool-search-input" className="sr-only">
                    Search Unity editor utilities
                  </label>
                  <input
                    id="tool-search-input"
                    type="search"
                    value={toolQuery}
                    onChange={(e) => setToolQuery(e.target.value)}
                    placeholder="Filter 39 utilities (e.g. fracture, Android)"
                    className="neo-input w-64 rounded-xl py-2 pr-3 pl-8 text-xs text-[#0F172A] placeholder:text-[#64748B]"
                  />
                </div>
                <span className="font-mono text-xs font-medium text-[#475569] tabular-nums whitespace-nowrap">
                  {visibleUtilitiesCount} / {totalUtilities}
                </span>
              </div>
            </div>

            {filteredGroups.length === 0 ? (
              <div className="neo-card mt-8 rounded-2xl p-8 text-center">
                <p className="text-sm font-semibold text-[#0F172A]">
                  No editor utilities match that filter.
                </p>
                <button
                  type="button"
                  onClick={() => {
                    setStatusFilter('All');
                    setToolQuery('');
                  }}
                  className="neo-button mt-3 rounded-xl px-4 py-2 text-xs font-semibold text-[#1D4ED8]"
                >
                  Clear tool filters
                </button>
              </div>
            ) : (
              <div className="mt-8 space-y-8">
                {filteredGroups.map((group) => (
                  <div key={group.slug} className="neo-card rounded-2xl p-6">
                    <div className="flex flex-wrap items-baseline justify-between gap-2">
                      <div>
                        <p className="text-xs font-semibold text-[#1D4ED8]">{group.eyebrow}</p>
                        <h3 className="font-display text-xl font-bold text-[#0F172A]">
                          {group.title}
                        </h3>
                      </div>
                      <p className="text-xs text-[#475569]">{group.description}</p>
                    </div>

                    <div className="mt-4 grid grid-cols-1 gap-4 border-t border-[#D5DEE9] pt-4 md:grid-cols-2 xl:grid-cols-3">
                      {group.tools.map((tool) => (
                        <div
                          key={tool.title}
                          className="neo-inset flex flex-col overflow-hidden rounded-xl"
                        >
                          {tool.image ? (
                            <button
                              type="button"
                              onClick={() => openUtilityLightbox(tool.title)}
                              className="group relative block w-full overflow-hidden border-b border-[#D5DEE9] bg-[#141820] text-left focus:outline-none focus-visible:ring-2 focus-visible:ring-[#2563EB]"
                              aria-label={`Inspect UI preview for ${tool.title}`}
                            >
                              <img
                                src={tool.image}
                                alt={imageAlt(tool.image, tool.imageAlt ?? tool.title, tool.title)}
                                loading="lazy"
                                referrerPolicy="no-referrer"
                                className="aspect-video w-full object-cover object-center transition-transform duration-300 group-hover:scale-[1.02]"
                              />
                      <ImageProvenance src={tool.image} />
                              <span className="pointer-events-none absolute right-2 bottom-2 inline-flex items-center gap-1 rounded-md bg-[#0F172A]/85 px-2 py-0.5 text-[10px] font-medium text-white opacity-85 transition-opacity group-hover:opacity-100">
                                <Maximize2 className="h-2.5 w-2.5" aria-hidden="true" />
                                Full View
                              </span>
                            </button>
                          ) : null}

                          <div className="flex flex-1 flex-col justify-between p-3.5">
                            <div>
                              <div className="flex items-start justify-between gap-2">
                                <h4 className="text-sm font-semibold text-[#0F172A]">
                                  {tool.title}
                                </h4>
                                <span className="font-mono text-[11px] font-semibold text-[#475569] whitespace-nowrap shrink-0">
                                  {tool.status}
                                </span>
                              </div>
                              <p className="mt-1 text-xs leading-relaxed text-[#334155]">
                                {tool.description}
                              </p>
                            </div>
                            {tool.menuPath ? (
                              <p className="mt-2.5 truncate font-mono text-[10.5px] text-[#1D4ED8]">
                                {tool.menuPath}
                              </p>
                            ) : null}
                          </div>
                        </div>
                      ))}
                    </div>
                  </div>
                ))}
              </div>
            )}
          </div>
        ) : null}

        {/* Tab 3: 12 Reusable Game Systems */}
        {activeTab === 'systems' ? (
          <div className="mt-10 grid grid-cols-1 gap-6 md:grid-cols-2 lg:grid-cols-3">
            {GAME_SYSTEMS.map((sys) => (
              <article
                key={sys.slug}
                className="neo-card flex flex-col justify-between rounded-2xl p-6"
              >
                <div>
                  <p className="text-xs font-semibold text-[#1D4ED8]">{sys.category}</p>
                  <h3 className="mt-1.5 font-display text-lg font-bold text-[#0F172A]">
                    {sys.title}
                  </h3>
                  <p className="mt-2 text-xs leading-relaxed text-[#334155]">{sys.summary}</p>
                  <div className="mt-4 space-y-2 border-t border-[#D5DEE9] pt-3 text-xs leading-relaxed text-[#334155]">
                    <p>
                      <strong className="text-[#0F172A]">Architecture:</strong> {sys.solution}
                    </p>
                    <p>
                      <strong className="text-[#0F172A]">Outcome:</strong> {sys.result}
                    </p>
                  </div>
                </div>
                <p className="mt-4 border-t border-[#D5DEE9] pt-3 font-mono text-[11px] text-[#475569]">
                  {sys.technologies.join(' / ')}
                </p>
              </article>
            ))}
          </div>
        ) : null}
      </div>

      {/* Full-Resolution Unity 6 Tool Screenshot Lightbox */}
      {activeLightbox && lightboxIndex !== null ? (
        <div
          role="dialog"
          aria-modal="true"
          aria-label={activeLightbox.title}
          onClick={() => setLightboxIndex(null)}
          className="fixed inset-0 z-50 flex items-center justify-center bg-[#0B1120]/88 p-4 sm:p-6 backdrop-blur-sm"
        >
          <div
            onClick={(e) => e.stopPropagation()}
            className="flex max-h-[94vh] w-full max-w-6xl flex-col overflow-hidden rounded-2xl border border-white/15 bg-[#1C2026] shadow-2xl"
          >
            <div className="flex flex-wrap items-center justify-between gap-3 border-b border-white/10 px-5 py-3.5">
              <div className="min-w-0">
                <div className="flex items-center gap-2.5">
                  <h3 className="truncate font-display text-base font-bold text-white">
                    {activeLightbox.title}
                  </h3>
                  {activeLightbox.badge ? (
                    <span className="rounded-md bg-white/10 px-2 py-0.5 font-mono text-[11px] font-medium text-sky-300">
                      {activeLightbox.badge}
                    </span>
                  ) : null}
                </div>
                {activeLightbox.menuPath ? (
                  <p className="mt-0.5 truncate font-mono text-xs text-slate-400">
                    {activeLightbox.menuPath}
                  </p>
                ) : null}
              </div>

              <div className="flex items-center gap-2">
                {lightboxItems.length > 1 ? (
                  <div className="flex items-center gap-1.5 pr-2">
                    <button
                      type="button"
                      onClick={() =>
                        setLightboxIndex(
                          (lightboxIndex - 1 + lightboxItems.length) % lightboxItems.length
                        )
                      }
                      aria-label="Previous tool screenshot"
                      className="rounded-lg border border-white/15 bg-white/5 p-1.5 text-slate-200 hover:bg-white/15"
                    >
                      <ChevronLeft className="h-4 w-4" aria-hidden="true" />
                    </button>
                    <span className="font-mono text-xs text-slate-300 tabular-nums">
                      {lightboxIndex + 1} / {lightboxItems.length}
                    </span>
                    <button
                      type="button"
                      onClick={() => setLightboxIndex((lightboxIndex + 1) % lightboxItems.length)}
                      aria-label="Next tool screenshot"
                      className="rounded-lg border border-white/15 bg-white/5 p-1.5 text-slate-200 hover:bg-white/15"
                    >
                      <ChevronRight className="h-4 w-4" aria-hidden="true" />
                    </button>
                  </div>
                ) : null}
                <button
                  type="button"
                  onClick={() => setLightboxIndex(null)}
                  aria-label="Close tool screenshot preview"
                  className="rounded-lg border border-white/15 bg-white/5 p-1.5 text-slate-200 hover:bg-white/15"
                >
                  <X className="h-4 w-4" aria-hidden="true" />
                </button>
              </div>
            </div>

            <div className="flex-1 overflow-auto bg-[#14171C] p-3 sm:p-4">
              <img
                src={activeLightbox.image}
                alt={imageAlt(activeLightbox.image, activeLightbox.imageAlt, activeLightbox.title)}
                referrerPolicy="no-referrer"
                className="mx-auto max-h-[72vh] w-auto rounded-lg border border-white/10 object-contain shadow-lg"
              />
            </div>

            <div className="border-t border-white/10 bg-[#181B21] px-5 py-3 text-xs leading-relaxed text-slate-300">
              <ImageProvenance src={activeLightbox.image} overlay={false} /><br />{activeLightbox.description}
            </div>
          </div>
        </div>
      ) : null}
    </section>
  );
}
