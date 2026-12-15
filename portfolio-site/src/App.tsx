import { useMemo, useState, useEffect } from 'react';
import { Search, SlidersHorizontal, ArrowUpDown } from 'lucide-react';
import { PROJECTS } from './data/portfolioData';
import type { PrivateMetricsMap, ProjectCategory, ProjectDossier, ProjectSortMode } from './types/portfolio';
import {
  filterAndSortProjects,
  mergePrivateMetrics,
  calculatePortfolioSummary,
  type ProjectFilterCategory,
} from './utils/portfolioLogic';
import { Header } from './components/Header';
import { Hero } from './components/Hero';
import { ShippedTrackRecord } from './components/ShippedTrackRecord';
import { DemolitionDemoSection } from './components/DemolitionDemoSection';
import { ProjectCard } from './components/ProjectCard';
import { ProjectModal } from './components/ProjectModal';
import { ToolsAndSystems } from './components/ToolsAndSystems';
import { ExperienceAndSkills } from './components/ExperienceAndSkills';
import { ContactFooter } from './components/ContactFooter';
import { CORE_SKILLS, TOOL_GROUPS, GAME_SYSTEMS } from './data/portfolioData';

const LOCAL_STORAGE_KEY = 'kalyan_portfolio_private_metrics_v1';

