import { useEffect, type ReactNode, type RefObject, type SyntheticEvent } from "react";
import { X } from "lucide-react";
import { computeLabLayoutMetrics } from "./labLayoutMath";

/**
 * Prevents pointer, touch, and wheel interactions inside HUD panels/drawers
 * from bubbling to the 3D canvas orbit/zoom/strike handlers.
 */
export function stopLabCanvasEvent(event: SyntheticEvent) {
  event.stopPropagation();
}

/**
 * Measures the actual `.destruction-lab` container, `.lab-hud-topbar`, and
 * `.lab-bottom-dock` via ResizeObserver and writes layout CSS custom properties
 * plus responsive data attributes directly to the DOM (zero React re-renders).
 */
export function useLabContainerMetrics(
  labRef: RefObject<HTMLDivElement | null>,
  topbarRef: RefObject<HTMLDivElement | null>,
  dockRef: RefObject<HTMLDivElement | null>,
) {
  useEffect(() => {
    const labEl = labRef.current;
    if (!labEl) return;

    const stageEl = labEl.closest<HTMLElement>(".demo-stage");

    const sync = () => {
      const labRect = labEl.getBoundingClientRect();
      if (labRect.width <= 0 || labRect.height <= 0) return;

      const topbarEl = topbarRef.current;
      const dockEl = dockRef.current;

      let topbarBottom = 54;
      if (topbarEl) {
        const topRect = topbarEl.getBoundingClientRect();
        topbarBottom = Math.max(40, topRect.bottom - labRect.top);
      }

      let dockReserve = 88;
      if (dockEl) {
        const dockRect = dockEl.getBoundingClientRect();
        dockReserve = Math.max(64, labRect.bottom - dockRect.top);
      }

      const fsEl =
        typeof document !== "undefined" ? document.fullscreenElement : null;
      const isFullscreen = Boolean(
        fsEl && (fsEl === labEl || fsEl.contains(labEl)),
      );

      const metrics = computeLabLayoutMetrics({
        width: labRect.width,
        height: labRect.height,
        topbarBottom,
        dockReserve,
        isFullscreen,
      });

      const applyTo = (el: HTMLElement | null) => {
        if (!el) return;
        el.style.setProperty("--lab-container-w", `${Math.round(labRect.width)}px`);
        el.style.setProperty("--lab-container-h", `${Math.round(labRect.height)}px`);
        el.style.setProperty("--lab-stop-reserve", `${metrics.stopReserve}px`);
        el.style.setProperty("--lab-edge-inset", `${metrics.edgeInset}px`);
        el.style.setProperty("--lab-panel-top", `${metrics.panelTop}px`);
        el.style.setProperty("--lab-panel-bottom", `${metrics.panelBottom}px`);
        el.style.setProperty("--lab-panel-max-h", `${metrics.panelMaxHeight}px`);
        el.style.setProperty("--lab-panel-w", `${metrics.panelWidth}px`);
        el.dataset.layoutMode = metrics.mode;
        el.dataset.compactStop = metrics.compactStop ? "true" : "false";
        el.dataset.compactTriggers = metrics.compactTriggers ? "true" : "false";
        el.dataset.fullscreen = isFullscreen ? "true" : "false";
      };

      applyTo(labEl);
      applyTo(stageEl);
    };

    sync();

    const observer =
      typeof ResizeObserver !== "undefined" ? new ResizeObserver(sync) : null;
    observer?.observe(labEl);
    if (topbarRef.current) observer?.observe(topbarRef.current);
    if (dockRef.current) observer?.observe(dockRef.current);

    window.addEventListener("resize", sync, { passive: true });
    document.addEventListener("fullscreenchange", sync);

    return () => {
      observer?.disconnect();
      window.removeEventListener("resize", sync);
      document.removeEventListener("fullscreenchange", sync);
    };
  }, [labRef, topbarRef, dockRef]);
}

/**
 * Shared translucent layered-glass panel & mobile responsive drawer primitive.
 * Matches the Golden UI Reference (bottom demolition-tool dock) with a pinned
 * non-scrolling header, always-accessible close control, internally scrolling
 * touch body, and complete 3D canvas event isolation.
 */
export function LabGlassPanel({
  id,
  title,
  ariaLabel,
  align = "right",
  open,
  keepMounted = false,
  onClose,
  closeLabel,
  headerMeta,
  headerAddon,
  className = "",
  bodyTestId,
  children,
}: {
  id: string;
  title: string;
  ariaLabel?: string;
  align?: "left" | "right";
  open: boolean;
  keepMounted?: boolean;
  onClose: () => void;
  closeLabel: string;
  headerMeta?: ReactNode;
  headerAddon?: ReactNode;
  className?: string;
  bodyTestId?: string;
  children: ReactNode;
}) {
  if (!open && !keepMounted) return null;

  return (
    <aside
      id={id}
      aria-label={ariaLabel ?? title}
      hidden={!open}
      className={`lab-glass-panel lab-popover-panel ${
        align === "left" ? "lab-popover-left" : "lab-popover-right"
      } ${className}`.trim()}
      onPointerDown={stopLabCanvasEvent}
      onPointerMove={stopLabCanvasEvent}
      onTouchStart={stopLabCanvasEvent}
      onTouchMove={stopLabCanvasEvent}
      onWheel={stopLabCanvasEvent}
    >
      <div className="lab-glass-panel-head">
        <div className="lab-glass-panel-head-row">
          <strong className="lab-glass-panel-title">{title}</strong>
          <div className="lab-glass-panel-head-actions">
            {headerMeta}
            <button
              type="button"
              className="lab-popover-close"
              aria-label={closeLabel}
              onClick={onClose}
            >
              <X size={14} aria-hidden="true" />
            </button>
          </div>
        </div>
        {headerAddon}
      </div>
      <div
        className="lab-glass-panel-body"
        data-testid={bodyTestId}
        onTouchMove={stopLabCanvasEvent}
        onWheel={stopLabCanvasEvent}
      >
        {children}
      </div>
    </aside>
  );
}
