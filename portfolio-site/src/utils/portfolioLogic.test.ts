import test from 'node:test';
import assert from 'node:assert/strict';
import { GAME_SYSTEMS, PROJECTS, TOOL_GROUPS } from '../data/portfolioData';
import {
  buildRecruiterSummaryText,
  calculatePortfolioSummary,
  filterAndSortProjects,
  filterEditorToolGroups,
  mergePrivateMetrics,
} from './portfolioLogic';

test('filterAndSortProjects puts shipped games first in recruiter-priority mode', () => {
  const result = filterAndSortProjects(PROJECTS, {
    category: 'all',
    query: '',
    sortBy: 'recruiter-priority',
  });

  assert.equal(result.length, PROJECTS.length);
  assert.equal(result[0].id, 'king-cube');
  assert.equal(result[1].id, 'ludo-hero');
  assert.equal(result[2].id, 'bombay-play-prototypes');
  assert.equal(result[3].id, 'ledgerpulse');
});

test('filterAndSortProjects filters by category and matches design choices like neomorphism', () => {
  const toolsOnly = filterAndSortProjects(PROJECTS, {
    category: 'tools',
    query: 'neomorphic',
    sortBy: 'recruiter-priority',
  });

  assert.equal(toolsOnly.length, 1);
  assert.equal(toolsOnly[0].id, 'ledgerpulse');
});

test('filterAndSortProjects respects tools-first sorting without mutating input', () => {
  const firstOriginalId = PROJECTS[0].id;
  const result = filterAndSortProjects(PROJECTS, {
    category: 'all',
    query: '',
    sortBy: 'tools-first',
  });

  assert.equal(result[0].category, 'tools');
  assert.equal(PROJECTS[0].id, firstOriginalId);
});

test('filterEditorToolGroups filters utilities by status and search text', () => {
  const fractureTools = filterEditorToolGroups(TOOL_GROUPS, {
    status: 'All',
    query: 'fracture',
  });

  const flatCount = fractureTools.reduce((acc, g) => acc + g.tools.length, 0);
  assert.ok(flatCount >= 2, 'Expected at least 2 fracture-related utilities');

  const autoOnly = filterEditorToolGroups(TOOL_GROUPS, {
    status: 'Automatic',
    query: '',
  });
  const autoCount = autoOnly.reduce((acc, g) => acc + g.tools.length, 0);
  assert.equal(autoCount, 2);
});

test('mergePrivateMetrics applies trimmed overrides without mutating base projects', () => {
  const originalRevenueText = PROJECTS[0].commercial.revenueOrReachDefault;
  const merged = mergePrivateMetrics(PROJECTS, {
    'king-cube': {
      revenue: '  $4,200 AdMob  ',
      installsOrUsers: '35,000+ installs',
      retentionOrNote: '32% D1 retention',
    },
    'ludo-hero': {
      revenue: '   ',
    },
  });

  assert.equal(PROJECTS[0].commercial.revenueOrReachDefault, originalRevenueText);
  assert.match(merged[0].commercial.revenueOrReachDefault, /\$4,200 AdMob/);
  assert.match(merged[0].commercial.revenueOrReachDefault, /35,000\+ installs/);
  assert.match(merged[0].quantifiableImpact[0], /Disclosed Commercial Figures/);
  assert.equal(
    merged[1].commercial.revenueOrReachDefault,
    PROJECTS[1].commercial.revenueOrReachDefault
  );
});

test('calculatePortfolioSummary returns accurate counts across projects, utilities, and systems', () => {
  const summary = calculatePortfolioSummary(PROJECTS, TOOL_GROUPS, GAME_SYSTEMS);

  assert.equal(summary.totalProjects, 12);
  assert.equal(summary.shippedGamesCount, 3);
  assert.equal(summary.wipGamesCount, 2);
  assert.equal(summary.toolsCount, 7);
  assert.equal(summary.totalEditorUtilities, 39);
  assert.equal(summary.totalGameSystems, 12);
});

test('buildRecruiterSummaryText includes tech stacks, design choices, and impact for every project', () => {
  const text = buildRecruiterSummaryText(
    PROJECTS.slice(0, 4),
    'Kalyana Sundaram V',
    'kalyan.wired@gmail.com'
  );

  assert.match(text, /https:\/\/kalyanasundaramv\.github\.io\//);
  assert.match(text, /King Cube/);
  assert.match(text, /LedgerPulse/);
  assert.match(text, /Tech Stack:/);
  assert.match(text, /Design Choices:/);
  assert.match(text, /Quantifiable Impact & Commercial Outcome:/);
});
