import type {
  SceneClockDriverV1,
  SceneClockErrorV1,
  SceneClockFrameResultV1,
  SceneClockMetricsV1,
  SceneClockPairV1,
  SceneClockOptionsV1,
  SceneClockV1,
  ScenePlaybackRateV1,
  ScheduledSceneJobV1,
  SceneTickV1,
} from './types';

export const SCENE_TICKS_PER_SECOND = 60 as const;
export const SCENE_FIXED_DT = 1 / SCENE_TICKS_PER_SECOND;
export const SCENE_MAX_FRAME_DELTA_SECONDS = 0.1;
export const SCENE_MAX_CATCH_UP_TICKS = 12;

const isTick = (value: number) => Number.isSafeInteger(value) && value >= 0;
const validRate = (rate: number): rate is ScenePlaybackRateV1 =>
  rate === 0.5 || rate === 1 || rate === 2;
const idOrder = (a: string, b: string) => (a < b ? -1 : a > b ? 1 : 0);

/**
 * One scene-local, authoritative 60 Hz scheduler.
 *
 * Ingress ordering: onTick(N) opens the structural barrier for W01 deltas
 * generated during N-1. Due tool jobs at N run AFTER the barrier, and their
 * new fracture events are not eligible for evaluation until onTick(N+1).
 *
 * The scheduler never invokes Rapier stepping or owns collapse decisions.
 */
