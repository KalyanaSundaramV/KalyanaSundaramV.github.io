import { useEffect, useState, type RefObject } from "react";
import { sendCameraCommand } from "@/industrial/m3/camera/events";

export function LabCameraQuickControls({ canvasRef, hidden = false }: {
  canvasRef: RefObject<HTMLCanvasElement | null>;
  hidden?: boolean;
}) {
  const [inspection, setInspection] = useState(false);
  useEffect(() => () => {
    sendCameraCommand(canvasRef.current, { type: "inspection", enabled: false });
  }, [canvasRef]);
  function toggle() {
    const next = !inspection;
    sendCameraCommand(canvasRef.current, { type: "inspection", enabled: next });
    setInspection(next);
  }
  return (
    <div
      className="lab-quick-camera"
      aria-label="Direct camera controls"
      aria-hidden={hidden || undefined}
      data-yielded={hidden ? "true" : "false"}
      onPointerDown={event => event.stopPropagation()}
      onTouchStart={event => event.stopPropagation()}
    >
      <button type="button" aria-pressed={inspection}
        tabIndex={hidden ? -1 : undefined}
        title="Inspect exposed interior supports at close range" onClick={toggle}>
        {inspection ? "Exit inspect" : "Inspect"}
      </button>
      {inspection && !hidden && <>
        <div className="lab-quick-camera-zoom">
          <button type="button" aria-label="Zoom out" onClick={() => sendCameraCommand(canvasRef.current, "zoom-out")}>−</button>
          <button type="button" aria-label="Zoom in" onClick={() => sendCameraCommand(canvasRef.current, "zoom-in")}>+</button>
        </div>
        <small>Drag to orbit · pinch to zoom · two fingers to pan</small>
      </>}
    </div>
  );
}
