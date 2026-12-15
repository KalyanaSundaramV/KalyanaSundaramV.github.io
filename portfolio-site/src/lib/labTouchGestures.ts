/** One gesture owner per active canvas. Selection code only reads the verdict.
 * Multi-touch and drags are never converted into demolition taps.
 */
const rejected = new Set<number>();
export function isLabTapBlocked(pointerId: number): boolean {
  return rejected.has(pointerId);
}
export function installLabTouchGestures(canvas: HTMLCanvasElement): () => void {
  const active = new Map<number, { x: number; y: number }>();
  let disposed = false;
  const previous = canvas.style.touchAction;
  canvas.style.touchAction = "none";
  const down = (event: PointerEvent) => {
    if (active.size === 0) rejected.clear();
    rejected.delete(event.pointerId);
    if (event.pointerType !== "touch") return;
    active.set(event.pointerId, { x: event.clientX, y: event.clientY });
    if (active.size > 1) {
      for (const id of active.keys()) rejected.add(id);
    }
  };
  const move = (event: PointerEvent) => {
    const start = active.get(event.pointerId);
    if (!start || rejected.has(event.pointerId)) return;
    if (Math.hypot(event.clientX - start.x, event.clientY - start.y) > 10)
      rejected.add(event.pointerId);
  };
  const up = (event: PointerEvent) => {
    move(event);
    active.delete(event.pointerId);
    // Keep the verdict through DOM/R3F pointerup; clear at next gesture.
  };
  const cancel = (event: PointerEvent) => {
    if (active.has(event.pointerId)) rejected.add(event.pointerId);
    active.delete(event.pointerId);
  };
  const reset = () => {
    for (const id of active.keys()) rejected.add(id);
    active.clear();
  };
  canvas.addEventListener("pointerdown", down, { capture: true, passive: true });
  window.addEventListener("pointermove", move, { capture: true, passive: true });
  window.addEventListener("pointerup", up, { capture: true, passive: true });
  window.addEventListener("pointercancel", cancel, { capture: true, passive: true });
  window.addEventListener("blur", reset);
  return () => {
    if (disposed) return;
    disposed = true;
    canvas.removeEventListener("pointerdown", down, { capture: true });
    window.removeEventListener("pointermove", move, { capture: true });
    window.removeEventListener("pointerup", up, { capture: true });
    window.removeEventListener("pointercancel", cancel, { capture: true });
    window.removeEventListener("blur", reset);
    active.clear();
    rejected.clear();
    canvas.style.touchAction = previous;
  };
}
