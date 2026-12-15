import type {
  GameSystem,
  PrivateMetricsMap,
  ProjectCategory,
  ProjectDossier,
  ProjectSortMode,
  ToolGroup,
} from '../types/portfolio';

export type ProjectFilterCategory = 'all' | ProjectCategory;

export interface ProjectFilterOptions {
  category: ProjectFilterCategory;
  query: string;
  sortBy: ProjectSortMode;
  skillProjectIds?: string[] | null;
}

export function filterAndSortProjects(
  projects: readonly ProjectDossier[],
  options: ProjectFilterOptions
): ProjectDossier[] {
  const normalizedQuery = options.query.trim().toLowerCase();

  const filtered = projects.filter((project) => {
    if (options.category !== 'all' && project.category !== options.category) {
      return false;
    }

    if (options.skillProjectIds && options.skillProjectIds.length > 0) {
      if (!options.skillProjectIds.includes(project.id)) {
        return false;
      }
    }

    if (!normalizedQuery) {
      return true;
    }

    const searchableHaystack = [
      project.name,
      project.subtitle,
      project.statusLabel,
      project.platform,
      project.role,
      project.summary,
      project.commercial.studioOrContext,
      project.commercial.monetizationModel,
      ...project.technicalStack,
      ...project.designChoices,
      ...project.quantifiableImpact,
      ...project.capabilities,
    ]
      .join(' ')
      .toLowerCase();

    return searchableHaystack.includes(normalizedQuery);
  });

  const sorted = [...filtered];

  if (options.sortBy === 'games-first') {
    const categoryOrder: Record<ProjectCategory, number> = {
      'shipped-games': 0,
      'wip-games': 1,
      tools: 2,
    };
    sorted.sort(
      (a, b) =>
        categoryOrder[a.category] - categoryOrder[b.category] ||
        a.priorityRank - b.priorityRank
    );
  } else if (options.sortBy === 'tools-first') {
    const categoryOrder: Record<ProjectCategory, number> = {
      tools: 0,
      'shipped-games': 1,
      'wip-games': 2,
    };
    sorted.sort(
      (a, b) =>
        categoryOrder[a.category] - categoryOrder[b.category] ||
        a.priorityRank - b.priorityRank
    );
  } else {
    sorted.sort((a, b) => a.priorityRank - b.priorityRank);
  }

  return sorted;
}

export interface ToolFilterOptions {
  status: string;
  query: string;
}

export function filterEditorToolGroups(
  groups: readonly ToolGroup[],
  options: ToolFilterOptions
): ToolGroup[] {
  const normalizedQuery = options.query.trim().toLowerCase();

  return groups
    .map((group) => {
      const matchingTools = group.tools.filter((tool) => {
        if (options.status !== 'All' && tool.status !== options.status) {
          return false;
        }
        if (!normalizedQuery) {
          return true;
        }
        const text = `${tool.title} ${tool.description} ${tool.status} ${group.title} ${group.eyebrow}`.toLowerCase();
        return text.includes(normalizedQuery);
      });

      return {
        ...group,
        tools: matchingTools,
      };
    })
    .filter((group) => group.tools.length > 0);
}

export function mergePrivateMetrics(
  projects: readonly ProjectDossier[],
  overrides: PrivateMetricsMap
): ProjectDossier[] {
  return projects.map((project) => {
    const custom = overrides[project.id];
    if (!custom) {
      return project;
    }

    const revenue = custom.revenue?.trim();
    const installsOrUsers = custom.installsOrUsers?.trim();
    const retentionOrNote = custom.retentionOrNote?.trim();

    if (!revenue && !installsOrUsers && !retentionOrNote) {
      return project;
    }

    const customSummaryParts = [
      revenue ? `Revenue: ${revenue}` : null,
      installsOrUsers ? `Reach: ${installsOrUsers}` : null,
      retentionOrNote ? retentionOrNote : null,
    ].filter(Boolean);

    const updatedImpact = [
      `Disclosed Commercial Figures: ${customSummaryParts.join(' · ')}`,
      ...project.quantifiableImpact,
    ];

    return {
      ...project,
      commercial: {
        ...project.commercial,
        revenueOrReachDefault: customSummaryParts.join(' · '),
        revenueNote: 'Custom private figures applied locally in this session.',
      },
      quantifiableImpact: updatedImpact,
    };
  });
}

export interface PortfolioSummaryCounts {
  totalProjects: number;
  shippedGamesCount: number;
  wipGamesCount: number;
  toolsCount: number;
  totalEditorUtilities: number;
  productionUtilitiesCount: number;
  totalGameSystems: number;
}

export function calculatePortfolioSummary(
  projects: readonly ProjectDossier[],
  toolGroups: readonly ToolGroup[],
  systems: readonly GameSystem[]
): PortfolioSummaryCounts {
  const allUtilities = toolGroups.flatMap((group) => group.tools);

  return {
    totalProjects: projects.length,
    shippedGamesCount: projects.filter((p) => p.category === 'shipped-games').length,
    wipGamesCount: projects.filter((p) => p.category === 'wip-games').length,
    toolsCount: projects.filter((p) => p.category === 'tools').length,
    totalEditorUtilities: allUtilities.length,
    productionUtilitiesCount: allUtilities.filter(
      (u) => u.status === 'Production' || u.status === 'Automatic'
    ).length,
    totalGameSystems: systems.length,
  };
}

export function buildRecruiterSummaryText(
  projects: readonly ProjectDossier[],
  candidateName: string,
  email: string
): string {
  const header = [
    `${candidateName} — Senior Game & Tools Engineer`,
    `Contact: ${email}`,
    `Portfolio & Live 3D Demo: https://kalyanasundaramv.github.io/`,
    `Portfolio Summary: Technical Stacks, Design Choices & Quantifiable Impact`,
    '',
  ];

  const entries = projects.map((p) => {
    return [
      `${p.index}. ${p.name} (${p.statusLabel} · ${p.platform})`,
      `   Role: ${p.role} (${p.timeframe})`,
      `   Tech Stack: ${p.technicalStack.join(' / ')}`,
      `   Design Choices:`,
      ...p.designChoices.map((d) => `     - ${d}`),
      `   Quantifiable Impact & Commercial Outcome:`,
      `     - Commercial / Monetization: ${p.commercial.monetizationModel} (${p.commercial.revenueOrReachDefault})`,
      ...p.quantifiableImpact.map((i) => `     - ${i}`),
      '',
    ].join('\n');
  });

  return [...header, ...entries].join('\n');
}
