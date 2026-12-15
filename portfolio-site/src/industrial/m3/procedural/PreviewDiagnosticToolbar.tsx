import { useEffect, useRef, useState } from "react";
import {
  ChevronDown,
  ChevronUp,
  Columns2,
  Eye,
  Layers,
  Map,
  RefreshCw,
} from "lucide-react";
import {
  ROAD_INSPECTION_VIEWS,
  type InspectionViewId,
  type LiveRenderTelemetry,
  type PreviewMode,
  type RoadComparisonStats,
} from "./RoadGeometryPreviewLayer";

export type { PreviewMode, InspectionViewId };

export interface PreviewDiagnosticToolbarProps {
  mode: PreviewMode;
  onModeChange: (mode: PreviewMode) => void;
  splitRatio: number;
  onSplitRatioChange: (ratio: number) => void;
  inspectionView: InspectionViewId;
  onInspectionViewChange: (view: InspectionViewId) => void;
  showDiagnostics: boolean;
  onToggleDiagnostics: (show: boolean) => void;
  onOpenProceduralModal: () => void;
  qualityPreset: string;
  telemetry: LiveRenderTelemetry;
  roadStats: RoadComparisonStats;
}

const INSPECTION_ORDER: InspectionViewId[] = [
  "live",
  "cinematic",
  "topdown",
  "intersection",
  "curve",
  "sidewalk",
  "crossing",
  "ground",
];

function formatCompact(n: number): string {
  if (n >= 1_000_000) return `${(n / 1_000_000).toFixed(2)}M`;
  if (n >= 1_000) return `${(n / 1_000).toFixed(1)}k`;
  return String(n);
}

