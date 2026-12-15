import type { FrameMetrics } from './types';
import { summarizeFrameTimes, type FrameStatistics } from './frameStatistics';
import type { EfficiencyTier, QualityDecision } from './qualityGovernor';

export interface RenderCounters {
  activeRigidbodies?: number | null;
  sleepingRigidbodies?: number | null;
  totalDynamicRigidbodies?: number | null;
  physicsStepsPerSec?: number | null;
  debrisCount?: number | null;
  drawCalls?: number | null;
  triangleEstimate?: number | null;
  gpuTimeMs?: number | null;
  gpuBound?: boolean | null;
  efficiencyTier?: EfficiencyTier;
  governorReason?: QualityDecision['reason'];
}

export interface WindowSummary {
  readonly durationMs: number;
  readonly stats: FrameStatistics;
}

const round1 = (v: number | null) => (v === null ? null : Math.round(v * 10) / 10);
const round2 = (v: number | null) => (v === null ? null : Math.round(v * 100) / 100);

/**
 * Fixed-capacity circular ring-buffer recorder; strict O(1) per-frame
 * recording with zero array shifts and zero per-frame object spreads.
 * Uses `summarizeFrameTimes` for unclamped FPS and true slowest-1% average.
 * Also tracks non-overlapping window durations for QualityGovernor updates.
 */
export class FrameProfiler {
  private readonly ring: Float64Array;
  private readonly capacity: number;
  private head = 0;
  private count = 0;
  private windowFrames: number[] = [];
  private windowStartMs: number | null = null;
  private lastTimeMs: number | null = null;
  private activeRigidbodies: number | null = null;
  private sleepingRigidbodies: number | null = null;
  private totalDynamicRigidbodies: number | null = null;
  private physicsStepsPerSec: number | null = null;
  private debrisCount: number | null = null;
  private drawCalls: number | null = null;
  private triangleEstimate: number | null = null;
  private gpuTimeMs: number | null = null;
  private gpuBound: boolean | null = null;
  private efficiencyTier: EfficiencyTier = 0;
  private governorReason: QualityDecision['reason'] = 'hold';

  constructor(capacity = 180) {
    this.capacity = Math.max(8, Math.min(2048, Math.trunc(capacity)));
    this.ring = new Float64Array(this.capacity);
  }

  reset() {
    this.head = 0;
    this.count = 0;
    this.windowFrames.length = 0;
    this.windowStartMs = null;
    this.lastTimeMs = null;
    this.activeRigidbodies = null;
    this.sleepingRigidbodies = null;
    this.totalDynamicRigidbodies = null;
    this.physicsStepsPerSec = null;
    this.debrisCount = null;
    this.drawCalls = null;
    this.triangleEstimate = null;
    this.gpuTimeMs = null;
    this.gpuBound = null;
    this.efficiencyTier = 0;
    this.governorReason = 'hold';
  }

  suspend() {
    this.lastTimeMs = null;
    this.windowFrames.length = 0;
    this.windowStartMs = null;
  }

  setCounters(counters: RenderCounters) {
    if (counters.activeRigidbodies !== undefined) this.activeRigidbodies = counters.activeRigidbodies;
    if (counters.sleepingRigidbodies !== undefined) this.sleepingRigidbodies = counters.sleepingRigidbodies;
    if (counters.totalDynamicRigidbodies !== undefined) this.totalDynamicRigidbodies = counters.totalDynamicRigidbodies;
    if (counters.physicsStepsPerSec !== undefined) this.physicsStepsPerSec = counters.physicsStepsPerSec;
    if (counters.debrisCount !== undefined) this.debrisCount = counters.debrisCount;
    if (counters.drawCalls !== undefined) this.drawCalls = counters.drawCalls;
    if (counters.triangleEstimate !== undefined) this.triangleEstimate = counters.triangleEstimate;
    if (counters.gpuTimeMs !== undefined) this.gpuTimeMs = counters.gpuTimeMs;
    if (counters.gpuBound !== undefined) this.gpuBound = counters.gpuBound;
    if (counters.efficiencyTier !== undefined) this.efficiencyTier = counters.efficiencyTier;
    if (counters.governorReason !== undefined) this.governorReason = counters.governorReason;
  }

  record(timestampMs: number, counters?: RenderCounters): boolean {
    if (!Number.isFinite(timestampMs)) return false;
    if (counters) this.setCounters(counters);
    const last = this.lastTimeMs;
    this.lastTimeMs = timestampMs;
    if (last === null) {
      if (this.windowStartMs === null) this.windowStartMs = timestampMs;
      return false;
    }
    const elapsed = timestampMs - last;
    if (elapsed <= 0) return false;
    this.ring[this.head] = elapsed;
    this.head = (this.head + 1) % this.capacity;
    if (this.count < this.capacity) this.count++;
    if (this.windowStartMs === null) this.windowStartMs = last;
    this.windowFrames.push(elapsed);
    return true;
  }

  /** Consumes and clears the non-overlapping frame durations collected since the last window. */
  consumeWindow(nowMs: number): WindowSummary {
    const start = this.windowStartMs ?? nowMs;
    const durationMs = Math.max(0, nowMs - start);
    const stats = summarizeFrameTimes(this.windowFrames);
    this.windowFrames.length = 0;
    this.windowStartMs = nowMs;
    return { durationMs, stats };
  }

  snapshot(observedAtMs: number): FrameMetrics {
    const sampleArray = new Array<number>(this.count);
    let spikes = 0;
    for (let i = 0; i < this.count; i++) {
      const idx = this.count < this.capacity ? i : (this.head + i) % this.capacity;
      const ms = this.ring[idx];
      sampleArray[i] = ms;
      if (ms > 33.333) spikes++;
    }
    const stats = summarizeFrameTimes(sampleArray);
    return {
      fps: round2(stats.fps),
      frameTimeMs: round1(stats.averageMs),
      frame1PctLowFps: round1(stats.onePercentLowFps),
      frameP50Ms: round1(stats.p50Ms),
      frameP95Ms: round1(stats.p95Ms),
      frameP99Ms: round1(stats.p99Ms),
      frameMaxMs: round1(stats.worstMs),
      frameSpikes: spikes,
      samples: stats.samples,
      activeRigidbodies: this.activeRigidbodies,
      sleepingRigidbodies: this.sleepingRigidbodies,
      totalDynamicRigidbodies: this.totalDynamicRigidbodies,
      physicsStepsPerSec: this.physicsStepsPerSec,
      debrisCount: this.debrisCount,
      drawCalls: this.drawCalls,
      triangleEstimate: this.triangleEstimate,
      gpuTimeMs: round1(this.gpuTimeMs),
      gpuBound: this.gpuBound,
      efficiencyTier: this.efficiencyTier,
      governorReason: this.governorReason,
      observedAtMs,
    };
  }
}