export default function App() {
  const [privateOverrides, setPrivateOverrides] = useState<PrivateMetricsMap>(() => {
    if (typeof window === 'undefined') return {};
    try {
      const saved = window.localStorage.getItem(LOCAL_STORAGE_KEY);
      return saved ? JSON.parse(saved) : {};
    } catch {
      return {};
    }
  });

  const [selectedCategory, setSelectedCategory] = useState<'all' | ProjectCategory>('all');
  const [searchQuery, setSearchQuery] = useState('');
  const [sortBy, setSortBy] = useState<ProjectSortMode>('recruiter-priority');
  const [selectedSkill, setSelectedSkill] = useState<string | null>(null);
  const [selectedProject, setSelectedProject] = useState<ProjectDossier | null>(null);

  useEffect(() => {
    try {
      window.localStorage.setItem(LOCAL_STORAGE_KEY, JSON.stringify(privateOverrides));
    } catch {
      // ignore quota / storage errors
    }
  }, [privateOverrides]);

  const mergedProjects = useMemo(
    () => mergePrivateMetrics(PROJECTS, privateOverrides),
    [privateOverrides]
  );

  const selectedSkillProjectIds = useMemo(() => {
    if (!selectedSkill) return null;
    const skillObj = CORE_SKILLS.find((s) => s.name === selectedSkill);
    return skillObj ? skillObj.relatedProjectIds : null;
  }, [selectedSkill]);

  const filteredProjects = useMemo(
    () =>
      filterAndSortProjects(mergedProjects, {
        category: selectedCategory,
        query: searchQuery,
        sortBy,
        skillProjectIds: selectedSkillProjectIds,
      }),
    [mergedProjects, selectedCategory, searchQuery, sortBy, selectedSkillProjectIds]
  );

  const summary = useMemo(
    () => calculatePortfolioSummary(PROJECTS, TOOL_GROUPS, GAME_SYSTEMS),
    []
  );

  return (
    <div className="min-h-screen bg-[#E9EEF4] text-[#0F172A] font-sans antialiased selection:bg-[#2563EB] selection:text-white">
      {/* Neomorphic Header */}
      <Header />

      <main id="main-content">
        {/* Hero Section */}
        <Hero />

        {/* Shipped Track Record (Section 01) */}
        <ShippedTrackRecord
          projects={mergedProjects}
          privateOverrides={privateOverrides}
          onSaveOverrides={setPrivateOverrides}
          onResetOverrides={() => setPrivateOverrides({})}
          onOpenProject={setSelectedProject}
        />

        {/* Live 3D Demolition Sandbox (Section 02) */}
        <DemolitionDemoSection />

        {/* Project Dossiers (Section 03) */}
        <section id="projects" className="scroll-mt-16 border-b border-[#D5DEE9] neo-canvas">
          <div className="w-full px-4 sm:px-6 lg:px-8 py-16">
            <div className="flex flex-wrap items-end justify-between gap-6">
              <div className="max-w-2xl">
                <p className="text-xs font-semibold text-[#1D4ED8]">03. Project Dossiers &amp; Case Studies</p>
                <h2 className="mt-2 font-display text-3xl font-bold tracking-tight text-[#0F172A] [text-wrap:balance]">
                  Production games, rapid studio prototypes, and native developer tools
                </h2>
                <p className="mt-3 text-sm leading-relaxed text-[#334155]">
                  Every dossier breaks down the exact technical stack, architecture trade-offs,
                  commercial context, and measurable outcomes delivered across {summary.totalProjects} shipped
                  and production-grade projects.
                </p>
              </div>

              {/* Category Filter Tabs */}
              <div
                role="tablist"
                aria-label="Project categories"
                className="neo-inset flex flex-wrap items-center gap-1 rounded-2xl p-1.5"
              >
                {[
                  { id: 'all', label: `All Projects (${summary.totalProjects})` },
                  { id: 'shipped-games', label: `Shipped Games (${summary.shippedGamesCount})` },
                  { id: 'wip-games', label: `Studio Prototypes (${summary.wipGamesCount})` },
                  { id: 'tools', label: `Tools & Apps (${summary.toolsCount})` },
                ].map((tab) => (
                  <button
                    key={tab.id}
                    type="button"
                    role="tab"
                    aria-selected={selectedCategory === tab.id}
                    onClick={() => setSelectedCategory(tab.id as ProjectFilterCategory)}
                    className={`rounded-xl px-3.5 py-2 text-xs font-semibold transition-all whitespace-nowrap shrink-0 ${
                      selectedCategory === tab.id
                        ? 'neo-seg-active text-[#1D4ED8]'
                        : 'text-[#475569] hover:text-[#0F172A]'
                    }`}
                  >
                    {tab.label}
                  </button>
                ))}
              </div>
            </div>

            {/* Filter & Search Bar */}
            <div className="mt-8 flex flex-wrap items-center justify-between gap-4 border-b border-[#D5DEE9] pb-6">
              <div className="relative flex-1 min-w-[260px] max-w-md">
                <Search
                  className="pointer-events-none absolute top-1/2 left-3.5 h-4 w-4 -translate-y-1/2 text-[#475569]"
                  aria-hidden="true"
                />
                <label htmlFor="project-search" className="sr-only">
                  Search projects by title, stack, or impact
                </label>
                <input
                  id="project-search"
                  type="search"
                  value={searchQuery}
                  onChange={(e) => setSearchQuery(e.target.value)}
                  placeholder="Filter by tech stack, engine, or design choice (e.g. Unity, DOTween, Android)..."
                  className="neo-input w-full rounded-xl py-2.5 pr-4 pl-10 text-xs text-[#0F172A] placeholder:text-[#64748B]"
                />
              </div>

              <div className="flex flex-wrap items-center gap-3">
                {selectedSkill ? (
                  <div className="neo-raised inline-flex items-center gap-2 rounded-xl px-3 py-2 text-xs font-semibold text-[#1D4ED8]">
                    <span>Filtered by: {selectedSkill}</span>
                    <button
                      type="button"
                      onClick={() => setSelectedSkill(null)}
                      className="neo-button rounded-md px-1.5 py-0.5 text-[11px] text-[#0F172A]"
                    >
                      Clear
                    </button>
                  </div>
                ) : null}

                <div className="flex items-center gap-2">
                  <ArrowUpDown className="h-3.5 w-3.5 text-[#475569]" aria-hidden="true" />
                  <label htmlFor="sort-select" className="text-xs font-medium text-[#475569]">
                    Sort:
                  </label>
                  <select
                    id="sort-select"
                    value={sortBy}
                    onChange={(e) => setSortBy(e.target.value as ProjectSortMode)}
                    className="neo-input rounded-xl px-3 py-2 text-xs font-semibold text-[#0F172A]"
                  >
                    <option value="recruiter-priority">Recruiter Priority</option>
                    <option value="games-first">Games First</option>
                    <option value="tools-first">Tools First</option>
                  </select>
                </div>

                <span className="font-mono text-xs font-medium text-[#475569] tabular-nums whitespace-nowrap">
                  Showing {filteredProjects.length} of {PROJECTS.length}
                </span>
              </div>
            </div>

            {/* Project Cards Grid */}
            {filteredProjects.length === 0 ? (
              <div className="neo-card mt-8 rounded-2xl p-12 text-center">
                <p className="font-display text-lg font-bold text-[#0F172A]">No projects match your filter criteria.</p>
                <p className="mt-2 text-xs text-[#475569]">Try clearing your search query or selecting a different category tab.</p>
                <button
                  type="button"
                  onClick={() => {
                    setSelectedCategory('all');
                    setSearchQuery('');
                    setSelectedSkill(null);
                  }}
                  className="neo-button mt-4 rounded-xl px-4 py-2 text-xs font-semibold text-[#1D4ED8]"
                >
                  Reset All Filters
                </button>
              </div>
            ) : (
              <div className="mt-8 space-y-6">
                {filteredProjects.map((project) => (
                  <ProjectCard
                    key={project.id}
                    project={project}
                    onOpenCaseStudy={setSelectedProject}
                  />
                ))}
              </div>
            )}
          </div>
        </section>

        {/* Tools and Systems (Section 04) */}
        <ToolsAndSystems />

        {/* Experience and Skills (Section 05) */}
        <ExperienceAndSkills
          selectedSkill={selectedSkill}
          onSelectSkill={setSelectedSkill}
        />
      </main>

      {/* Contact Footer (Section 06) */}
      <ContactFooter projects={mergedProjects} />

      {/* Project Case Study Modal */}
      <ProjectModal
        project={selectedProject}
        onClose={() => setSelectedProject(null)}
      />
    </div>
  );
}
