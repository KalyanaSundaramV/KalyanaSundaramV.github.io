import type {Material} from "./contracts";

type AudioCategory = Material | "collapse" | "blast";

const CATEGORY_COOLDOWN_MS: Record<AudioCategory, number> = {
  brick: 48,
  concrete: 58,
  metal: 58,
  glass: 45,
  wood: 48,
  collapse: 135,
  blast: 110,
};

const MAX_ACTIVE_VOICES = 6;

/** Synthesized, material-distinct procedural demolition audio.
 * Zero external assets, zero autoplay on initial mount, rate-limited against dense
 * tiny-fragment bursts, and strictly compliant with mute and simulation pause. */
export class ImpactAudio {
  private context?: AudioContext;
  private noiseBuffer?: AudioBuffer;
  private lastPlayed = new Map<AudioCategory, number>();
  private lastTinyAt = -Infinity;
  private activeVoices = 0;
  enabled = true;
  paused = false;

  private ensureNoise(c: AudioContext): AudioBuffer {
    if (this.noiseBuffer && this.noiseBuffer.sampleRate === c.sampleRate) {
      return this.noiseBuffer;
    }
    const length = Math.max(1, Math.floor(c.sampleRate * 0.65));
    const buffer = c.createBuffer(1, length, c.sampleRate);
    const data = buffer.getChannelData(0);
    // Deterministic seeded noise with slight pink tilt for warm grit/rumble.
    let seed = 0x51a7c3d1;
    let b0 = 0, b1 = 0;
    for (let i = 0; i < length; i++) {
      seed = (Math.imul(seed, 1664525) + 1013904223) >>> 0;
      const white = (seed / 0xffffffff) * 2 - 1;
      b0 = 0.85 * b0 + white * 0.15;
      b1 = 0.52 * b1 + white * 0.48;
      data[i] = Math.max(-1, Math.min(1, white * 0.45 + b1 * 0.35 + b0 * 0.25));
    }
    this.noiseBuffer = buffer;
    return buffer;
  }

  private acquire(category: AudioCategory, strength: number): AudioContext | null {
    if (!this.enabled || this.paused || typeof window === "undefined") return null;
    const now = performance.now();
    if (strength < 0.08 && category !== "collapse" && category !== "blast") {
      if (now - this.lastTinyAt < 120) return null;
      this.lastTinyAt = now;
    }
    const prev = this.lastPlayed.get(category) ?? -Infinity;
    if (now - prev < CATEGORY_COOLDOWN_MS[category]) return null;
    if (this.activeVoices >= MAX_ACTIVE_VOICES) return null;
    try {
      this.context ??= new AudioContext();
      if (this.context.state !== "running") return null;
      this.lastPlayed.set(category, now);
      this.activeVoices++;
      return this.context;
    } catch {
      return null;
    }
  }

  private releaseAfter(durationMs: number) {
    setTimeout(() => {
      this.activeVoices = Math.max(0, this.activeVoices - 1);
    }, Math.max(40, Math.ceil(durationMs)));
  }

