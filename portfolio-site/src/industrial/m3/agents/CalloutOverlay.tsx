import { useEffect, useRef } from "react";
import { useFrame, useThree } from "@react-three/fiber";
import { Vector3 } from "three";
import type { AgentsController } from "./controller";
import { distanceXZ } from "./geometry";
import { layoutCallouts } from "./calloutLayout";

interface CachedRect {
  offsetLeft: number;
  offsetTop: number;
  width: number;
  height: number;
}

/**
 * Intentionally DOM, NOT Html from post-processed GL.
 * Overlap is greedily resolved every 100ms, and all nodes remain outside Canvas.
 * Uses ResizeObserver + text-dimension caching + GPU transform positioning to
 * eliminate synchronous layout thrashing inside useFrame.
 */
export function CalloutOverlay({ controller }: { controller: AgentsController }) {
  const { camera, gl } = useThree();
  const root = useRef<HTMLDivElement | null>(null);
  const bubbles = useRef(new Map<string, { el: HTMLDivElement; text: string; maxWidth: number }>());
  const sizeCache = useRef(new Map<string, { width: number; height: number }>());
  const rectRef = useRef<CachedRect>({ offsetLeft: 0, offsetTop: 0, width: 0, height: 0 });
  const clock = useRef(0);
  const vector = useRef(new Vector3());

  useEffect(() => {
    const host = gl.domElement.parentElement;
    if (!host) return;
    const node = document.createElement("div");
    node.className = "m3e-agent-callouts";
    node.dataset.testid = "m3e-html-callouts";
    Object.assign(node.style, {
      position: "absolute", inset: "0", width: "100%", height: "100%", zIndex: "18",
      pointerEvents: "none", overflow: "hidden", isolation: "isolate",
    });
    const previous = host.style.position;
    const changed = getComputedStyle(host).position === "static";
    if (changed) host.style.position = "relative";
    host.appendChild(node);
    root.current = node;

    const measureHost = () => {
      const canvasRect = gl.domElement.getBoundingClientRect();
      const hostRect = node.getBoundingClientRect();
      rectRef.current = {
        offsetLeft: canvasRect.left - hostRect.left,
        offsetTop: canvasRect.top - hostRect.top,
        width: canvasRect.width,
        height: canvasRect.height,
      };
    };
    measureHost();
    const ro = typeof ResizeObserver !== "undefined" ? new ResizeObserver(measureHost) : null;
    ro?.observe(gl.domElement);
    ro?.observe(node);

    return () => {
      ro?.disconnect();
      node.remove();
      root.current = null;
      bubbles.current.clear();
      sizeCache.current.clear();
      if (changed) host.style.position = previous;
    };
  }, [gl]);

  useFrame((_, delta) => {
    if (!root.current) return;
    clock.current += delta;
    if (clock.current < 0.1) return;
    clock.current = 0;

    const el = root.current;
    const { offsetLeft, offsetTop, width, height } = rectRef.current;
    if (width <= 0 || height <= 0) return;

    const mobile = width < 540;
    const maxWidth = mobile ? 148 : 206;
    const candidates = controller.getSnapshots()
      .filter((a) => a.callout && distanceXZ(a.position, [camera.position.x, 0, camera.position.z]) < 52)
      .map((a) => {
        const projected = vector.current.set(
          a.position[0],
          a.position[1] + (a.kind === "pedestrian" ? 2.1 : 1.8),
          a.position[2],
        ).project(camera);
        return {
          ...a,
          screenX: offsetLeft + ((projected.x + 1) * width) / 2,
          screenY: offsetTop + ((1 - projected.y) * height) / 2,
          visible: projected.z > -1 && projected.z < 1 && Math.abs(projected.x) < 1.4,
        };
      })
      .filter((a) => a.visible)
      .sort((a, b) => a.screenY - b.screenY)
      .slice(0, controller.getBudget().maxCallouts);

    // Phase 1: Batch DOM creations & text mutations BEFORE any fallback read.
    const uncached: Array<{ id: string; key: string; el: HTMLDivElement }> = [];
    for (const c of candidates) {
      const text = c.callout ?? "";
      let entry = bubbles.current.get(c.id);
      if (!entry) {
        const bubble = document.createElement("div");
        bubble.className = "m3e-agent-bubble";
        Object.assign(bubble.style, {
          position: "absolute", left: "0", top: "0", pointerEvents: "none",
          whiteSpace: "normal", overflowWrap: "anywhere", boxSizing: "border-box",
          font: "600 12px/1.35 system-ui, sans-serif", color: "#22333b",
          background: "rgba(255,252,245,.97)", border: "1px solid rgba(78,106,113,.24)",
          borderRadius: "14px", boxShadow: "0 3px 16px rgba(12,23,30,.22)",
          textAlign: "center", padding: "7px 9px", maxWidth: `${maxWidth}px`,
          willChange: "transform",
        });
        bubble.setAttribute("role", "presentation");
        el.appendChild(bubble);
        entry = { el: bubble, text: "", maxWidth };
        bubbles.current.set(c.id, entry);
      }
      if (entry.text !== text) {
        entry.el.textContent = text;
        entry.text = text;
      }
      if (entry.maxWidth !== maxWidth) {
        entry.el.style.maxWidth = `${maxWidth}px`;
        entry.maxWidth = maxWidth;
      }
      const key = `${maxWidth}:${text}`;
      if (!sizeCache.current.has(key)) {
        uncached.push({ id: c.id, key, el: entry.el });
      }
    }

    // Phase 2: Measure only newly seen strings in a single read pass (no interleaved writes).
    for (const item of uncached) {
      const bounds = item.el.getBoundingClientRect();
      if (sizeCache.current.size > 160) sizeCache.current.clear();
      sizeCache.current.set(item.key, { width: bounds.width, height: bounds.height });
    }

    const measured = candidates.map((c) => {
      const key = `${maxWidth}:${c.callout ?? ""}`;
      const size = sizeCache.current.get(key) ?? { width: 120, height: 32 };
      return { id: c.id, x: c.screenX, y: c.screenY, width: size.width, height: size.height };
    });

    const placed = layoutCallouts(
      measured,
      { left: offsetLeft, top: offsetTop, width, height },
      controller.getBudget().maxCallouts,
    );
    const active = new Set(placed.map((c) => c.id));
    for (const p of placed) {
      const entry = bubbles.current.get(p.id);
      if (entry) {
        entry.el.style.transform = `translate3d(${Math.round(p.left)}px, ${Math.round(p.top)}px, 0)`;
      }
    }
    for (const [id, entry] of bubbles.current) {
      if (!active.has(id)) {
        entry.el.remove();
        bubbles.current.delete(id);
      }
    }
  });
  return null;
}
