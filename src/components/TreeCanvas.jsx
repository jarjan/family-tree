import { useCallback, useEffect, useLayoutEffect, useMemo, useRef } from "preact/hooks";
import { MemberNode } from "./MemberNode.jsx";
import { useT } from "../utils/i18n.js";
import { computeLayout, Y_SPACING } from "../utils/layout.js";
import { cx } from "../utils/person.js";
import "./TreeCanvas.css";

const MIN_SCALE = 0.1;
const MAX_SCALE = 3;
const BUTTON_ZOOM_FACTOR = 1.25;
const WHEEL_ZOOM_INTENSITY = 0.002;
const DRAG_THRESHOLD = 5; // px of movement before a press counts as a drag, not a click
const CARD_HALF_W = 80;
const CARD_HALF_H = 30;
const PANEL_DESKTOP_WIDTH = 340;
const MOBILE_BREAKPOINT = 768;

const clampScale = (s) => Math.min(Math.max(MIN_SCALE, s), MAX_SCALE);
const distance = (a, b) => Math.hypot(a.clientX - b.clientX, a.clientY - b.clientY);
const midpoint = (a, b) => ({ x: (a.clientX + b.clientX) / 2, y: (a.clientY + b.clientY) / 2 });

// Vertical S-curve from a parent (or spouse) to a relative.
const linkPath = ({ source: s, target: t }) => {
  const midY = (s.y + t.y) / 2;
  return `M ${s.x},${s.y} C ${s.x},${midY} ${t.x},${midY} ${t.x},${t.y}`;
};

function isTypingTarget(target) {
  if (!target) return false;
  const tag = target.tagName;
  return tag === "INPUT" || tag === "TEXTAREA" || tag === "SELECT" || target.isContentEditable;
}