  play(material: Material, strength: number) {
    const s = Math.max(0.04, Math.min(1, Number.isFinite(strength) ? strength : 0.35));
    const c = this.acquire(material, s);
    if (!c) return;
    const t = c.currentTime;
    const jitter = 0.92 + ((Math.round(t * 1000) % 17) / 100);
    try {
      if (material === "brick") {
        // Crisp brittle masonry crack + short gritty rubble tail.
        const noise = c.createBufferSource();
        noise.buffer = this.ensureNoise(c);
        const bp = c.createBiquadFilter();
        bp.type = "bandpass";
        bp.frequency.setValueAtTime(1180 * jitter, t);
        bp.frequency.exponentialRampToValueAtTime(420, t + 0.14);
        bp.Q.value = 1.6;
        const g = c.createGain();
        g.gain.setValueAtTime(Math.min(0.16, 0.04 + s * 0.11), t);
        g.gain.exponentialRampToValueAtTime(0.001, t + 0.16);
        noise.connect(bp).connect(g).connect(c.destination);
        noise.start(t);
        noise.stop(t + 0.17);

        const body = c.createOscillator();
        body.type = "triangle";
        body.frequency.setValueAtTime(195 * jitter, t);
        body.frequency.exponentialRampToValueAtTime(68, t + 0.09);
        const bg = c.createGain();
        bg.gain.setValueAtTime(Math.min(0.11, 0.025 + s * 0.08), t);
        bg.gain.exponentialRampToValueAtTime(0.001, t + 0.10);
        body.connect(bg).connect(c.destination);
        body.start(t);
        body.stop(t + 0.11);
        this.releaseAfter(180);
      } else if (material === "concrete") {
        // Deep heavy slab thud + lowpass rumble.
        const sub = c.createOscillator();
        sub.type = "sine";
        sub.frequency.setValueAtTime(112 * jitter, t);
        sub.frequency.exponentialRampToValueAtTime(40, t + 0.18);
        const sg = c.createGain();
        sg.gain.setValueAtTime(Math.min(0.18, 0.045 + s * 0.13), t);
        sg.gain.exponentialRampToValueAtTime(0.001, t + 0.21);
        sub.connect(sg).connect(c.destination);
        sub.start(t);
        sub.stop(t + 0.22);

        const noise = c.createBufferSource();
        noise.buffer = this.ensureNoise(c);
        const lp = c.createBiquadFilter();
        lp.type = "lowpass";
        lp.frequency.setValueAtTime(520 * jitter, t);
        lp.frequency.exponentialRampToValueAtTime(190, t + 0.22);
        const ng = c.createGain();
        ng.gain.setValueAtTime(Math.min(0.14, 0.03 + s * 0.10), t);
        ng.gain.exponentialRampToValueAtTime(0.001, t + 0.24);
        noise.connect(lp).connect(ng).connect(c.destination);
        noise.start(t);
        noise.stop(t + 0.25);
        this.releaseAfter(250);
      } else if (material === "metal") {
        // Inharmonic steel strain / clang partials.
        const partials = [510, 815, 1490];
        const dur = 0.20 + s * 0.12;
        for (let i = 0; i < partials.length; i++) {
          const osc = c.createOscillator();
          osc.type = i === 0 ? "triangle" : "sine";
          osc.frequency.setValueAtTime(partials[i] * jitter, t);
          osc.frequency.exponentialRampToValueAtTime(partials[i] * jitter * 0.94, t + dur);
          const g = c.createGain();
          const amp = (0.055 / (i + 1)) * (0.4 + s * 0.8);
          g.gain.setValueAtTime(Math.min(0.10, amp), t);
          g.gain.exponentialRampToValueAtTime(0.001, t + dur * (1 - i * 0.18));
          osc.connect(g).connect(c.destination);
          osc.start(t);
          osc.stop(t + dur + 0.01);
        }
        this.releaseAfter(dur * 1000 + 20);
      } else if (material === "glass") {
        // Crisp high crystalline shatter shimmer.
        const noise = c.createBufferSource();
        noise.buffer = this.ensureNoise(c);
        const hp = c.createBiquadFilter();
        hp.type = "highpass";
        hp.frequency.setValueAtTime(3400 * jitter, t);
        const g = c.createGain();
        g.gain.setValueAtTime(Math.min(0.12, 0.03 + s * 0.08), t);
        g.gain.exponentialRampToValueAtTime(0.001, t + 0.16);
        noise.connect(hp).connect(g).connect(c.destination);
        noise.start(t);
        noise.stop(t + 0.17);

        const ping = c.createOscillator();
        ping.type = "sine";
        ping.frequency.setValueAtTime(2850 * jitter, t);
        ping.frequency.exponentialRampToValueAtTime(2150, t + 0.11);
        const pg = c.createGain();
        pg.gain.setValueAtTime(Math.min(0.05, 0.015 + s * 0.035), t);
        pg.gain.exponentialRampToValueAtTime(0.001, t + 0.12);
        ping.connect(pg).connect(c.destination);
        ping.start(t);
        ping.stop(t + 0.13);
        this.releaseAfter(180);
      } else {
        // Wood snap + resonant crack.
        const osc = c.createOscillator();
        osc.type = "triangle";
        osc.frequency.setValueAtTime(270 * jitter, t);
        osc.frequency.exponentialRampToValueAtTime(115, t + 0.11);
        const g = c.createGain();
        g.gain.setValueAtTime(Math.min(0.13, 0.035 + s * 0.09), t);
        g.gain.exponentialRampToValueAtTime(0.001, t + 0.13);
        osc.connect(g).connect(c.destination);
        osc.start(t);
        osc.stop(t + 0.14);

        const noise = c.createBufferSource();
        noise.buffer = this.ensureNoise(c);
        const bp = c.createBiquadFilter();
        bp.type = "bandpass";
        bp.frequency.setValueAtTime(860 * jitter, t);
        bp.Q.value = 2.2;
        const ng = c.createGain();
        ng.gain.setValueAtTime(Math.min(0.09, 0.02 + s * 0.06), t);
        ng.gain.exponentialRampToValueAtTime(0.001, t + 0.09);
        noise.connect(bp).connect(ng).connect(c.destination);
        noise.start(t);
        noise.stop(t + 0.10);
        this.releaseAfter(150);
      }
    } catch {
      this.activeVoices = Math.max(0, this.activeVoices - 1);
    }
  }

