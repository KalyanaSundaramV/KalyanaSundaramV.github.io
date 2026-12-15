export type ProjectCategory = 'shipped-games' | 'wip-games' | 'tools';

export type ProjectSortMode = 'recruiter-priority' | 'games-first' | 'tools-first';

export interface MetricItem {
  label: string;
  value: string;
  context?: string;
}

export interface CaseStudySection {
  kicker: string;
  title: string;
  body: string;
}

export interface CommercialOutcome {
  releaseStage: 'Shipped / Published' | 'Studio Production' | 'Prototype to Production' | 'Active Vertical Slice' | 'Local-First MVP' | 'Internal Production Tool';
  studioOrContext: string;
  monetizationModel: string;
  revenueOrReachDefault: string;
  revenueNote: string;
  teamScale: string;
}

export interface ProjectDossier {
  id: string;
  index: string;
  name: string;
  subtitle: string;
  category: ProjectCategory;
  priorityRank: number;
  statusLabel: string;
  platform: string;
  role: string;
  timeframe: string;
  image: string;
  imageAlt: string;
  summary: string;
  longSummary: string;
  technicalStack: string[];
  designChoices: string[];
  quantifiableImpact: string[];
  commercial: CommercialOutcome;
  metrics: MetricItem[];
  capabilities: string[];
  caseStudySections: CaseStudySection[];
  notice?: string;
  interactiveDemo?: 'ledgerpulse-neo' | 'destruction-pipeline';
}

export interface PrivateMetricOverride {
  revenue?: string;
  installsOrUsers?: string;
  retentionOrNote?: string;
}

export type PrivateMetricsMap = Record<string, PrivateMetricOverride>;

export interface ToolSuite {
  slug: string;
  category: string;
  title: string;
  problem: string;
  solution: string;
  technologies: string[];
  result: string;
  image?: string;
  imageAlt?: string;
}

export interface EditorUtility {
  title: string;
  description: string;
  status: 'Production' | 'Automatic' | 'Debug' | 'Partial' | 'Legacy';
  image?: string;
  imageAlt?: string;
  menuPath?: string;
}

export interface ToolGroup {
  slug: string;
  eyebrow: string;
  title: string;
  description: string;
  tools: EditorUtility[];
}

export interface GameSystem {
  slug: string;
  category: string;
  title: string;
  summary: string;
  problem: string;
  solution: string;
  result: string;
  technologies: string[];
}

export interface ExperienceEntry {
  when: string;
  title: string;
  company: string;
  summary: string;
  highlights: string[];
  projects: string[];
}

export interface SkillItem {
  name: string;
  description: string;
  relatedProjectIds: string[];
}

export interface PipelineStage {
  step: string;
  name: string;
  items: string[];
  engineeringNote: string;
}
