import { useEffect, useEffectEvent, type RefObject } from "react";

const EDGE_PX = 20;
const SLOP_PX = 10;
// How far the chat slides to show the times beside each message.
const TIME_REVEAL_PX = 72;
// How far a message travels before letting go starts a reply.
const REPLY_TRIGGER_PX = 64;
const REPLY_MAX_PX = 96;
const SETTLE = "transform 320ms cubic-bezier(0.32, 0.72, 0, 1)";

// Follows the finger fully at first, then stiffens toward the limit.
function resist(distance: number, limit: number): number {
  return limit * (1 - Math.exp(-distance / limit));
}

function settle(element: HTMLElement) {
  element.style.transition = SETTLE;
  element.style.transform = "";
  const done = () => {
    element.style.removeProperty("transition");
    element.removeEventListener("transitionend", done);
  };
  element.addEventListener("transitionend", done);
}

/**
 * Phone chat gestures, like a native messenger: dragging the chat leftward reveals each
 * message's time at the edge, and dragging a message rightward past the trigger replies to it.
 * Rows carry `data-bots-swipe-row` with their message id; the first child of the scroller is
 * what slides for the times. Touches at the screen edges belong to the back swipe.
 */
export function useBotsMessageSwipes(
  scrollerRef: RefObject<HTMLElement | null>,
  enabled: boolean,
  onReply: (messageId: string) => void,
) {
  const reply = useEffectEvent(onReply);

  // oxlint-disable-next-line t3code/no-unreasoned-state-sync -- drives touch gestures imperatively on the chat scroller; touchmove must be non-passive to hold scrolling still while swiping sideways
  useEffect(() => {
    const scroller = scrollerRef.current;
    if (!enabled || scroller === null) return;
    let gesture: {
      readonly x: number;
      readonly y: number;
      readonly row: HTMLElement | null;
      mode: "pending" | "scroll" | "times" | "reply";
      armed: boolean;
    } | null = null;

    const parts = (row: HTMLElement) => ({
      message: row.querySelector<HTMLElement>(":scope > [data-bot-message-id]"),
      icon: row.querySelector<HTMLElement>(":scope > [data-bots-swipe-reply]"),
    });

    const onTouchStart = (event: TouchEvent) => {
      const touch = event.touches[0];
      gesture = null;
      if (event.touches.length !== 1 || touch === undefined) return;
      if (touch.clientX <= EDGE_PX || touch.clientX >= window.innerWidth - EDGE_PX) return;
      const target = event.target instanceof Element ? event.target : null;
      gesture = {
        x: touch.clientX,
        y: touch.clientY,
        row: target?.closest<HTMLElement>("[data-bots-swipe-row]") ?? null,
        mode: "pending",
        armed: false,
      };
    };

    const onTouchMove = (event: TouchEvent) => {
      const touch = event.touches[0];
      if (gesture === null || touch === undefined || gesture.mode === "scroll") return;
      const dx = touch.clientX - gesture.x;
      const dy = touch.clientY - gesture.y;
      if (gesture.mode === "pending") {
        if (Math.abs(dx) < SLOP_PX && Math.abs(dy) < SLOP_PX) return;
        if (Math.abs(dx) < Math.abs(dy) * 1.3) {
          gesture.mode = "scroll";
          return;
        }
        gesture.mode = dx < 0 ? "times" : gesture.row !== null ? "reply" : "scroll";
        if (gesture.mode === "scroll") return;
      }
      event.preventDefault();
      if (gesture.mode === "times") {
        const content = scroller.firstElementChild;
        if (!(content instanceof HTMLElement)) return;
        const offset = resist(Math.max(0, -dx), TIME_REVEAL_PX);
        content.style.transform = `translate3d(${-offset}px, 0, 0)`;
        return;
      }
      if (gesture.row === null) return;
      const { message, icon } = parts(gesture.row);
      const offset = resist(Math.max(0, dx), REPLY_MAX_PX);
      if (message !== null) message.style.transform = `translate3d(${offset}px, 0, 0)`;
      gesture.armed = offset >= REPLY_TRIGGER_PX;
      if (icon !== null) {
        icon.style.opacity = String(Math.min(1, offset / REPLY_TRIGGER_PX));
        icon.toggleAttribute("data-armed", gesture.armed);
      }
    };

    const onTouchEnd = () => {
      const current = gesture;
      gesture = null;
      if (current === null) return;
      if (current.mode === "times") {
        const content = scroller.firstElementChild;
        if (content instanceof HTMLElement) settle(content);
        return;
      }
      if (current.mode !== "reply" || current.row === null) return;
      const { message, icon } = parts(current.row);
      if (message !== null) settle(message);
      if (icon !== null) {
        icon.style.removeProperty("opacity");
        icon.removeAttribute("data-armed");
      }
      const messageId = current.row.dataset.botsSwipeRow;
      if (current.armed && messageId !== undefined) reply(messageId);
    };

    scroller.addEventListener("touchstart", onTouchStart, { passive: true });
    scroller.addEventListener("touchmove", onTouchMove, { passive: false });
    scroller.addEventListener("touchend", onTouchEnd);
    scroller.addEventListener("touchcancel", onTouchEnd);
    return () => {
      scroller.removeEventListener("touchstart", onTouchStart);
      scroller.removeEventListener("touchmove", onTouchMove);
      scroller.removeEventListener("touchend", onTouchEnd);
      scroller.removeEventListener("touchcancel", onTouchEnd);
    };
  }, [enabled, scrollerRef]);
}