  playCollapse(strength: number) {
    const s = Math.max(0.15, Math.min(1, Number.isFinite(strength) ? strength : 0.6));
    const c = this.acquire("collapse", s);
    if (!c) return;
    const t = c.currentTime;
    try {
      const rumble = c.createOscillator();
      rumble.type = "sine";
      rumble.frequency.setValueAtTime(74, t);
      rumble.frequency.exponentialRampToValueAtTime(28, t + 0.36);
      const rg = c.createGain();
      rg.gain.setValueAtTime(Math.min(0.20, 0.06 + s * 0.14), t);
      rg.gain.exponentialRampToValueAtTime(0.001, t + 0.40);
      rumble.connect(rg).connect(c.destination);
      rumble.start(t);
      rumble.stop(t + 0.41);

      const cascade = c.createBufferSource();
      cascade.buffer = this.ensureNoise(c);
      const lp = c.createBiquadFilter();
      lp.type = "lowpass";
      lp.frequency.setValueAtTime(640, t);
      lp.frequency.exponentialRampToValueAtTime(170, t + 0.44);
      const cg = c.createGain();
      cg.gain.setValueAtTime(Math.min(0.16, 0.045 + s * 0.11), t);
      cg.gain.exponentialRampToValueAtTime(0.001, t + 0.46);
      cascade.connect(lp).connect(cg).connect(c.destination);
      cascade.start(t);
      cascade.stop(t + 0.47);
      this.releaseAfter(480);
    } catch {
      this.activeVoices = Math.max(0, this.activeVoices - 1);
    }
  }

  playBlast(strength: number) {
    const s = Math.max(0.25, Math.min(1, Number.isFinite(strength) ? strength : 0.85));
    const c = this.acquire("blast", s);
    if (!c) return;
    const t = c.currentTime;
    try {
      const punch = c.createOscillator();
      punch.type = "sine";
      punch.frequency.setValueAtTime(102, t);
      punch.frequency.exponentialRampToValueAtTime(30, t + 0.30);
      const pg = c.createGain();
      pg.gain.setValueAtTime(Math.min(0.22, 0.08 + s * 0.14), t);
      pg.gain.exponentialRampToValueAtTime(0.001, t + 0.34);
      punch.connect(pg).connect(c.destination);
      punch.start(t);
      punch.stop(t + 0.35);

      const crack = c.createBufferSource();
      crack.buffer = this.ensureNoise(c);
      const lp = c.createBiquadFilter();
      lp.type = "lowpass";
      lp.frequency.setValueAtTime(1600, t);
      lp.frequency.exponentialRampToValueAtTime(210, t + 0.34);
      const cg = c.createGain();
      cg.gain.setValueAtTime(Math.min(0.20, 0.07 + s * 0.13), t);
      cg.gain.exponentialRampToValueAtTime(0.001, t + 0.36);
      crack.connect(lp).connect(cg).connect(c.destination);
      crack.start(t);
      crack.stop(t + 0.37);
      this.releaseAfter(380);
    } catch {
      this.activeVoices = Math.max(0, this.activeVoices - 1);
    }
  }

  resume() {
    this.context ??= new AudioContext();
    return this.context.resume();
  }

  dispose() {
    void this.context?.close();
    this.context = undefined;
    this.noiseBuffer = undefined;
    this.lastPlayed.clear();
    this.activeVoices = 0;
  }
}
