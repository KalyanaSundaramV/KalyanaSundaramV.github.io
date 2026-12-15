export type LabLayoutMode = "popover" | "drawer";

export interface LabContainerInput {
  /** Actual measured width of `.destruction-lab` in CSS pixels. */
  width: number;
  /** Actual measured height of `.destruction-lab` in CSS pixels. */
  height: number;
  /** Bottom offset of `.lab-hud-topbar` relative to `.destruction-lab` top, in CSS pixels. */
  topbarBottom: number;
  /** Total height of `.lab-bottom-dock` (including bottom margin) in CSS pixels. */
  dockReserve: number;
  /** Whether the lab host is currently in browser fullscreen mode. */
  isFullscreen?: boolean;
}

export interface LabLayoutMetrics {
  readonly mode: LabLayoutMode;
  readonly compactStop: boolean;
  readonly compactTriggers: boolean;
  readonly stopReserve: number;
  readonly edgeInset: number;
  readonly panelTop: number;
  readonly panelBottom: number;
  readonly panelMaxHeight: number;
  readonly panelWidth: number;
}

/**
 * Pure container-measured layout calculator for the Demolition Lab HUD.
 * Uses the actual `.destruction-lab` container dimensions rather than viewport
 * guesses so embedded, fullscreen, scrolled, portrait, and landscape views all
 * keep opened panels strictly inside the safe middle band between the top HUD
 * bar (including Stop) and the bottom demolition-tool dock.
 */
export function computeLabLayoutMetrics(input: LabContainerInput): LabLayoutMetrics {
  const width = Math.max(240, Math.round(input.width || 960));
  const height = Math.max(240, Math.round(input.height || 640));

  const isDrawer = width <= 700 || height <= 480;
  const compactStop = width <= 580;
  const compactTriggers = width <= 740;
  const edgeInset = isDrawer ? 8 : 12;

  // Reserve space on Row 1 (right edge of topbar) for the Stop session button
  // so Stop stays permanently accessible on Row 1 and never collides with drawers.
  const stopReserve = compactStop ? 44 : 84;

  const minTopbarBottom = isDrawer ? 46 : 54;
  const measuredTop = Math.max(minTopbarBottom, Math.ceil(input.topbarBottom || minTopbarBottom));
  const topGap = isDrawer ? 6 : 8;
  const panelTop = measuredTop + topGap;

  const minDockReserve = isDrawer ? 66 : 84;
  const measuredDock = Math.max(minDockReserve, Math.ceil(input.dockReserve || minDockReserve));
  const bottomGap = isDrawer ? 8 : 12;
  const panelBottom = measuredDock + bottomGap;

  // Guarantee a usable minimum height while strictly fitting inside container bounds.
  const availableMiddle = height - panelTop - panelBottom;
  const panelMaxHeight = Math.max(112, Math.floor(availableMiddle));

  const panelWidth = isDrawer
    ? Math.max(224, Math.floor(width - edgeInset * 2))
    : Math.min(352, Math.max(276, Math.floor(width - edgeInset * 2)));

  return {
    mode: isDrawer ? "drawer" : "popover",
    compactStop,
    compactTriggers,
    stopReserve,
    edgeInset,
    panelTop,
    panelBottom,
    panelMaxHeight,
    panelWidth,
  };
}
