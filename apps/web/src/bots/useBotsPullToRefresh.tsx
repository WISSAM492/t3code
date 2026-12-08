import { useEffect, useEffectEvent, useState } from "react";

const TRIGGER_PX = 68;
const HOLD_PX = 54;
const MAX_PX = 128;
const MIN_SPIN_MS = 650;
const SETTLE = "transform 320ms cubic-bezier(0.32, 0.72, 0, 1)";

// Pulls harder the further it goes, like iOS's rubber band.
function resist(distance: number): number {
  return MAX_PX * (1 - Math.exp(-distance / (MAX_PX * 1.8)));
}

/**
 * iOS-style pull to refresh for a bots scroll view. Attach the returned ref to a `relative`
 * element that wraps the scroll content, with `BotsPullIndicator` as its first child. The gesture only starts
 * at the top of the nearest `.bots-scroll`, and the native bounce is held back while pulling.
 */
export function useBotsPullToRefresh(onRefresh: () => Promise<unknown> | void) {
  const [content, setContent] = useState<HTMLElement | null>(null);
  const refresh = useEffectEvent(() => onRefresh());

  // oxlint-disable-next-line t3code/no-unreasoned-state-sync -- drives the pull gesture imperatively on the mounted content; touchmove must be non-passive to hold back iOS's bounce
  useEffect(() => {
    if (content === null) return;
    const scroller = content.closest<HTMLElement>(".bots-scroll") ?? content.parentElement;
    const indicator = content.querySelector<HTMLElement>("[data-bots-pull]");
    if (scroller === null || indicator === null) return;
    let start: number | null = null;
    let pulled = 0;
    let busy = false;

    const show = (distance: number) => {
      pulled = distance;
      content.style.transform = distance === 0 ? "" : `translate3d(0, ${distance}px, 0)`;
      indicator.style.opacity = String(Math.min(1, distance / TRIGGER_PX));
      indicator.style.setProperty("--bots-pull-turn", `${distance * 3}deg`);
      indicator.toggleAttribute("data-armed", distance >= TRIGGER_PX);
    };
    const settleTo = (distance: number) => {
      content.style.transition = SETTLE;
      show(distance);
      const done = () => {
        content.style.removeProperty("transition");
        content.removeEventListener("transitionend", done);
      };
      content.addEventListener("transitionend", done);
    };

    const onTouchStart = (event: TouchEvent) => {
      start =
        !busy && event.touches.length === 1 && scroller.scrollTop <= 0
          ? (event.touches[0]?.clientY ?? null)
          : null;
    };
    const onTouchMove = (event: TouchEvent) => {
      const y = event.touches[0]?.clientY;
      if (start === null || y === undefined) return;
      const distance = y - start;
      if (distance <= 0 || scroller.scrollTop > 0) {
        if (pulled > 0) show(0);
        return;
      }
      event.preventDefault();
      show(resist(distance));
    };
    const onTouchEnd = () => {
      if (start === null) return;
      start = null;
      if (pulled < TRIGGER_PX) {
        if (pulled > 0) settleTo(0);
        return;
      }
      busy = true;
      indicator.setAttribute("data-refreshing", "");
      settleTo(HOLD_PX);
      const minimum = new Promise((resolve) => window.setTimeout(resolve, MIN_SPIN_MS));
      void Promise.all([Promise.resolve(refresh()).catch(() => undefined), minimum]).then(() => {
        indicator.removeAttribute("data-refreshing");
        settleTo(0);
        busy = false;
      });
    };

    content.addEventListener("touchstart", onTouchStart, { passive: true });
    content.addEventListener("touchmove", onTouchMove, { passive: false });
    content.addEventListener("touchend", onTouchEnd);
    content.addEventListener("touchcancel", onTouchEnd);
    return () => {
      content.removeEventListener("touchstart", onTouchStart);
      content.removeEventListener("touchmove", onTouchMove);
      content.removeEventListener("touchend", onTouchEnd);
      content.removeEventListener("touchcancel", onTouchEnd);
      content.style.removeProperty("transform");
      content.style.removeProperty("transition");
    };
  }, [content]);

  return setContent;
}

export function BotsPullIndicator() {
  return (
    <span aria-hidden="true" data-bots-pull="" className="bots-pull-indicator">
      <svg viewBox="0 0 24 24" className="size-5.5" fill="none">
        <circle
          cx="12"
          cy="12"
          r="9"
          stroke="currentColor"
          strokeOpacity="0.18"
          strokeWidth="2.5"
        />
        <path
          d="M12 3a9 9 0 0 1 9 9"
          stroke="currentColor"
          strokeWidth="2.5"
          strokeLinecap="round"
        />
      </svg>
    </span>
  );
}