export function createSceneClock(options: SceneClockOptionsV1 = {}): SceneClockPairV1 {
  const initialEpoch = options.initialEpoch ?? 0;
  if (!isTick(initialEpoch) || initialEpoch === Number.MAX_SAFE_INTEGER)
    throw new RangeError('initialEpoch must be a safe nonnegative integer');
  let simTick = 0;
  let sessionEpoch = initialEpoch;
  let accumulator = 0;
  let playbackRate: ScenePlaybackRateV1 = options.initialPlaybackRate ?? 1;
  if (!validRate(playbackRate)) throw new RangeError('invalid playback rate');
  let paused = options.initialPaused ?? false;
  if (typeof paused !== 'boolean') throw new TypeError('initialPaused must be boolean');
  let disposed = false;
  let advancing = false;
  let clippedWallTotal = 0;
  let droppedSimTotal = 0;
  let callbackErrors = 0;
  const jobs = new Map<string, ScheduledSceneJobV1>();
  const usedIds = new Set<string>();
  const listeners = new Map<number, (ctx: Readonly<SceneTickV1>) => void>();
  let listenerNumber = 0;

  function assertActive() {
    if (disposed) throw new Error('scene clock disposed');
  }

  function snapshot(): Readonly<SceneTickV1> {
    return Object.freeze({ simTick, sessionEpoch, fixedDt: SCENE_FIXED_DT });
  }

  function metrics(): Readonly<SceneClockMetricsV1> {
    return Object.freeze({
      simTick, sessionEpoch, paused, playbackRate,
      pendingJobs: jobs.size,
      fractionalSimSeconds: accumulator,
      clippedWallSeconds: clippedWallTotal,
      droppedSimSeconds: droppedSimTotal,
      totalCallbackErrors: callbackErrors,
    });
  }

  function scheduleAt(job: ScheduledSceneJobV1): boolean {
    assertActive();
    if (!job || typeof job !== 'object' ||
      typeof job.jobId !== 'string' || !job.jobId.trim() ||
      !isTick(job.dueTick) || !isTick(job.sessionEpoch) ||
      !isTick(job.sequence) || typeof job.callback !== 'function')
      throw new TypeError('invalid scene job');
    if (job.sessionEpoch !== sessionEpoch) return false;
    if (job.dueTick <= simTick)
      throw new RangeError('job dueTick must be in a future logical tick');
    if (usedIds.has(job.jobId)) return false;
    usedIds.add(job.jobId);
    jobs.set(job.jobId, Object.freeze({ ...job }));
    return true;
  }

  function cancel(jobId: string): boolean {
    assertActive();
    // Tombstones remain in usedIds, preventing accidental re-arming of
    // the same pulse after cancellation or completion.
    return jobs.delete(jobId);
  }

  function onTick(listener: (ctx: Readonly<SceneTickV1>) => void): () => void {
    assertActive();
    if (typeof listener !== 'function') throw new TypeError('invalid tick listener');
    const id = ++listenerNumber;
    listeners.set(id, listener);
    return () => { listeners.delete(id); };
  }

  function reportError(phase: SceneClockErrorV1['phase'],
    identity: string, ctx: Readonly<SceneTickV1>, error: unknown) {
    callbackErrors++;
    try {
      options.onError?.({
        phase, identity, simTick: ctx.simTick,
        sessionEpoch: ctx.sessionEpoch, error,
      });
    } catch {
      // Faulty diagnostic handlers must not cancel other simulation jobs.
    }
  }

  function runOneTick() {
    const epochAtStart = sessionEpoch;
    simTick += 1;
    const ctx = snapshot();
    // Barrier is always before the due jobs of this tick. Listeners that are
    // removed during iteration do not run later in the same tick.
    for (const [id, listener] of [...listeners]) {
      if (disposed || sessionEpoch !== epochAtStart) return;
      if (!listeners.has(id)) continue;
      try {
        listener(ctx);
      } catch (error) {
        reportError('tick-listener', String(id), ctx, error);
      }
    }
    if (disposed || paused || sessionEpoch !== epochAtStart) return;
    // Snapshot due work after all barriers. scheduleAt rejects dueTick <= N,
    // so no callback can recursively add work to this tick.
    const due = [...jobs.values()].filter(job => job.dueTick <= simTick)
      .sort((a, b) => a.dueTick - b.dueTick ||
        a.sequence - b.sequence || idOrder(a.jobId, b.jobId));
    for (const job of due) {
      if (disposed || paused || sessionEpoch !== epochAtStart) return;
      if (jobs.get(job.jobId) !== job) continue;
      jobs.delete(job.jobId); // mark fired BEFORE invocation
      if (job.sessionEpoch !== sessionEpoch) continue;
      try {
        job.callback(ctx);
      } catch (error) {
        reportError('scheduled-job', job.jobId, ctx, error);
      }
    }
  }

  function advanceFrame(realDeltaSeconds: number): SceneClockFrameResultV1 {
    assertActive();
    if (!Number.isFinite(realDeltaSeconds) || realDeltaSeconds < 0)
      throw new RangeError('realDeltaSeconds must be finite and >= 0');
    if (advancing) throw new Error('reentrant scene clock advance');
    if (paused) return Object.freeze({
      ticksAdvanced: 0, currentTick: simTick, sessionEpoch,
      clippedWallSeconds: 0, droppedSimSeconds: 0,
    });
    const clippedWallSeconds = Math.max(0,
      realDeltaSeconds - SCENE_MAX_FRAME_DELTA_SECONDS);
    clippedWallTotal += clippedWallSeconds;
    const clamped = Math.min(realDeltaSeconds, SCENE_MAX_FRAME_DELTA_SECONDS);
    accumulator += clamped * playbackRate;
    let advanced = 0;
    let droppedSimSeconds = 0;
    advancing = true;
    try {
      // Epsilon avoids losing a boundary tick at 30/60/144 fps from binary
      // floating-point accumulation (and cannot create a whole extra tick).
      while (accumulator + 1e-10 >= SCENE_FIXED_DT &&
        advanced < SCENE_MAX_CATCH_UP_TICKS && !disposed && !paused) {
        accumulator = Math.max(0, accumulator - SCENE_FIXED_DT);
        const epoch = sessionEpoch;
        runOneTick();
        advanced++;
        if (epoch !== sessionEpoch) break;
      }
      // Under a large frame gap, never skip the logical tick counter. Drop
      // elapsed simulated time beyond the catch-up budget, keeping only a
      // fractional remainder. This slows the world rather than bursting jobs.
      if (!disposed && accumulator + 1e-10 >= SCENE_FIXED_DT) {
        const overflowTicks = Math.floor((accumulator + 1e-10) / SCENE_FIXED_DT);
        droppedSimSeconds = overflowTicks * SCENE_FIXED_DT;
        droppedSimTotal += droppedSimSeconds;
        accumulator = Math.max(0, accumulator - droppedSimSeconds);
      }
    } finally {
      advancing = false;
    }
    return Object.freeze({
      ticksAdvanced: advanced, currentTick: simTick, sessionEpoch,
      clippedWallSeconds, droppedSimSeconds,
    });
  }

  function setPaused(value: boolean) {
    assertActive();
    if (typeof value !== 'boolean') throw new TypeError('paused must be boolean');
    paused = value;
  }

  function setPlaybackRate(rate: ScenePlaybackRateV1) {
    assertActive();
    if (!validRate(rate)) throw new RangeError('invalid playback rate');
    playbackRate = rate;
  }

  function resetSession(): Readonly<SceneTickV1> {
    assertActive();
    if (sessionEpoch === Number.MAX_SAFE_INTEGER)
      throw new RangeError('sessionEpoch overflow');
    sessionEpoch++;
    simTick = 0;
    accumulator = 0;
    jobs.clear();
    usedIds.clear();
    // Subscriptions remain: a reused bridge must observe the new epoch.
    // The parent may set paused/rate separately; neither changes implicitly.
    return snapshot();
  }

  function dispose() {
    if (disposed) return;
    disposed = true;
    jobs.clear();
    usedIds.clear();
    listeners.clear();
    accumulator = 0;
  }

  const clock: SceneClockV1 = Object.freeze({
    snapshot, metrics, scheduleAt, cancel, onTick,
  });
  const driver: SceneClockDriverV1 = Object.freeze({
    advanceFrame, setPaused, setPlaybackRate, resetSession, dispose,
  });
  return Object.freeze({ clock, driver });
}

/** Impact times use CEIL so a strike never precedes planned tool contact. */
export function secondsToSceneTicks(seconds: number): number {
  if (!Number.isFinite(seconds) || seconds < 0)
    throw new RangeError('impact delay must be finite and nonnegative');
  const ticks = Math.ceil(seconds * 60);
  if (!Number.isSafeInteger(ticks)) throw new RangeError('impact delay too large');
  return ticks;
}
