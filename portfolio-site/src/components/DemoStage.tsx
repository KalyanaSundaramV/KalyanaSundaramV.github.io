import {
  Component,
  lazy,
  Suspense,
  useCallback,
  useEffect,
  useRef,
  useState,
  type ReactNode,
} from "react";
import { Square } from "lucide-react";
import { heroPreview } from "@/content/demo";
import {
  DEMO_PLAY_REQUEST_EVENT,
  DESTRUCTION_USE_TOOL_EVENT,
} from "@/lib/events";
import { motionTokens } from "@/lib/motion";

async function loadDestructionLabModule(): Promise<{
  default: typeof import("@/components/DestructionLab").DestructionLab;
}> {
  const delays = [200, 500, 1000];
  let lastError: unknown;
  for (let i = 0; i <= delays.length; i++) {
    try {
      const module = await import("@/components/DestructionLab");
      return { default: module.DestructionLab };
    } catch (error) {
      lastError = error;
      if (i < delays.length) {
        await new Promise((resolve) => setTimeout(resolve, delays[i]));
      }
    }
  }
  try {
    const bustUrl = `/src/components/DestructionLab.tsx?t=${Date.now()}`;
    const module = await import(/* @vite-ignore */ bustUrl);
    return { default: module.DestructionLab };
  } catch {
    throw lastError;
  }
}

let DestructionLab = lazy(loadDestructionLabModule);
function resetDestructionLabLazy() {
  DestructionLab = lazy(loadDestructionLabModule);
}

export type DemoPhase = "poster" | "loading" | "live" | "unavailable";
const motionQuery = "(prefers-reduced-motion: reduce)";
function supportsWebGL() {
  try {
    const canvas = document.createElement("canvas");
    const context = canvas.getContext("webgl2") ?? canvas.getContext("webgl");
    context?.getExtension?.("WEBGL_lose_context")?.loseContext();
    return Boolean(context);
  } catch {
    return false;
  }
}
class DemoLoadBoundary extends Component<
  { children: ReactNode; onError: () => void },
  { failed: boolean }
