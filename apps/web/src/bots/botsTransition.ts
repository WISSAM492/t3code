import type { NavigateOptions } from "@tanstack/react-router";

type ViewTransitionOptions = Exclude<NonNullable<NavigateOptions["viewTransition"]>, boolean>;

type BotsLocation = { readonly pathname: string; readonly search: unknown };

// List, then a bot (or the new-bot form), then that bot's profile.
function botsDepth(location: BotsLocation): number | null {
  const path = location.pathname.replace(/\/+$/, "");
  if (path === "/bots") return 0;
  if (!path.startsWith("/bots/")) return null;
  const panel = (location.search as { readonly panel?: unknown } | null)?.panel;
  return panel === "profile" ? 2 : 1;
}

/**
 * Phone screen motion: list and chat push and pop like a native navigation stack. Desktop keeps its sidebar and drawer, so it navigates without a view transition.
 */
export const botsViewTransition: ViewTransitionOptions = {
  types: ({ fromLocation, toLocation }) => {
    if (fromLocation === undefined) return false;
    if (!window.matchMedia("(width < 48rem)").matches) return false;
    if (window.matchMedia("(prefers-reduced-motion: reduce)").matches) return false;
    const from = botsDepth(fromLocation);
    const to = botsDepth(toLocation);
    if (from === null || to === null || from === to) return false;
    // The profile sheet animates its live elements (botsProfileMotion.ts).
    if (from === 2 || to === 2) return false;
    return [to > from ? "bots-push" : "bots-pop"];
  },
};
