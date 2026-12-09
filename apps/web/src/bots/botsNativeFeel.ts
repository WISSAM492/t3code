/**
 * Home-screen app polish for phones: the bots stack owns its navigation and gestures, so Safari's
 * page behaviours (edge swipe history, pinch zoom, history entries per screen) stay out of it.
 */

const EDGE_PX = 20;
const IOS_EASE = "cubic-bezier(0.32, 0.72, 0, 1)";
const RECEDE_PX_RATIO = 0.28;
const RECEDE_OPACITY = 0.55;

export function isStandaloneApp(): boolean {
  return (
    window.matchMedia("(display-mode: standalone)").matches ||
    (navigator as Navigator & { readonly standalone?: boolean }).standalone === true
  );
}

function isBotsPath(url: string | URL | null | undefined): boolean {
  if (url === null || url === undefined) return false;
  const { pathname } = new URL(url, window.location.href);
  return pathname === "/bots" || pathname.startsWith("/bots/");
}

/**
 * Installed app: moving between bots screens replaces the history entry instead of adding one,
 * so iOS's own edge swipe has no page to go back to if it ever slips past the touch guard.
 */
export function replaceBotsHistory(): () => void {
  const original = window.history.pushState;
  window.history.pushState = function pushState(data, unused, url) {
    if (isBotsPath(window.location.href) && isBotsPath(url)) {
      window.history.replaceState(data, unused, url);
      return;
    }
    original.call(window.history, data, unused, url);
  };
  return () => {
    window.history.pushState = original;
  };
}

/** Pinch zoom belongs to the image viewer, not the app chrome. */
export function blockShellZoom(shell: HTMLElement): () => void {
  const block = (event: Event) => {
    if (event.target instanceof Node && shell.contains(event.target)) event.preventDefault();
  };
  document.addEventListener("gesturestart", block);
  document.addEventListener("gesturechange", block);
  return () => {
    document.removeEventListener("gesturestart", block);
    document.removeEventListener("gesturechange", block);
  };
}

interface SwipeBackOptions {
  /** The screen above the list; the gesture only starts on touches inside it. */
  readonly screen: () => HTMLElement | null;
  /** The list underneath, revealed as the screen slides away. */
  readonly under: () => HTMLElement | null;
  readonly canSwipe: () => boolean;
  /** Navigates back without a view transition; resolves once the list is showing. */
  readonly onBack: () => Promise<void>;
}

/**
 * iOS starts its history swipe from either edge; a cancelled touchstart there stops it. Inside a
 * bots screen the same touch drives our own back swipe, which tracks the finger and can be
 * abandoned halfway like a native navigation stack.
 */
