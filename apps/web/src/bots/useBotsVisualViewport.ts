import { useEffect, type RefObject, type TouchEvent } from "react";

const KEYBOARD_OPEN_THRESHOLD_PX = 120;
// Longer than the keyboard slide, so a leftover pan is only undone once everything is still.
const SETTLE_MS = 350;
const TAP_SLOP_PX = 10;

/**
 * Phones: the shell is sized to the visual viewport, so the composer rests on the keyboard and
 * the header stays put. iOS reports the keyboard's final size as the slide starts; the shell's
 * height transition (bots-viewport-lock) carries the composer up with it.
 */
export function useBotsVisualViewport(
  shellRef: RefObject<HTMLDivElement | null>,
  enabled: boolean,
): void {
  // oxlint-disable-next-line t3code/no-unreasoned-state-sync -- follows window.visualViewport on the phone shell element without a React render per keyboard frame
  useEffect(() => {
    const shell = shellRef.current;
    const viewport = window.visualViewport;
    if (!enabled || shell === null || viewport === null || viewport === undefined) return;
    const root = document.documentElement;
    root.setAttribute("data-bots-viewport-lock", "");
    let settle = 0;

    const apply = () => {
      // Pinch zoom also shrinks the visual viewport; the layout stays as it is.
      if (viewport.scale > 1.01) return;
      const height = Math.round(viewport.height);
      shell.style.setProperty("--bots-vvh", `${height}px`);
      // innerHeight shrinks with the keyboard on iPhone; the root's client height does not.
      shell.toggleAttribute(
        "data-keyboard-open",
        root.clientHeight - height > KEYBOARD_OPEN_THRESHOLD_PX,
      );
      window.clearTimeout(settle);
      settle = window.setTimeout(() => {
        if (viewport.offsetTop > 0 || window.scrollX !== 0 || window.scrollY !== 0) {
          window.scrollTo(0, 0);
        }
      }, SETTLE_MS);
    };

    apply();
    viewport.addEventListener("resize", apply);
    viewport.addEventListener("scroll", apply);
    return () => {
      window.clearTimeout(settle);
      viewport.removeEventListener("resize", apply);
      viewport.removeEventListener("scroll", apply);
      root.removeAttribute("data-bots-viewport-lock");
      shell.removeAttribute("data-keyboard-open");
      shell.style.removeProperty("--bots-vvh");
    };
  }, [enabled, shellRef]);
}

type BottomField = HTMLInputElement | HTMLTextAreaElement;
const touchStarts = new WeakMap<BottomField, { readonly x: number; readonly y: number }>();

/**
 * iOS pans the page to reveal a focused field the keyboard would cover, and that animated pan
 * can't be followed without the page jumping. A tap focuses the field while it is lifted to the
 * top of the screen, so there is nothing to reveal; it drops back before the next paint.
 */
export const focusWithoutKeyboardPan = {
  onTouchStart(event: TouchEvent<BottomField>) {
    const touch = event.touches[0];
    if (touch !== undefined) {
      touchStarts.set(event.currentTarget, { x: touch.clientX, y: touch.clientY });
    }
  },
  onTouchEnd(event: TouchEvent<BottomField>) {
    const field = event.currentTarget;
    const start = touchStarts.get(field);
    const touch = event.changedTouches[0];
    touchStarts.delete(field);
    if (document.activeElement === field || field.disabled || field.readOnly) return;
    if (!document.documentElement.hasAttribute("data-bots-viewport-lock")) return;
    if (start === undefined || touch === undefined) return;
    if (Math.hypot(touch.clientX - start.x, touch.clientY - start.y) > TAP_SLOP_PX) return;
    event.preventDefault();
    field.style.transform = `translateY(${-field.getBoundingClientRect().top}px)`;
    field.focus({ preventScroll: true });
    window.requestAnimationFrame(() => field.style.removeProperty("transform"));
  },
};
