import { useGT } from "gt-react";
import { useRef } from "react";

export const BOTS_SIDEBAR_DEFAULT_WIDTH = 340;
const MIN_WIDTH = 260;
const MAX_WIDTH = 460;
const RAIL_WIDTH = 76;
// Dragged this narrow, the sidebar folds into the rail; dragged back past the wider mark, it opens.
const COLLAPSE_BELOW = 190;
const EXPAND_ABOVE = 230;
const KEY_STEP = 16;

export function clampSidebarWidth(width: number): number {
  return Math.round(Math.min(MAX_WIDTH, Math.max(MIN_WIDTH, width)));
}

/**
 * The desktop sidebar's drag edge, rendered inside the sidebar. While dragging it writes the width
 * straight to the sidebar (`data-resizing` turns its transition off); folding and opening go
 * through state so they animate.
 */
export function BotsSidebarResizer({
  collapsed,
  width,
  onCollapsedChange,
  onWidthChange,
}: {
  readonly collapsed: boolean;
  readonly width: number;
  readonly onCollapsedChange: (collapsed: boolean) => void;
  readonly onWidthChange: (width: number) => void;
}) {
  const gt = useGT();
  const drag = useRef<{
    readonly aside: HTMLElement;
    readonly left: number;
    width: number;
    collapsed: boolean;
  } | null>(null);

  // Lets an opening animation finish before the width follows the pointer again.
  const resumeResizingAfterTransition = (element: HTMLElement) => {
    const resume = (event: TransitionEvent) => {
      if (event.target !== element || event.propertyName !== "width") return;
      element.removeEventListener("transitionend", resume);
      if (drag.current !== null && !drag.current.collapsed) element.dataset.resizing = "";
    };
    element.addEventListener("transitionend", resume);
  };

  const finish = () => {
    const current = drag.current;
    drag.current = null;
    if (current === null) return;
    delete current.aside.dataset.resizing;
    if (!current.collapsed) onWidthChange(current.width);
  };

  return (
    <div
      role="separator"
      aria-orientation="vertical"
      aria-label={gt`Resize sidebar`}
      aria-valuemin={RAIL_WIDTH}
      aria-valuemax={MAX_WIDTH}
      aria-valuenow={collapsed ? RAIL_WIDTH : width}
      tabIndex={0}
      className="bots-rail-handle absolute inset-y-0 -end-1.5 z-30 w-3 cursor-col-resize"
      onPointerDown={(event) => {
        const aside = event.currentTarget.parentElement;
        if (event.button !== 0 || aside === null) return;
        event.preventDefault();
        event.currentTarget.setPointerCapture(event.pointerId);
        drag.current = {
          aside,
          left: aside.getBoundingClientRect().left,
          width: collapsed ? RAIL_WIDTH : width,
          collapsed,
        };
        if (!collapsed) aside.dataset.resizing = "";
      }}
      onPointerMove={(event) => {
        const current = drag.current;
        if (current === null) return;
        const { aside } = current;
        const pointer = event.clientX - current.left;
        if (!current.collapsed && pointer < COLLAPSE_BELOW) {
          current.collapsed = true;
          delete aside.dataset.resizing;
          onCollapsedChange(true);
          return;
        }
        if (current.collapsed) {
          if (pointer <= EXPAND_ABOVE) return;
          current.collapsed = false;
          current.width = clampSidebarWidth(pointer);
          resumeResizingAfterTransition(aside);
          onWidthChange(current.width);
          onCollapsedChange(false);
          return;
        }
        current.width = clampSidebarWidth(pointer);
        aside.style.width = `${current.width}px`;
      }}
      onPointerUp={finish}
      onPointerCancel={finish}
      onDoubleClick={() => {
        onCollapsedChange(false);
        onWidthChange(BOTS_SIDEBAR_DEFAULT_WIDTH);
      }}
      onKeyDown={(event) => {
        if (event.key !== "ArrowLeft" && event.key !== "ArrowRight") return;
        event.preventDefault();
        const step = event.key === "ArrowRight" ? KEY_STEP : -KEY_STEP;
        if (collapsed) {
          if (step > 0) onCollapsedChange(false);
          return;
        }
        if (width + step < MIN_WIDTH) {
          onCollapsedChange(true);
          return;
        }
        onWidthChange(clampSidebarWidth(width + step));
      }}
    />
  );
}