export function installSwipeBack(options: SwipeBackOptions): () => void {
  let drag: {
    readonly screen: HTMLElement;
    readonly under: HTMLElement | null;
    readonly startX: number;
    readonly startY: number;
    readonly width: number;
    tracking: boolean;
    samples: Array<{ readonly x: number; readonly t: number }>;
  } | null = null;
  let tapTarget: Element | null = null;

  const place = (screen: HTMLElement, under: HTMLElement | null, progress: number) => {
    screen.style.transform = `translate3d(${progress * 100}%, 0, 0)`;
    if (under === null) return;
    under.style.transform = `translate3d(${-RECEDE_PX_RATIO * 100 * (1 - progress)}%, 0, 0)`;
    under.style.opacity = String(RECEDE_OPACITY + (1 - RECEDE_OPACITY) * progress);
  };

  const reset = (screen: HTMLElement, under: HTMLElement | null) => {
    screen.style.removeProperty("transform");
    screen.removeAttribute("data-swiping");
    if (under === null) return;
    under.style.removeProperty("transform");
    under.style.removeProperty("opacity");
    under.removeAttribute("data-revealed");
  };

  const onTouchStart = (event: TouchEvent) => {
    const touch = event.touches[0];
    if (event.touches.length !== 1 || touch === undefined) return;
    const atEdge = touch.clientX <= EDGE_PX || touch.clientX >= window.innerWidth - EDGE_PX;
    if (!atEdge) return;
    // Cancelling the touch also cancels its click, so a tap is replayed on touchend.
    event.preventDefault();
    tapTarget = event.target instanceof Element ? event.target : null;
    const screen = options.screen();
    if (
      touch.clientX > EDGE_PX ||
      screen === null ||
      !(event.target instanceof Node && screen.contains(event.target)) ||
      !options.canSwipe()
    ) {
      return;
    }
    drag = {
      screen,
      under: options.under(),
      startX: touch.clientX,
      startY: touch.clientY,
      width: screen.getBoundingClientRect().width,
      tracking: false,
      samples: [{ x: touch.clientX, t: event.timeStamp }],
    };
  };

  const onTouchMove = (event: TouchEvent) => {
    const touch = event.touches[0];
    if (drag === null || touch === undefined) return;
    const dx = touch.clientX - drag.startX;
    const dy = touch.clientY - drag.startY;
    if (!drag.tracking) {
      if (Math.abs(dx) < 6 && Math.abs(dy) < 6) return;
      if (Math.abs(dy) > Math.abs(dx) || dx < 0) {
        drag = null;
        return;
      }
      drag.tracking = true;
      tapTarget = null;
      for (const animation of drag.screen.getAnimations()) animation.cancel();
      drag.screen.setAttribute("data-swiping", "");
      drag.under?.setAttribute("data-revealed", "");
    }
    event.preventDefault();
    drag.samples = [...drag.samples.slice(-4), { x: touch.clientX, t: event.timeStamp }];
    place(drag.screen, drag.under, Math.max(0, dx) / drag.width);
  };

  const settle = (current: NonNullable<typeof drag>, progress: number, complete: boolean) => {
    const { screen, under } = current;
    const to = complete ? 1 : 0;
    const duration = Math.max(140, 320 * Math.abs(to - progress));
    const timing = { duration, easing: IOS_EASE, fill: "forwards" } as const;
    const slide = screen.animate(
      [
        { transform: `translate3d(${progress * 100}%, 0, 0)` },
        { transform: `translate3d(${to * 100}%, 0, 0)` },
      ],
      timing,
    );
    under?.animate(
      [
        {
          transform: `translate3d(${-RECEDE_PX_RATIO * 100 * (1 - progress)}%, 0, 0)`,
          opacity: RECEDE_OPACITY + (1 - RECEDE_OPACITY) * progress,
        },
        {
          transform: `translate3d(${-RECEDE_PX_RATIO * 100 * (1 - to)}%, 0, 0)`,
          opacity: RECEDE_OPACITY + (1 - RECEDE_OPACITY) * to,
        },
      ],
      timing,
    );
    void slide.finished.then(
      async () => {
        if (complete) {
          // The screen stays slid away (fill: forwards) until navigation unmounts it, and the
          // list keeps its final place so nothing flashes in between.
          for (const animation of under?.getAnimations() ?? []) animation.cancel();
          if (under !== null) place(screen, under, 1);
          await options.onBack().catch(() => undefined);
          window.requestAnimationFrame(() => reset(screen, under));
        } else {
          slide.cancel();
          for (const animation of under?.getAnimations() ?? []) animation.cancel();
          reset(screen, under);
        }
      },
      () => reset(screen, under),
    );
  };

  const onTouchEnd = (event: TouchEvent) => {
    const current = drag;
    drag = null;
    if (current === null || !current.tracking) {
      const target = tapTarget;
      tapTarget = null;
      const control = target?.closest<HTMLElement>("a, button, [role='button'], input, textarea");
      if (control instanceof HTMLInputElement || control instanceof HTMLTextAreaElement) {
        control.focus();
      } else {
        control?.click();
      }
      return;
    }
    const touch = event.changedTouches[0];
    const x = touch?.clientX ?? current.startX;
    const progress = Math.max(0, x - current.startX) / current.width;
    const first = current.samples[0];
    const velocity =
      first === undefined ? 0 : (x - first.x) / Math.max(1, event.timeStamp - first.t);
    settle(current, progress, progress > 0.35 || velocity > 0.45);
  };

  const onTouchCancel = () => {
    const current = drag;
    drag = null;
    tapTarget = null;
    if (current?.tracking === true) settle(current, 0, false);
  };

  document.addEventListener("touchstart", onTouchStart, { passive: false });
  document.addEventListener("touchmove", onTouchMove, { passive: false });
  document.addEventListener("touchend", onTouchEnd);
  document.addEventListener("touchcancel", onTouchCancel);
  return () => {
    document.removeEventListener("touchstart", onTouchStart);
    document.removeEventListener("touchmove", onTouchMove);
    document.removeEventListener("touchend", onTouchEnd);
    document.removeEventListener("touchcancel", onTouchCancel);
  };
}