> {
  state = { failed: false };
  static getDerivedStateFromError() {
    return { failed: true };
  }
  componentDidCatch(error: Error) {
    console.warn("Interactive demo load error; resetting lazy loader for retry", error);
    resetDestructionLabLazy();
    this.props.onError();
  }
  render() {
    return this.state.failed ? null : this.props.children;
  }
}
// Listener readiness is separate from the first rendered frame.
function LabMounted({ onMounted }: { onMounted: () => void }) {
  useEffect(() => {
    onMounted();
  }, [onMounted]);
  return null;
}
function DemoPreview({ released }: { released: boolean }) {
  return (
    <div
      className="hero-preview-layer"
      data-playing="false"
      data-preview-state={released ? "released" : "static-backdrop"}
    >
      <img
        className="hero-preview-poster"
        src={heroPreview.poster.href}
        alt=""
        aria-hidden="true"
      />
    </div>
  );
}
function DemoPoster({ phase }: { phase: DemoPhase }) {
  const unavailable = phase === "unavailable";
  return (
    <div className="demo-poster">
      {unavailable ? (
        <span className="sr-only">WebGL interactive demo is unavailable in this browser.</span>
      ) : null}
    </div>
  );
}
export function DemoStage({
  darkMode = false,
  autoStart = true,
  onLive,
  onStop,
  onPhaseChange,
  focusReturnId,
}: {
  darkMode?: boolean;
  autoStart?: boolean;
  onLive?: () => void;
  onStop?: () => void;
  onPhaseChange?: (phase: DemoPhase) => void;
  focusReturnId?: string;
}) {
  const [phase, setPhase] = useState<DemoPhase>("poster");
  const [attempt, setAttempt] = useState(0);
  const [frameVisible, setFrameVisible] = useState(false);
  const [controlsReady, setControlsReady] = useState(false);
  const [released, setReleased] = useState(false);
  const stageRef = useRef<HTMLDivElement>(null);
  const pendingStrike = useRef(false);
  const listenerReady = useRef(false);
  const phaseRef = useRef(phase);
  const attemptRef = useRef(0);
  const raf = useRef(0);
  const timer = useRef<ReturnType<typeof setTimeout> | undefined>(undefined);
  const clearTransition = useCallback(() => {
    cancelAnimationFrame(raf.current);
    clearTimeout(timer.current);
  }, []);
  useEffect(() => {
    onPhaseChange?.(phase);
  }, [onPhaseChange, phase]);
  useEffect(
    () => () => {
      attemptRef.current++;
      clearTransition();
    },
    [clearTransition],
  );
  const markUnavailable = useCallback(() => {
    attemptRef.current++;
    clearTransition();
    phaseRef.current = "unavailable";
    pendingStrike.current = false;
    listenerReady.current = false;
    setFrameVisible(false);
    setControlsReady(false);
    setReleased(false);
    setPhase("unavailable");
    onStop?.();
  }, [clearTransition, onStop]);
  const start = useCallback(
    (strike: boolean) => {
      const current = phaseRef.current;
      if (current === "live") {
        if (strike) window.dispatchEvent(new Event(DESTRUCTION_USE_TOOL_EVENT));
        return;
      }
      if (strike) pendingStrike.current = true;
      if (current === "poster" || current === "unavailable") {
        if (!supportsWebGL()) markUnavailable();
        else {
          resetDestructionLabLazy();
          const next = ++attemptRef.current;
          setAttempt(next);
          phaseRef.current = "loading";
          setPhase("loading");
        }
      }
    },
    [markUnavailable],
  );
  useEffect(() => {
    const request = () => start(true);
    // The standalone local review must not immediately swing the wrecking
    // ball just to open the live demo. Preserve the existing play-and-strike
    // event for the portfolio's own controls.
    const openOnly = () => start(false);
    window.addEventListener(DEMO_PLAY_REQUEST_EVENT, request);
    window.addEventListener("portfolio-demo-open-request", openOnly);
    return () => {
      window.removeEventListener(DEMO_PLAY_REQUEST_EVENT, request);
      window.removeEventListener("portfolio-demo-open-request", openOnly);
    };
  }, [start]);
  const autoStarted = useRef(false);
  useEffect(() => {
    if (!autoStart || autoStarted.current) return;
    autoStarted.current = true;
    start(false);
  }, [autoStart, start]);
  const handleMounted = useCallback(() => {
    if (attempt !== attemptRef.current || phaseRef.current !== "loading")
      return;
    listenerReady.current = true;
    if (pendingStrike.current) {
      pendingStrike.current = false;
      window.dispatchEvent(new Event(DESTRUCTION_USE_TOOL_EVENT));
    }
  }, [attempt]);
  const handleControlsReady = useCallback(() => {
    if (
      attempt === attemptRef.current &&
      phaseRef.current !== "poster" &&
      phaseRef.current !== "unavailable"
    )
      setControlsReady(true);
  }, [attempt]);
  const handleFirstFrame = useCallback(() => {
    if (attempt !== attemptRef.current || phaseRef.current !== "loading")
      return;
    cancelAnimationFrame(raf.current);
    raf.current = requestAnimationFrame(() => {
      if (attempt !== attemptRef.current || phaseRef.current !== "loading")
        return;
      phaseRef.current = "live";
      setPhase("live");
      setFrameVisible(true);
      if (
        stageRef.current?.contains(document.activeElement) ||
        document.activeElement?.getAttribute("aria-controls") ===
          "interactive-demo"
      )
        stageRef.current?.focus({ preventScroll: true });
      onLive?.();
      if (listenerReady.current && pendingStrike.current) {
        pendingStrike.current = false;
        window.dispatchEvent(new Event(DESTRUCTION_USE_TOOL_EVENT));
      }
      const finish = () => {
        if (attempt === attemptRef.current && phaseRef.current === "live")
          setReleased(true);
      };
      if (window.matchMedia(motionQuery).matches) finish();
      else
        timer.current = setTimeout(finish, motionTokens.duration.normal * 1000);
    });
  }, [attempt, onLive]);
  const stop = useCallback(
    (continueDown = false) => {
      const restoreFocus = stageRef.current?.contains(document.activeElement);
      const stoppedAttempt = ++attemptRef.current;
      clearTransition();
      pendingStrike.current = false;
      listenerReady.current = false;
      phaseRef.current = "poster";
      setPhase("poster");
      setFrameVisible(false);
      setControlsReady(false);
      setReleased(false);
      onStop?.();
      raf.current = requestAnimationFrame(() => {
        if (stoppedAttempt !== attemptRef.current) return;
        if (continueDown) {
          const projects = document.getElementById("projects");
          const heading =
            projects?.querySelector<HTMLElement>("h2") ?? projects;
          heading?.setAttribute("tabindex", "-1");
          heading?.focus({ preventScroll: true });
          if (projects && document.activeElement !== heading) {
            projects.tabIndex = -1;
            if (
              !projects.hasAttribute("aria-label") &&
              !projects.hasAttribute("aria-labelledby")
            )
              projects.setAttribute(
                "aria-label",
                heading?.textContent?.trim() || "Projects",
              );
            projects.focus({ preventScroll: true });
          }
          history.replaceState(null, "", "#projects");
          projects?.scrollIntoView({
            behavior: window.matchMedia(motionQuery).matches
              ? "auto"
              : "smooth",
          });
        } else if (restoreFocus)
          (
            (focusReturnId ? document.getElementById(focusReturnId) : null) ??
            stageRef.current?.querySelector<HTMLButtonElement>(
              ".demo-video-fallback",
            )
          )?.focus({ preventScroll: true });
      });
    },
    [clearTransition, focusReturnId, onStop],
  );
  const requested = phase === "loading" || phase === "live";
  return (
    <div
      ref={stageRef}
      id="interactive-demo"
      className="demo-stage"
      data-phase={phase}
      data-frame-visible={frameVisible}
      tabIndex={-1}
      aria-label="Interactive destruction demo"
    >
      <DemoPreview released={released} />
      {requested && (
        <div
          className="demo-interactive-layer"
          data-liquid-ignore="true"
          key={attempt}
        >
          <DemoLoadBoundary
            onError={() => {
              if (attempt === attemptRef.current) markUnavailable();
            }}
          >
            <Suspense fallback={null}>
              <DestructionLab
                darkMode={darkMode}
                onUnavailable={() => {
                  if (attempt === attemptRef.current) markUnavailable();
                }}
                onFirstFrame={handleFirstFrame}
                onControlsReady={handleControlsReady}
              />
              <LabMounted onMounted={handleMounted} />
            </Suspense>
          </DemoLoadBoundary>
        </div>
      )}
      {phase !== "live" && <DemoPoster phase={phase} />}
      {requested && (
        <div className="demo-session-controls" data-liquid-ignore="true">
          <span
            className="demo-zoom-hint"
            aria-label="Mouse wheel zooms; drag orbits; right-drag pans. Two fingers pinch and pan on touch."
          >
            {phase === "live" && controlsReady
              ? "Scroll to zoom · Drag to orbit"
              : "Preparing interactive scene"}
          </span>
          <button
            className="button secondary"
            type="button"
            aria-label="Stop interactive demo"
            title="Stop interactive demo"
            onClick={() => stop()}
          >
            <Square aria-hidden="true" />
            <span>Stop</span>
          </button>
        </div>
      )}
      <p className="sr-only" aria-live="polite">
        {phase === "loading"
          ? "Loading the interactive demo."
          : phase === "live"
            ? "Interactive demo loaded."
            : phase === "unavailable"
              ? "Interactive demo unavailable. Portfolio content remains available."
              : ""}
      </p>
    </div>
  );
}
