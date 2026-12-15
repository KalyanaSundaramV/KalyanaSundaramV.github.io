/**
 * W02/W03 unified scene clock contract (V1).
 * One instance per active scene, with exactly one owner of the driver.
 * Client systems receive SceneClockV1, never the driver.
 */
export type ScenePlaybackRateV1 = 0.5 | 1 | 2;

export interface SceneTickV1 {
  readonly simTick: number;
  readonly sessionEpoch: number;
  readonly fixedDt: number;
}

export interface ScheduledSceneJobV1 {
  /** Unique for the lifetime of this scene epoch (including cancelled/fired jobs). */
  readonly jobId: string;
  /** Absolute simulation tick, strictly greater than the scheduling tick. */
  readonly dueTick: number;
  readonly sessionEpoch: number;
  /** Stable ordering tie-breaker supplied by authoritative event ingress. */
  readonly sequence: number;
  readonly callback: (tick: Readonly<SceneTickV1>) => void;
}

export interface SceneClockMetricsV1 {
  readonly simTick: number;
  readonly sessionEpoch: number;
  readonly paused: boolean;
  readonly playbackRate: ScenePlaybackRateV1;
  readonly pendingJobs: number;
  readonly fractionalSimSeconds: number;
  readonly clippedWallSeconds: number;
  readonly droppedSimSeconds: number;
  readonly totalCallbackErrors: number;
}

export interface SceneClockFrameResultV1 {
  readonly ticksAdvanced: number;
  readonly currentTick: number;
  readonly sessionEpoch: number;
  /** Wall-frame time lost to the 100ms input-delta clamp. */
  readonly clippedWallSeconds: number;
  /** Scaled simulated time deliberately discarded rather than skipping ticks. */
  readonly droppedSimSeconds: number;
}

export type SceneClockErrorPhaseV1 = 'tick-listener' | 'scheduled-job';
export interface SceneClockErrorV1 {
  readonly phase: SceneClockErrorPhaseV1;
  readonly identity: string;
  readonly simTick: number;
  readonly sessionEpoch: number;
  readonly error: unknown;
}

/** Only this interface is passed to W01, W02 structural logic, and W03. */
export interface SceneClockV1 {
  snapshot(): Readonly<SceneTickV1>;
  metrics(): Readonly<SceneClockMetricsV1>;
  /** False for stale epochs and duplicate/tombstoned job IDs; throws for bad input. */
  scheduleAt(job: ScheduledSceneJobV1): boolean;
  /** A cancelled job ID cannot be reused until the next epoch. */
  cancel(jobId: string): boolean;
  /** Called at the START of tick N, before any due strike job at N. */
  onTick(listener: (tick: Readonly<SceneTickV1>) => void): () => void;
}

/** Scene integrator/bridge ONLY. Never pass this to machinery or structure. */
export interface SceneClockDriverV1 {
  advanceFrame(realDeltaSeconds: number): SceneClockFrameResultV1;
  setPaused(paused: boolean): void;
  setPlaybackRate(rate: ScenePlaybackRateV1): void;
  /** Increments epoch and invalidates all prior jobs; listeners stay registered. */
  resetSession(): Readonly<SceneTickV1>;
  /** Invalidates all work, subscribers and future mutation. */
  dispose(): void;
}

export interface SceneClockOptionsV1 {
  /** Normally zero; set by the scene integrator when replacing an assembly. */
  initialEpoch?: number;
  initialPaused?: boolean;
  initialPlaybackRate?: ScenePlaybackRateV1;
  /** Error reporting; callback faults never stop other due jobs. */
  onError?: (error: SceneClockErrorV1) => void;
}

export interface SceneClockPairV1 {
  readonly clock: SceneClockV1;
  readonly driver: SceneClockDriverV1;
}