export function PreviewDiagnosticToolbar({
  mode,
  onModeChange,
  splitRatio,
  onSplitRatioChange,
  inspectionView,
  onInspectionViewChange,
  showDiagnostics,
  onToggleDiagnostics,
  onOpenProceduralModal,
  qualityPreset,
  telemetry,
  roadStats,
}: PreviewDiagnosticToolbarProps) {
  const [collapsed, setCollapsed] = useState(false);
  const draggingRef = useRef(false);
  const overlayRef = useRef<HTMLDivElement | null>(null);

  // Fast keyboard A/B flip (B key) preserving exact camera framing
  useEffect(() => {
    const onKeyDown = (e: KeyboardEvent) => {
      const tag = (e.target as HTMLElement | null)?.tagName;
      if (tag === "INPUT" || tag === "SELECT" || tag === "TEXTAREA") return;
      if (e.metaKey || e.ctrlKey || e.altKey) return;
      if (e.key.toLowerCase() === "b") {
        onModeChange(mode === "proposed" ? "current" : "proposed");
      }
    };
    window.addEventListener("keydown", onKeyDown);
    return () => window.removeEventListener("keydown", onKeyDown);
  }, [mode, onModeChange]);

  const handleFlipAB = () => {
    onModeChange(mode === "proposed" ? "current" : "proposed");
  };

  const updateSplitFromClientX = (clientX: number) => {
    const host = overlayRef.current;
    if (!host) return;
    const rect = host.getBoundingClientRect();
    if (rect.width <= 0) return;
    const next = Math.max(0.06, Math.min(0.94, (clientX - rect.left) / rect.width));
    onSplitRatioChange(next);
  };

  const activeViewSpec =
    inspectionView === "live" ? null : ROAD_INSPECTION_VIEWS[inspectionView];

  return (
    <>
      {/* Full-viewport interactive split-compare divider overlay */}
      {mode === "side-by-side" && (
        <div
          ref={overlayRef}
          className="absolute inset-0 z-30 pointer-events-none select-none"
          aria-label="Split road comparison overlay"
        >
          {/* Left & right side identification labels */}
          <div className="absolute bottom-24 left-4 px-2.5 py-1 rounded bg-[#15181b]/90 border border-[#323a40] text-[11px] font-semibold text-[#d5dce2] tracking-wide">
            Current Road System
          </div>
          <div className="absolute bottom-24 right-4 px-2.5 py-1 rounded bg-[#15181b]/90 border border-[#d96a1f]/70 text-[11px] font-semibold text-[#f8d7be] tracking-wide">
            Proposed Road Overhaul
          </div>

          {/* Vertical wipe line + draggable handle */}
          <div
            className="absolute top-0 bottom-0 -translate-x-1/2 pointer-events-auto cursor-ew-resize group flex items-center justify-center"
            style={{ left: `${splitRatio * 100}%`, width: "28px" }}
            role="slider"
            aria-label="Drag to compare Current vs Proposed road geometry"
            aria-valuemin={6}
            aria-valuemax={94}
            aria-valuenow={Math.round(splitRatio * 100)}
            tabIndex={0}
            onPointerDown={(e) => {
              e.stopPropagation();
              draggingRef.current = true;
              (e.currentTarget as HTMLElement).setPointerCapture(e.pointerId);
              updateSplitFromClientX(e.clientX);
            }}
            onPointerMove={(e) => {
              if (!draggingRef.current) return;
              e.stopPropagation();
              updateSplitFromClientX(e.clientX);
            }}
            onPointerUp={(e) => {
              if (!draggingRef.current) return;
              draggingRef.current = false;
              (e.currentTarget as HTMLElement).releasePointerCapture(e.pointerId);
            }}
            onKeyDown={(e) => {
              if (e.key === "ArrowLeft") onSplitRatioChange(Math.max(0.06, splitRatio - 0.04));
              if (e.key === "ArrowRight") onSplitRatioChange(Math.min(0.94, splitRatio + 0.04));
            }}
          >
            <div className="w-[2px] h-full bg-[#e67e36] shadow-[0_0_8px_rgba(0,0,0,0.65)]" />
            <div className="absolute top-1/2 -translate-y-1/2 px-2 py-1.5 rounded-md bg-[#181c1f] border border-[#e67e36] text-[#f4f7f9] shadow-xl flex items-center gap-1 text-[10px] font-semibold whitespace-nowrap">
              <Columns2 size={12} aria-hidden="true" />
              <span>Drag</span>
            </div>
          </div>
        </div>
      )}

      {/* Centered, non-overlapping Road Preview Dock directly below the slim top HUD row */}
      <div
        className="absolute top-[56px] left-1/2 -translate-x-1/2 z-40 pointer-events-auto max-w-[min(980px,96vw)]"
        onPointerDown={(e) => e.stopPropagation()}
        onWheel={(e) => e.stopPropagation()}
      >
        {collapsed ? (
          <button
            type="button"
            onClick={() => setCollapsed(false)}
            className="flex items-center gap-2 px-3 py-1.5 rounded-lg bg-[#171b1e]/95 border border-[#364047] text-[#e6edf2] text-xs font-medium shadow-lg hover:border-[#d96a1f] transition-colors whitespace-nowrap"
          >
            <Layers size={13} aria-hidden="true" />
            <span>Road Geometry Preview: {mode === "side-by-side" ? "Split Compare" : mode === "proposed" ? "Proposed" : "Current"}</span>
            <ChevronDown size={13} aria-hidden="true" />
          </button>
        ) : (
          <div className="rounded-xl bg-[#161a1d]/95 border border-[#343e45] shadow-2xl text-[#e2e8ed] overflow-hidden">
            {/* Primary Control Strip */}
            <div className="px-3 py-2 flex flex-wrap items-center gap-2.5 text-xs">
              <div className="flex items-center gap-1.5 shrink-0">
                <span className="text-[11px] font-medium text-[#9aa7b2] whitespace-nowrap">
                  Road Geometry Preview
                </span>
                <div
                  className="inline-flex rounded-lg bg-[#0f1214] p-0.5 border border-[#2c343a]"
                  role="group"
                  aria-label="Road Geometry Preview Mode"
                >
                  {(
                    [
                      ["current", "Current"],
                      ["proposed", "Proposed"],
                      ["side-by-side", "Side-by-side"],
                    ] as const
                  ).map(([id, label]) => (
                    <button
                      key={id}
                      type="button"
                      onClick={() => onModeChange(id)}
                      className={`px-2.5 py-1 rounded-md text-xs font-medium transition-colors whitespace-nowrap ${
                        mode === id
                          ? "bg-[#d96a1f] text-white"
                          : "text-[#aeb9c2] hover:text-white hover:bg-[#1f2529]"
                      }`}
                    >
                      {label}
                    </button>
                  ))}
                </div>
              </div>

              <button
                type="button"
                onClick={handleFlipAB}
                title="Instant A/B flip between Current and Proposed (Shortcut: B)"
                className="flex items-center gap-1.5 px-2.5 py-1 rounded-md bg-[#22282d] hover:bg-[#2c343a] border border-[#3a444c] text-[#edf2f6] text-xs font-medium transition-colors whitespace-nowrap shrink-0"
              >
                <RefreshCw size={12} aria-hidden="true" />
                <span>A/B Flip</span>
              </button>

              <div className="h-4 w-px bg-[#2e373d] hidden sm:block" />

              {/* Diagnostics Overlay Toggle */}
              <button
                type="button"
                onClick={() => onToggleDiagnostics(!showDiagnostics)}
                aria-pressed={showDiagnostics}
                className={`flex items-center gap-1.5 px-2.5 py-1 rounded-md border text-xs font-medium transition-colors whitespace-nowrap shrink-0 ${
                  showDiagnostics
                    ? "bg-[#1f323d] border-[#38bdf8] text-[#bfe9ff]"
                    : "bg-[#22282d] border-[#3a444c] text-[#c5d0d8] hover:text-white"
                }`}
              >
                <Eye size={12} aria-hidden="true" />
                <span>Overlay</span>
              </button>

              {/* Procedural Settlement Inspector Modal Trigger */}
              <button
                type="button"
                onClick={onOpenProceduralModal}
                className="flex items-center gap-1.5 px-2.5 py-1 rounded-md bg-[#22282d] hover:bg-[#2c343a] border border-[#3a444c] text-[#d7e0e7] text-xs font-medium transition-colors whitespace-nowrap shrink-0"
              >
                <Map size={12} aria-hidden="true" />
                <span>Settlement Seeds</span>
              </button>

              <button
                type="button"
                onClick={() => setCollapsed(true)}
                title="Collapse Road Preview bar"
                aria-label="Collapse Road Preview bar"
                className="ml-auto p-1 rounded hover:bg-[#252c31] text-[#9aa7b2] hover:text-white transition-colors"
              >
                <ChevronUp size={14} aria-hidden="true" />
              </button>
            </div>

            {/* Curated Inspection Camera Strip */}
            <div className="px-3 py-1.5 border-t border-[#273036] bg-[#13171a] flex flex-wrap items-center gap-1.5 text-[11px]">
              <span className="text-[#8e9ca7] font-medium mr-1 whitespace-nowrap">
                Inspect View:
              </span>
              {INSPECTION_ORDER.map((id) => {
                const label = id === "live" ? "Live Camera" : ROAD_INSPECTION_VIEWS[id].shortLabel;
                const active = inspectionView === id;
                return (
                  <button
                    key={id}
                    type="button"
                    onClick={() => onInspectionViewChange(id)}
                    className={`px-2 py-0.5 rounded text-[11px] font-medium transition-colors whitespace-nowrap ${
                      active
                        ? "bg-[#2d3840] text-white border border-[#5a6c79]"
                        : "text-[#9aa7b2] hover:text-white hover:bg-[#1e2428] border border-transparent"
                    }`}
                  >
                    {label}
                  </button>
                );
              })}
            </div>

            {/* Active Camera Description & Diagnostics Legend */}
            {(activeViewSpec || showDiagnostics) && (
              <div className="px-3 py-1.5 border-t border-[#232b30] bg-[#14181b] flex flex-wrap items-center justify-between gap-2 text-[11px] text-[#aebbc5]">
                {activeViewSpec && (
                  <span className="truncate">
                    <strong className="text-[#eef3f7] font-medium">{activeViewSpec.label}:</strong>{" "}
                    {activeViewSpec.description}
                  </span>
                )}
                {showDiagnostics && (
                  <div className="flex items-center gap-3 text-[10px] text-[#c5d0d8] shrink-0">
                    <span className="flex items-center gap-1">
                      <span className="inline-block w-2.5 h-0.5 bg-[#38bdf8]" /> Splines
                    </span>
                    <span className="flex items-center gap-1">
                      <span className="inline-block w-2.5 h-0.5 bg-[#f59e0b]" /> Fillets
                    </span>
                    <span className="flex items-center gap-1">
                      <span className="inline-block w-2.5 h-0.5 bg-[#34d399]" /> Sidewalks
                    </span>
                    <span className="flex items-center gap-1">
                      <span className="inline-block w-2.5 h-0.5 bg-[#e879f9]" /> Crossings
                    </span>
                    <span className="flex items-center gap-1">
                      <span className="inline-block w-2.5 h-0.5 bg-[#fb923c]" /> Hero Zone
                    </span>
                  </div>
                )}
              </div>
            )}

            {/* Live Measured Telemetry & Current vs Proposed Mesh Delta */}
            <div className="px-3 py-1.5 border-t border-[#232b30] bg-[#101416] flex flex-wrap items-center gap-x-3 gap-y-1 text-[11px] text-[#98a6b2] font-mono tabular-nums">
              <span>
                <strong className="text-[#edf2f6]">{telemetry.fps}</strong> fps ({telemetry.frameTimeMs.toFixed(1)} ms)
              </span>
              <span aria-hidden="true">·</span>
              <span>
                Scene <strong className="text-[#edf2f6]">{telemetry.drawCalls}</strong> calls /{" "}
                <strong className="text-[#edf2f6]">{formatCompact(telemetry.triangles)}</strong> tris
              </span>
              <span aria-hidden="true">·</span>
              <span>
                Road Current{" "}
                <strong className="text-[#cbd5dd]">
                  {formatCompact(roadStats.currentTriangles)}
                </strong>{" "}
                tris ({roadStats.currentDrawCalls} layers)
              </span>
              <span aria-hidden="true">vs</span>
              <span>
                Proposed{" "}
                <strong className="text-[#f3ad7c]">
                  {formatCompact(roadStats.proposedTriangles)}
                </strong>{" "}
                tris ({roadStats.proposedDrawCalls} layers · {roadStats.filletCount} fillets ·{" "}
                {roadStats.crosswalkCount} crossings · {roadStats.gullyCount} gullies)
              </span>
              <span className="ml-auto text-[#7c8a96] font-sans">
                Quality: {qualityPreset}
              </span>
            </div>
          </div>
        )}
      </div>
    </>
  );
}
