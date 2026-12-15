import { useState, useMemo } from "react";
import { generateProceduralSettlement } from "./generator";
import type { ProceduralEnvironmentId, ProceduralSettlementCandidate } from "./types";

export interface ProceduralPreviewModalProps {
  isOpen: boolean;
  onClose: () => void;
  defaultEnvironmentId?: ProceduralEnvironmentId;
}

export function ProceduralPreviewModal({
  isOpen,
  onClose,
  defaultEnvironmentId = "industrial",
}: ProceduralPreviewModalProps) {
  const [envId, setEnvId] = useState<ProceduralEnvironmentId>(defaultEnvironmentId);
  const [seed, setSeed] = useState<number>(3301);
  const [candidate, setCandidate] = useState<ProceduralSettlementCandidate>(() =>
    generateProceduralSettlement(defaultEnvironmentId, 3301)
  );

  const handleRegenerate = (nextSeed = seed + 1) => {
    setSeed(nextSeed);
    setCandidate(generateProceduralSettlement(envId, nextSeed));
  };

  const handleEnvironmentChange = (nextEnv: ProceduralEnvironmentId) => {
    setEnvId(nextEnv);
    setSeed(3301);
    setCandidate(generateProceduralSettlement(nextEnv, 3301));
  };

  const handleStatusChange = (status: "approved" | "rejected") => {
    setCandidate(prev => ({ ...prev, status }));
  };

  const validation = candidate.validation;

  if (!isOpen) return null;

  return (
    <div className="fixed inset-0 z-50 flex items-center justify-center bg-black/70 backdrop-blur-sm p-4">
      <div className="bg-[#1e2224] border border-[#384146] rounded-xl shadow-2xl w-full max-w-3xl overflow-hidden text-[#e2e8f0] flex flex-col max-h-[90vh]">
        {/* Header */}
        <div className="px-6 py-4 bg-[#252a2d] border-b border-[#384146] flex items-center justify-between">
          <div>
            <h2 className="text-lg font-bold text-[#f1f5f9] tracking-wide">
              Procedural Settlement &amp; Road Pipeline (Phase 1 Preview)
            </h2>
            <p className="text-xs text-[#94a3b8]">
              Safe isolated candidate inspector for organic road networks, parcels, and validation.
            </p>
          </div>
          <button
            onClick={onClose}
            className="text-[#94a3b8] hover:text-white px-3 py-1 rounded bg-[#2d3438] hover:bg-[#384146] transition text-sm font-medium"
          >
            Close
          </button>
        </div>

        {/* Toolbar */}
        <div className="px-6 py-3 bg-[#22272a] border-b border-[#384146] flex flex-wrap items-center gap-4 text-sm">
          <div className="flex items-center gap-2">
            <span className="text-[#94a3b8] text-xs font-semibold uppercase">Environment:</span>
            <select
              value={envId}
              onChange={(e) => handleEnvironmentChange(e.target.value as ProceduralEnvironmentId)}
              className="bg-[#2d3438] border border-[#3f484d] text-white rounded px-2.5 py-1 text-xs focus:outline-none focus:border-[#d96a1f]"
            >
              <option value="industrial">Industrial District</option>
              <option value="homestead">Rural Homestead</option>
              <option value="village">Machiya Village</option>
              <option value="civic">Civic Square</option>
              <option value="metro">Metro Core</option>
            </select>
          </div>

          <div className="flex items-center gap-2">
            <span className="text-[#94a3b8] text-xs font-semibold uppercase">Seed:</span>
            <input
              type="number"
              value={seed}
              onChange={(e) => {
                const val = parseInt(e.target.value) || 3301;
                setSeed(val);
                setCandidate(generateProceduralSettlement(envId, val));
              }}
              className="bg-[#2d3438] border border-[#3f484d] text-white rounded px-2 py-1 text-xs w-24 focus:outline-none focus:border-[#d96a1f]"
            />
          </div>

          <button
            onClick={() => handleRegenerate(seed + 1)}
            className="bg-[#d96a1f] hover:bg-[#e0772d] text-white px-3 py-1 rounded text-xs font-semibold shadow transition"
          >
            Regenerate Seed
          </button>

          <div className="ml-auto flex items-center gap-2 text-xs">
            <span className="text-[#94a3b8]">Status:</span>
            <span className={`px-2 py-0.5 rounded font-bold uppercase tracking-wider ${
              candidate.status === "approved" ? "bg-emerald-900/60 text-emerald-300 border border-emerald-700" :
              candidate.status === "rejected" ? "bg-rose-900/60 text-rose-300 border border-rose-700" :
              "bg-amber-900/60 text-amber-300 border border-amber-700"
            }`}>
              {candidate.status}
            </span>
          </div>
        </div>

        {/* Content Body */}
        <div className="p-6 grid grid-cols-1 md:grid-cols-2 gap-6 overflow-y-auto flex-1">
          {/* Left Column: Diagnostics & Summary */}
          <div className="space-y-4">
            <div className="bg-[#252a2d] border border-[#384146] rounded-lg p-4">
              <h3 className="text-xs font-bold uppercase tracking-wider text-[#cbd5e1] mb-3">
                Layout Metrics
              </h3>
              <div className="grid grid-cols-2 gap-3 text-xs">
                <div className="bg-[#1e2224] p-2.5 rounded border border-[#30373b]">
                  <span className="text-[#94a3b8] block">Road Nodes</span>
                  <span className="text-lg font-bold text-white">{candidate.nodes.length}</span>
                </div>
                <div className="bg-[#1e2224] p-2.5 rounded border border-[#30373b]">
                  <span className="text-[#94a3b8] block">Road Edges</span>
                  <span className="text-lg font-bold text-white">{candidate.edges.length}</span>
                </div>
                <div className="bg-[#1e2224] p-2.5 rounded border border-[#30373b]">
                  <span className="text-[#94a3b8] block">Blocks / Parcels</span>
                  <span className="text-lg font-bold text-white">{candidate.blocks.length} / {candidate.parcels.length}</span>
                </div>
                <div className="bg-[#1e2224] p-2.5 rounded border border-[#30373b]">
                  <span className="text-[#94a3b8] block">Est. Draw Calls</span>
                  <span className="text-lg font-bold text-white">{validation.estimatedDrawCalls}</span>
                </div>
              </div>
            </div>

            <div className="bg-[#252a2d] border border-[#384146] rounded-lg p-4">
              <h3 className="text-xs font-bold uppercase tracking-wider text-[#cbd5e1] mb-3">
                Validation Suite Report
              </h3>
              <div className="space-y-2 text-xs">
                <div className="flex items-center justify-between">
                  <span className="text-[#94a3b8]">Overall Validation:</span>
                  <span className={validation.isValid ? "text-emerald-400 font-bold" : "text-rose-400 font-bold"}>
                    {validation.isValid ? "PASSED (Production Ready)" : "FAILED"}
                  </span>
                </div>
                <div className="flex items-center justify-between">
                  <span className="text-[#94a3b8]">Connected Components:</span>
                  <span className="text-white font-medium">{validation.connectedComponents}</span>
                </div>
                <div className="flex items-center justify-between">
                  <span className="text-[#94a3b8]">Orphaned Segments:</span>
                  <span className="text-white font-medium">{validation.orphanedSegments}</span>
                </div>
                <div className="flex items-center justify-between">
                  <span className="text-[#94a3b8]">Min Turning Radius:</span>
                  <span className="text-white font-medium">{validation.minTurningRadius.toFixed(1)}m</span>
                </div>
                <div className="flex items-center justify-between">
                  <span className="text-[#94a3b8]">Hero Clearance Violations:</span>
                  <span className={validation.heroClearanceViolations === 0 ? "text-emerald-400 font-medium" : "text-rose-400 font-bold"}>
                    {validation.heroClearanceViolations}
                  </span>
                </div>
              </div>

              {validation.issues.length > 0 && (
                <div className="mt-3 p-2.5 bg-rose-950/40 border border-rose-900/60 rounded text-[11px] text-rose-200">
                  <span className="font-bold block mb-1">Detected Issues:</span>
                  <ul className="list-disc pl-4 space-y-0.5">
                    {validation.issues.map((err, idx) => (
                      <li key={idx}>{err}</li>
                    ))}
                  </ul>
                </div>
              )}
            </div>
          </div>

          {/* Right Column: Wireframe / Schematic Preview */}
          <div className="bg-[#171a1c] border border-[#384146] rounded-lg p-4 flex flex-col items-center justify-center relative min-h-[300px]">
            <div className="absolute top-3 left-3 text-[10px] uppercase font-bold tracking-wider text-[#94a3b8]">
              Schematic Plan View (Top-Down)
            </div>
            <svg className="w-full h-64 border border-[#2a3034] rounded bg-[#131618]" viewBox="-60 -60 120 120">
              {/* Hero Building clearance box */}
              <rect x="-11.5" y="-11.1" width="29" height="22.3" fill="#d96a1f" fillOpacity="0.12" stroke="#d96a1f" strokeWidth="0.5" strokeDasharray="2,2" />
              <text x="0" y="2" fill="#d96a1f" fontSize="5" textAnchor="middle" opacity="0.8">HERO BLDG</text>

              {/* Road Edges */}
              {candidate.edges.map(edge => {
                const pts = edge.centerline;
                const pathStr = pts.map((pt, i) => `${i === 0 ? "M" : "L"} ${pt[0]} ${pt[2]}`).join(" ");
                return (
                  <path
                    key={edge.id}
                    d={pathStr}
                    fill="none"
                    stroke="#555d63"
                    strokeWidth={Math.max(1.2, edge.widthM * 0.35)}
                    strokeLinecap="round"
                  />
                );
              })}

              {/* Road Nodes */}
              {candidate.nodes.map(node => (
                <circle
                  key={node.id}
                  cx={node.position[0]}
                  cy={node.position[2]}
                  r={2.2}
                  fill="#788892"
                />
              ))}

              {/* Parcels */}
              {candidate.parcels.map(parcel => (
                <rect
                  key={parcel.id}
                  x={parcel.center[0] - parcel.widthM / 2}
                  y={parcel.center[2] - parcel.depthM / 2}
                  width={parcel.widthM}
                  height={parcel.depthM}
                  fill="#475569"
                  fillOpacity="0.6"
                  stroke="#94a3b8"
                  strokeWidth="0.8"
                  rx="1"
                />
              ))}
            </svg>
            <div className="mt-2 text-[11px] text-[#94a3b8] text-center">
              Orange dashed box represents protected hero building zone. Gray roads &amp; parcels are deterministically generated.
            </div>
          </div>
        </div>

        {/* Footer Actions */}
        <div className="px-6 py-4 bg-[#252a2d] border-t border-[#384146] flex items-center justify-between">
          <div className="text-xs text-[#94a3b8]">
            Phase 1 constraint: Candidates are generated and validated in isolation with zero live runtime override.
          </div>
          <div className="flex items-center gap-3">
            <button
              onClick={() => handleStatusChange("rejected")}
              className="bg-[#3a2525] hover:bg-[#4a2e2e] text-rose-300 border border-rose-800 px-4 py-2 rounded text-xs font-semibold transition"
            >
              Reject Proposal
            </button>
            <button
              onClick={() => handleStatusChange("approved")}
              disabled={!validation.isValid}
              className={`px-4 py-2 rounded text-xs font-bold transition shadow ${
                validation.isValid
                  ? "bg-emerald-600 hover:bg-emerald-500 text-white cursor-pointer"
                  : "bg-zinc-700 text-zinc-400 cursor-not-allowed opacity-60"
              }`}
            >
              Approve Candidate (Data-Only)
            </button>
          </div>
        </div>
      </div>
    </div>
  );
}
