import { useEffect, useState } from "react";

type FrameReading = { fps: number; frameTimeMs: number };

export function PersistentFpsBadge({ hidden = false }: { hidden?: boolean }) {
  const [reading, setReading] = useState<FrameReading | null>(null);

  useEffect(() => {
    let requestId: number | null = null;
    let start: number | null = null;
    let previous: number | null = null;
    let frames = 0;
    let stopped = false;

    function resetTiming() {
      start = null;
      previous = null;
      frames = 0;
    }

    function cancel() {
      if (requestId !== null) {
        cancelAnimationFrame(requestId);
        requestId = null;
      }
      resetTiming();
    }

    function schedule() {
      if (!stopped && !document.hidden && requestId === null) {
        requestId = requestAnimationFrame(onFrame);
      }
    }

    function onFrame(timestamp: number) {
      requestId = null;
      if (stopped || document.hidden) return;

      if (start === null || previous === null) {
        start = timestamp;
        previous = timestamp;
      } else if (timestamp > previous) {
        previous = timestamp;
        frames += 1;
        const elapsed = timestamp - start;
        if (elapsed >= 1000) {
          setReading({
            fps: (frames * 1000) / elapsed,
            frameTimeMs: elapsed / frames,
          });
          start = timestamp;
          frames = 0;
        }
      }
      schedule();
    }

    function onVisibilityChange() {
      cancel();
      setReading(null);
      schedule();
    }

    document.addEventListener("visibilitychange", onVisibilityChange);
    schedule();

    return () => {
      stopped = true;
      cancel();
      document.removeEventListener("visibilitychange", onVisibilityChange);
    };
  }, []);

  return (
    <div
      className="lab-fps-badge"
      data-yielded={hidden ? "true" : "false"}
      aria-hidden={hidden || undefined}
      aria-label="Live browser frame performance monitor"
    >
      <span className="w-2 h-2 rounded-full shrink-0" />
      <span className="font-bold">{reading ? reading.fps.toFixed(1) : "—"} FPS</span>
      <span style={{ opacity: 0.78 }}>({reading ? reading.frameTimeMs.toFixed(1) : "—"} ms)</span>
    </div>
  );
}
