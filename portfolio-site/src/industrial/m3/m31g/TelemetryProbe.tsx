import { useFrame, useThree } from '@react-three/fiber';
import { useAfterPhysicsStep } from '@react-three/rapier';
import { useEffect, useRef } from 'react';
import type { FrameMetrics } from './types';
import { FrameProfiler } from './diagnostics';
import { readGpuFrameTime } from './renderGpuTimer';
import { QualityGovernor, type EfficiencyTier, type QualityDecision } from './qualityGovernor';

export interface RigidBodyCounts {
  active: number;
  sleeping: number;
  totalDynamic: number;
}

export function TelemetryProbe({
  onMetrics,
  getActiveRigidbodies,
  getSleepingRigidbodies,
  getRigidBodyCounts,
  getDebrisCount,
  maxEfficiencyTier = 0,
  onEfficiencyTierChange,
  resetToken = 0,
}: {
  onMetrics: (metrics: FrameMetrics) => void;
  getActiveRigidbodies?: () => number | null;
  getSleepingRigidbodies?: () => number | null;
  getRigidBodyCounts?: () => RigidBodyCounts | null;
  getDebrisCount?: () => number | null;
  /** Maximum efficiency tier QualityGovernor may activate (default 0 preserves full Ultra reference). */
  maxEfficiencyTier?: EfficiencyTier;
  onEfficiencyTierChange?: (tier: EfficiencyTier, reason: QualityDecision['reason']) => void;
  resetToken?: number;
}) {
  const { gl } = useThree();
  const profiler = useRef(new FrameProfiler(180));
  const governor = useRef(new QualityGovernor(maxEfficiencyTier));
  const governorMax = useRef(maxEfficiencyTier);
  const lastDecision = useRef<QualityDecision>({ tier: 0, changed: false, reason: 'hold' });
  const physicsStepCounter = useRef(0);

  useEffect(() => {
    if (governorMax.current !== maxEfficiencyTier) {
      governorMax.current = maxEfficiencyTier;
      governor.current = new QualityGovernor(maxEfficiencyTier);
      lastDecision.current = { tier: 0, changed: false, reason: 'hold' };
      onEfficiencyTierChange?.(0, 'hold');
    }
  }, [maxEfficiencyTier, onEfficiencyTierChange]);

  useAfterPhysicsStep(() => {
    physicsStepCounter.current += 1;
  });

  useEffect(() => {
    const autoReset = gl.info.autoReset;
    // Accumulate the scene and composer passes, rather than reporting only
    // the final fullscreen output triangle. This probe reads the prior frame.
    gl.info.autoReset = false;
    gl.info.reset();
    return () => {
      gl.info.autoReset = autoReset;
      gl.info.reset();
    };
  }, [gl]);

  useEffect(() => {
    const visibilityChanged = () => {
      profiler.current.suspend();
      physicsStepCounter.current = 0;
    };
    document.addEventListener('visibilitychange', visibilityChanged);
    return () => document.removeEventListener('visibilitychange', visibilityChanged);
  }, []);

  const reportedAt = useRef<number | null>(null);
  const resetVersion = useRef(resetToken);
  const onMetricsRef = useRef(onMetrics);
  onMetricsRef.current = onMetrics;
  const rigidRef = useRef(getActiveRigidbodies);
  rigidRef.current = getActiveRigidbodies;
  const sleepingRef = useRef(getSleepingRigidbodies);
  sleepingRef.current = getSleepingRigidbodies;
  const countsRef = useRef(getRigidBodyCounts);
  countsRef.current = getRigidBodyCounts;
  const debrisRef = useRef(getDebrisCount);
  debrisRef.current = getDebrisCount;
  const onTierRef = useRef(onEfficiencyTierChange);
  onTierRef.current = onEfficiencyTierChange;

  useFrame(() => {
    if (resetVersion.current !== resetToken) {
      profiler.current.reset();
      governor.current.reset();
      lastDecision.current = { tier: 0, changed: false, reason: 'hold' };
      physicsStepCounter.current = 0;
      reportedAt.current = null;
      resetVersion.current = resetToken;
      onTierRef.current?.(0, 'hold');
    }
    const now = performance.now();
    // gl.info.render counts represent all passes from the most recently completed frame.
    profiler.current.record(now, {
      drawCalls: gl.info.render.calls,
      triangleEstimate: gl.info.render.triangles,
    });
    gl.info.reset();

    if (reportedAt.current === null) {
      reportedAt.current = now;
      return;
    }
    const windowElapsedMs = now - reportedAt.current;
    if (windowElapsedMs < 1000) return;

    reportedAt.current = now;
    const steps = physicsStepCounter.current;
    physicsStepCounter.current = 0;
    const physicsStepsPerSec = Math.round((steps * 10000) / Math.max(1, windowElapsedMs)) / 10;

    const counts = countsRef.current?.() ?? null;
    const activeRigidbodies = counts ? counts.active : (rigidRef.current?.() ?? null);
    const sleepingRigidbodies = counts ? counts.sleeping : (sleepingRef.current?.() ?? null);
    const totalDynamicRigidbodies = counts
      ? counts.totalDynamic
      : (activeRigidbodies !== null && sleepingRigidbodies !== null
        ? activeRigidbodies + sleepingRigidbodies
        : null);

    // Non-overlapping window fed to QualityGovernor. Without verified GPU timer query
    // readings, gpuBound stays null so CPU/unknown frames never silently degrade Ultra.
    const win = profiler.current.consumeWindow(now);
    const visible = typeof document === 'undefined' ? true : document.visibilityState === 'visible';
    const decision = governor.current.update({
      nowMs: now,
      durationMs: win.durationMs,
      samples: win.stats.samples,
      fps: win.stats.fps,
      onePercentLowFps: win.stats.onePercentLowFps,
      p95Ms: win.stats.p95Ms,
      visible,
      gpuBound: null,
    });
    lastDecision.current = decision;
    if (decision.changed) {
      onTierRef.current?.(decision.tier, decision.reason);
    }

    profiler.current.setCounters({
      activeRigidbodies,
      sleepingRigidbodies,
      totalDynamicRigidbodies,
      physicsStepsPerSec,
      debrisCount: debrisRef.current?.() ?? null,
      gpuTimeMs: readGpuFrameTime(gl.getContext()),
      gpuBound: null,
      efficiencyTier: decision.tier,
      governorReason: decision.reason,
    });
    onMetricsRef.current(profiler.current.snapshot(now));
  });

  return null;
}
