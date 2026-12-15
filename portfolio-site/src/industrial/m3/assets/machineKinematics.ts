export const M3_IMPACT_SECONDS = {
  hammer: 0.580,
  "wrecking-ball": 0.760,
  dynamite: 0.520,
  crusher: 2.050,
  plasma: 0.390,
} as const;

export function clamp01(n: number): number { return Math.min(1, Math.max(0, n)); }
export function lerp(a: number, b: number, t: number): number { return a + (b - a) * t; }

/**
 * Matches V4_M2_10 WreckingBallActor's ball-center impact frame at t=0.760.
 * In original actor: tip x=5.8; ball radius=.82; y delta=6.2.
 */
export const CRANE = { tipX: 5.8, tipYAboveTarget: 6.2, ballRadius: .82 } as const;
export function craneCableLength(): number {
  return Math.hypot(CRANE.tipX - CRANE.ballRadius, CRANE.tipYAboveTarget);
}
export function craneContactAngle(): number {
  return Math.asin(-(CRANE.tipX - CRANE.ballRadius) / craneCableLength());
}
export function craneSwingAngle(elapsed: number): number {
  const hit = craneContactAngle();
  if (elapsed < 0) return .42;
  if (elapsed < .18) return lerp(.42, .58, elapsed / .18);
  if (elapsed < .76) return lerp(.58, hit, 1 - (1 - clamp01((elapsed - .18) / .58)) ** 2.4);
  if (elapsed < 1.34) return lerp(hit, .12, Math.sin((elapsed - .76) / .58 * Math.PI * .5));
  return .12;
}

export function crusherCarriageX(elapsed: number): number {
  const parked = 5.15, contact = .64;
  if (elapsed < .38) return parked;
  if (elapsed < 2.05) {
    const t = clamp01((elapsed - .38) / 1.67);
    return lerp(parked, contact, t * t * (3 - 2 * t));
  }
  if (elapsed < 2.78) return contact + Math.sin(elapsed * 42) * .025;
  if (elapsed < 4.2) {
    const t = clamp01((elapsed - 2.78) / 1.42);
    return lerp(contact, parked, t * t * (3 - 2 * t));
  }
  return parked;
}

export function crusherJawGap(elapsed: number): number {
  if (elapsed < 1.55) return .52;
  if (elapsed < 2.05) return lerp(.52, .065, clamp01((elapsed - 1.55) / .5));
  if (elapsed < 2.76) return .065 + .006 * Math.sin(elapsed * 37);
  return lerp(.065, .52, clamp01((elapsed - 2.76) / .46));
}

/** Always purely visual: no force, damage or fracture result is produced here. */
export function breakerStroke(elapsed: number): number {
  if (elapsed < .34) return 0;
  if (elapsed < .58) return lerp(0, .23, clamp01((elapsed - .34) / .24) ** 2);
  if (elapsed < .86) return .23 * (1 - clamp01((elapsed - .58) / .28)) + .025 * Math.sin((elapsed - .58) * 90);
  return 0;
}
