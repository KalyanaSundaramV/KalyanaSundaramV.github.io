/** Asynchronous GPU timings, never gl.finish()/readPixels()/blocking waits.
 * A missing extension or disjoint context reports null, not guessed timings.
 */
type TimerExtension = {
  TIME_ELAPSED_EXT: number;
  GPU_DISJOINT_EXT: number;
};
type Sample = { ms: number; at: number };
const readings = new WeakMap<WebGL2RenderingContext, Sample>();
export function readGpuFrameTime(context: WebGLRenderingContext | WebGL2RenderingContext): number | null {
  const sample = readings.get(context as WebGL2RenderingContext);
  return sample && performance.now() - sample.at < 2500 ? sample.ms : null;
}
export class RenderGpuTimer {
  private ext: TimerExtension | null = null;
  private pending: WebGLQuery[] = [];
  private current: WebGLQuery | null = null;
  private count = 0;
  private lastPoll = -Infinity;
  private mean: number | null = null;
  constructor(private readonly context: WebGL2RenderingContext) {
    if (typeof context.createQuery === "function")
      this.ext = context.getExtension("EXT_disjoint_timer_query_webgl2") as TimerExtension | null;
  }
  begin(): void {
    const gl = this.context, ext = this.ext;
    if (!ext || gl.isContextLost()) return;
    const now = performance.now();
    if (++this.count % 10 !== 0 && now - this.lastPoll < 250) return;
    this.lastPoll = now;
    if (gl.getParameter(ext.GPU_DISJOINT_EXT)) {
      for (const query of this.pending) gl.deleteQuery(query);
      this.pending.length = 0;
      readings.delete(gl);
      this.mean = null;
      return;
    }
    let i = 0;
    while (i < this.pending.length) {
      const query = this.pending[i];
      if (!gl.getQueryParameter(query, gl.QUERY_RESULT_AVAILABLE)) { i++; continue; }
      const ms = Number(gl.getQueryParameter(query, gl.QUERY_RESULT)) / 1e6;
      gl.deleteQuery(query);
      this.pending.splice(i, 1);
      if (Number.isFinite(ms) && ms > 0) {
        this.mean = this.mean === null ? ms : this.mean * 0.7 + ms * 0.3;
        readings.set(gl, { ms: this.mean, at: performance.now() });
      }
    }
    if (this.pending.length >= 4 || this.current ||
        gl.getQuery(ext.TIME_ELAPSED_EXT, gl.CURRENT_QUERY)) return;
    const query = gl.createQuery();
    if (!query) return;
    gl.beginQuery(ext.TIME_ELAPSED_EXT, query);
    this.current = query;
  }
  end(): void {
    if (!this.current || !this.ext) return;
    const query = this.current;
    this.current = null;
    if (this.context.isContextLost()) return;
    this.context.endQuery(this.ext.TIME_ELAPSED_EXT);
    this.pending.push(query);
  }
  dispose(): void {
    this.end();
    for (const query of this.pending) this.context.deleteQuery(query);
    this.pending.length = 0;
    readings.delete(this.context);
    this.mean = null;
    this.ext = null;
  }
}