export function TreeCanvas({ data, relatives, onSelect, selectedId, isPanelOpen }) {
  const t = useT();
  const containerRef = useRef(null);
  const layerRef = useRef(null);
  const panelOpenRef = useRef(isPanelOpen);
  panelOpenRef.current = isPanelOpen;

  // Pan/zoom is kept out of Preact state and written straight to the layer's CSS
  // variables, so gestures never re-render the tree.
  const view = useRef({ x: 0, y: 0, scale: 1 });
  const pointers = useRef(new Map()); // active pointerId -> latest { clientX, clientY }
  const gesture = useRef(null); // { type: "drag" | "pinch", base, moved, ... }
  const suppressClick = useRef(false);

  const { nodes, links } = useMemo(() => computeLayout(data, relatives), [data, relatives]);
  const zhetiAtaRank = useMemo(
    () => new Map((relatives.zhetiAta || []).map((p, i) => [p.id, i + 1])),
    [relatives.zhetiAta],
  );
  const nodesRef = useRef(nodes);
  nodesRef.current = nodes;

  // --- View transform

  const setView = useCallback((next) => {
    view.current = next;
    if (!layerRef.current) return;
    const { style } = layerRef.current;
    style.setProperty("--tx", `${next.x}px`);
    style.setProperty("--ty", `${next.y}px`);
    style.setProperty("--scale", next.scale);
  }, []);

  // Client coordinates of the canvas origin (where x = y = 0 places the focal node).
  const getOrigin = useCallback(() => {
    const rect = containerRef.current.getBoundingClientRect();
    const layer = layerRef.current;
    return { x: rect.left + layer.offsetLeft, y: rect.top + layer.offsetTop };
  }, []);

  // Visible rectangle of the canvas excluding the open DetailPanel.
  const getVisibleCenter = useCallback(() => {
    const rect = containerRef.current.getBoundingClientRect();
    const isDesktop = window.innerWidth >= MOBILE_BREAKPOINT;
    const rightInset = isDesktop && panelOpenRef.current ? PANEL_DESKTOP_WIDTH : 0;
    const bottomInset = !isDesktop && panelOpenRef.current ? window.innerHeight * 0.48 + 58 : 0;
    const width = Math.max(120, rect.width - rightInset);
    const height = Math.max(120, rect.height - bottomInset);
    return {
      cx: rect.left + width / 2,
      cy: rect.top + height / 2,
      width,
      height,
      rect,
    };
  }, []);

  // View that scales to `scale` while keeping the given client point fixed.
  const zoomAround = useCallback(
    (clientX, clientY, scale, base = view.current) => {
      const origin = getOrigin();
      const next = clampScale(scale);
      const worldX = (clientX - origin.x - base.x) / base.scale;
      const worldY = (clientY - origin.y - base.y) / base.scale;
      return { x: clientX - origin.x - worldX * next, y: clientY - origin.y - worldY * next, scale: next };
    },
    [getOrigin],
  );

  const zoomBy = useCallback(
    (factor) => {
      const { cx, cy } = getVisibleCenter();
      setView(zoomAround(cx, cy, view.current.scale * factor));
    },
    [getVisibleCenter, setView, zoomAround],
  );

  // Fits a subset of nodes comfortably inside the visible canvas area.
  const fitNodes = useCallback(
    (subset, { minScale = MIN_SCALE, maxScale = 1, padding = 36, keepFocalCentered = false } = {}) => {
      if (!containerRef.current || !layerRef.current || !subset.length) {
        setView({ x: 0, y: 0, scale: 1 });
        return;
      }
      const { width, height } = getVisibleCenter();
      let minX = Infinity;
      let maxX = -Infinity;
      let minY = Infinity;
      let maxY = -Infinity;
      for (const n of subset) {
        minX = Math.min(minX, n.x - CARD_HALF_W);
        maxX = Math.max(maxX, n.x + CARD_HALF_W);
        minY = Math.min(minY, n.y - CARD_HALF_H);
        maxY = Math.max(maxY, n.y + CARD_HALF_H);
      }

      const spanW = Math.max(1, maxX - minX);
      const spanH = Math.max(1, maxY - minY);
      const scaleW = keepFocalCentered ? maxScale : (width - padding * 2) / spanW;
      const scaleH = (height - padding * 2) / spanH;
      const scale = Math.min(maxScale, Math.max(minScale, Math.min(scaleW, scaleH)));

      const midX = keepFocalCentered ? 0 : (minX + maxX) / 2;
      const midY = (minY + maxY) / 2;
      setView({ x: -midX * scale, y: -midY * scale, scale });
    },
    [getVisibleCenter, setView],
  );

  // Centers on the focal person while scaling down slightly if ±2 generations
  // would clip behind the header or bottom edge.
  const resetToFocal = useCallback(() => {
    const core = nodesRef.current.filter((n) => Math.abs(n.y) <= Y_SPACING * 2);
    fitNodes(core, { minScale: 0.55, maxScale: 1, padding: 32, keepFocalCentered: true });
  }, [fitNodes]);

  const fitAll = useCallback(() => {
    fitNodes(nodesRef.current, { minScale: MIN_SCALE, maxScale: 1, padding: 32 });
  }, [fitNodes]);

  // Recenter smoothly whenever the selected person changes so the newly focused
  // node can never appear off-screen after panning elsewhere.
  useLayoutEffect(() => {
    resetToFocal();
  }, [selectedId, resetToFocal]);

  // Keyboard shortcuts for zoom and recentering
  useEffect(() => {
    const onKeyDown = (e) => {
      if (e.metaKey || e.ctrlKey || e.altKey || isTypingTarget(e.target)) return;
      if (document.querySelector("dialog[open]")) return;
      if (e.key === "+" || e.key === "=") {
        e.preventDefault();
        zoomBy(BUTTON_ZOOM_FACTOR);
      } else if (e.key === "-" || e.key === "_") {
        e.preventDefault();
        zoomBy(1 / BUTTON_ZOOM_FACTOR);
      } else if (e.key === "0") {
        e.preventDefault();
        resetToFocal();
      }
    };
    window.addEventListener("keydown", onKeyDown);
    return () => window.removeEventListener("keydown", onKeyDown);
  }, [zoomBy, resetToFocal]);

  // --- Gestures (mouse, touch and pen through one set of Pointer Events)

  const startDrag = (point, moved = false) => {
    gesture.current = { type: "drag", start: point, base: view.current, moved };
  };

  const startPinch = (a, b) => {
    gesture.current = { type: "pinch", startDist: distance(a, b) || 1, startMid: midpoint(a, b), base: view.current, moved: true };
  };

  const onPointerDown = (e) => {
    if (e.button !== 0 || e.target.closest(".canvas-controls")) return;
    if (e.isPrimary) pointers.current.clear(); // a fresh gesture; drop anything left over
    pointers.current.set(e.pointerId, { clientX: e.clientX, clientY: e.clientY });

    if (pointers.current.size === 1) {
      suppressClick.current = false;
      startDrag({ clientX: e.clientX, clientY: e.clientY });
    } else if (pointers.current.size === 2) {
      startPinch(...pointers.current.values());
    }
  };

  const onPointerMove = (e) => {
    if (!pointers.current.has(e.pointerId)) return;
    pointers.current.set(e.pointerId, { clientX: e.clientX, clientY: e.clientY });
    const g = gesture.current;

    if (g?.type === "drag") {
      const dx = e.clientX - g.start.clientX;
      const dy = e.clientY - g.start.clientY;
      if (!g.moved && Math.hypot(dx, dy) < DRAG_THRESHOLD) return;
      if (!g.moved) {
        g.moved = true;
        // Capture only once it is a real drag, so a plain tap still clicks the card under it.
        try {
          e.currentTarget.setPointerCapture(e.pointerId);
        } catch {
          // The pointer is already gone; keep dragging uncaptured.
        }
      }
      setView({ ...g.base, x: g.base.x + dx, y: g.base.y + dy });
    } else if (g?.type === "pinch" && pointers.current.size === 2) {
      const [a, b] = pointers.current.values();
      const mid = midpoint(a, b);
      // Zoom around the starting midpoint, then follow the fingers as they pan.
      const zoomed = zoomAround(g.startMid.x, g.startMid.y, g.base.scale * (distance(a, b) / g.startDist), g.base);
      setView({ ...zoomed, x: zoomed.x + mid.x - g.startMid.x, y: zoomed.y + mid.y - g.startMid.y });
    }
  };

  const onPointerUp = (e) => {
    if (!pointers.current.delete(e.pointerId)) return;
    const g = gesture.current;
    gesture.current = null;
    if (g?.moved) suppressClick.current = true;
    // Lifting one finger of a pinch continues as a drag with the other.
    if (g?.type === "pinch" && pointers.current.size === 1) {
      startDrag(pointers.current.values().next().value, true);
    }
  };

  // A drag that ends over a card must not also select it.
  const onClickCapture = (e) => {
    if (suppressClick.current) {
      suppressClick.current = false;
      e.stopPropagation();
    }
  };

  const onDoubleClick = (e) => {
    if (e.target.closest("[data-id]") || e.target.closest(".canvas-controls")) return;
    resetToFocal();
  };

  const onWheel = (e) => {
    e.preventDefault();
    const deltaY = e.deltaMode === WheelEvent.DOM_DELTA_LINE ? e.deltaY * 16 : e.deltaY;
    // Trackpad pinch arrives as ctrl+wheel with small deltas; boost it.
    const intensity = e.ctrlKey ? WHEEL_ZOOM_INTENSITY * 5 : WHEEL_ZOOM_INTENSITY;
    setView(zoomAround(e.clientX, e.clientY, view.current.scale * Math.exp(-deltaY * intensity)));
  };

  // One delegated handler for every card instead of a closure per card.
  const onNodeClick = (e) => {
    const card = e.target.closest("[data-id]");
    if (card) onSelect(card.dataset.id);
  };

  return (
    <div
      ref={containerRef}
      className={cx("canvas-container", isPanelOpen && "has-selected")}
      onPointerDown={onPointerDown}
      onPointerMove={onPointerMove}
      onPointerUp={onPointerUp}
      onPointerCancel={onPointerUp}
      onClickCapture={onClickCapture}
      onDoubleClick={onDoubleClick}
      onWheel={onWheel}
    >
      <div ref={layerRef} className="canvas-layer">
        <svg className="edges-layer" aria-hidden="true">
          {links.map((link, i) => (
            <path
              key={i}
              d={linkPath(link)}
              className={cx(
                "tree-link",
                link.isSpouse && "spouse-link",
                link.isFocalSpouse && "focal-spouse-link",
                link.isPaternal && "paternal-link",
              )}
            />
          ))}
        </svg>

        <div className="nodes-layer" onClick={onNodeClick}>
          {nodes.map(({ data: person, x, y }) => (
            <div
              key={person.id}
              className="node-wrapper"
              // The name lets a selection change morph each card to its new position
              style={{ left: `${x}px`, top: `${y}px`, viewTransitionName: `node-${person.id}` }}
            >
              <MemberNode
                data={person}
                isSelected={person.id === selectedId}
                zhetiAtaGen={zhetiAtaRank.get(person.id)}
              />
            </div>
          ))}
        </div>
      </div>

      <div className="canvas-controls glass">
        <button
          type="button"
          className="control-btn"
          onClick={() => zoomBy(BUTTON_ZOOM_FACTOR)}
          title={t("zoomIn")}
          aria-label={t("zoomIn")}
        >
          +
        </button>
        <button
          type="button"
          className="control-btn"
          onClick={() => zoomBy(1 / BUTTON_ZOOM_FACTOR)}
          title={t("zoomOut")}
          aria-label={t("zoomOut")}
        >
          −
        </button>
        <button
          type="button"
          className="control-btn reset-btn"
          onClick={resetToFocal}
          title={t("resetZoom")}
          aria-label={t("resetZoom")}
        >
          ⌖
        </button>
        <button
          type="button"
          className="control-btn fit-btn"
          onClick={fitAll}
          title={t("fitView")}
          aria-label={t("fitView")}
        >
          <svg
            aria-hidden="true"
            width="16"
            height="16"
            viewBox="0 0 24 24"
            fill="none"
            stroke="currentColor"
            stroke-width="2"
            stroke-linecap="round"
            stroke-linejoin="round"
          >
            <polyline points="15 3 21 3 21 9" />
            <polyline points="9 21 3 21 3 15" />
            <polyline points="21 15 21 21 15 21" />
            <polyline points="3 9 3 3 9 3" />
          </svg>
        </button>
      </div>
    </div>
  );
}
