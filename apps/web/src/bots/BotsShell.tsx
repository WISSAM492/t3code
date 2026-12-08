import "@fontsource/ibm-plex-sans-arabic/arabic-400.css";
import "@fontsource/ibm-plex-sans-arabic/arabic-500.css";
import "@fontsource/ibm-plex-sans-arabic/arabic-600.css";

import type { EnvironmentId, ProjectId } from "@t3tools/contracts";
import { Outlet, useLocation, useParams } from "@tanstack/react-router";
import { useEffect, useState, type CSSProperties } from "react";

import { cn } from "~/lib/utils";
import { appearanceFontStack } from "../appearanceFonts";
import { useMediaQuery } from "../hooks/useMediaQuery";
import { useClientSettings } from "../hooks/useSettings";
import { usePrimaryEnvironmentId } from "../state/environments";

import { BotBrowserProvider } from "./BotBrowserContext";
import { BotBrowserSheet } from "./BotBrowserSheet";
import { BotList } from "./BotList";
import { botAccent } from "./botModel";
import { findBotEntry, useBotList } from "./useBots";

const SIDEBAR_COLLAPSED_STORAGE_KEY = "t3code:bots-sidebar-collapsed";
const BOTS_SANS_FONT_STACK =
  '-apple-system, BlinkMacSystemFont, "Inter Variable", "Segoe UI", "IBM Plex Sans Arabic", system-ui, sans-serif';

function readSidebarCollapsed(): boolean {
  try {
    return window.localStorage.getItem(SIDEBAR_COLLAPSED_STORAGE_KEY) === "1";
  } catch {
    return false;
  }
}

/** Bots mode: its own sidebar and look, beside the coding UI rather than inside it. */
export function BotsShell() {
  const entries = useBotList();
  const params = useParams({ strict: false }) as {
    readonly environmentId?: EnvironmentId;
    readonly projectId?: ProjectId;
  };
  const compact = useMediaQuery("max-md");
  const settings = useClientSettings();
  const primaryEnvironmentId = usePrimaryEnvironmentId();
  const [collapsed, setCollapsed] = useState(readSidebarCollapsed);
  const [browserOpen, setBrowserOpen] = useState(false);
  const toggleCollapsed = () => {
    const next = !collapsed;
    setCollapsed(next);
    try {
      window.localStorage.setItem(SIDEBAR_COLLAPSED_STORAGE_KEY, next ? "1" : "0");
    } catch {
      // Storage may be unavailable in private browsing modes.
    }
  };
  const active =
    params.environmentId === undefined || params.projectId === undefined
      ? null
      : findBotEntry(entries, params.environmentId, params.projectId);
  const browserEnvironmentId =
    active?.project.environmentId ?? entries[0]?.project.environmentId ?? primaryEnvironmentId;
  const accent = botAccent(active?.project.bot);
  const style = {
    "--bot-accent": accent.ui,
    "--bot-accent-fill": accent.fill,
    "--bot-accent-on-fill": accent.onFill,
    "--bot-bubble": accent.bubble,
    "--bot-bubble-foreground": accent.bubbleText,
    ...(settings.fontFamilySans.trim().length > 0
      ? { "--font-sans": appearanceFontStack(settings.fontFamilySans, BOTS_SANS_FONT_STACK) }
      : {}),
  } as CSSProperties;
  const activeKey = active === null ? null : `${active.project.environmentId}:${active.project.id}`;
  const onIndex = useLocation({
    select: (location) => location.pathname.replace(/\/$/, "") === "/bots",
  });

  // oxlint-disable-next-line t3code/no-unreasoned-state-sync -- syncs document PWA manifest, apple-touch-icon, iOS standalone meta tags, title, and theme-color while mounted on /bots
  useEffect(() => {
    const manifestLink = document.querySelector('link[rel="manifest"]');
    const touchIconLink = document.querySelector('link[rel="apple-touch-icon"]');
    const themeMetas = Array.from(document.querySelectorAll('meta[name="theme-color"]'));
    const previousThemeColors = themeMetas.map((meta) => meta.getAttribute("content"));
    const previousTitle = document.title;

    const appleMetaEntries: ReadonlyArray<readonly [string, string]> = [
      ["apple-mobile-web-app-capable", "yes"],
      ["apple-mobile-web-app-status-bar-style", "black-translucent"],
      ["apple-mobile-web-app-title", "Bots"],
    ];
    const managedAppleMetas = appleMetaEntries.map(([name, content]) => {
      const existing = document.querySelector(`meta[name="${name}"]`);
      const element = existing ?? document.createElement("meta");
      const removeOnCleanup = !existing || existing.hasAttribute("data-bots-pwa");
      const previousContent = existing ? existing.getAttribute("content") : null;
      if (!existing) {
        element.setAttribute("name", name);
        element.setAttribute("data-bots-pwa", "");
        document.head.appendChild(element);
      }
      element.setAttribute("content", content);
      return { element, removeOnCleanup, previousContent };
    });

    const previousManifest =
      manifestLink?.getAttribute("href") === "/bots.webmanifest"
        ? "/manifest.webmanifest"
        : (manifestLink?.getAttribute("href") ?? null);
    const previousTouchIcon =
      touchIconLink?.getAttribute("href") === "/bots-apple-touch-icon.png"
        ? "/apple-touch-icon.png"
        : (touchIconLink?.getAttribute("href") ?? null);

    manifestLink?.setAttribute("href", "/bots.webmanifest");
    touchIconLink?.setAttribute("href", "/bots-apple-touch-icon.png");
    document.title = "Bots";

    const syncThemeColor = () => {
      const color = document.documentElement.classList.contains("dark") ? "#101011" : "#f6f6f5";
      for (const meta of themeMetas) meta.setAttribute("content", color);
    };
    syncThemeColor();

    const observer = new MutationObserver(syncThemeColor);
    observer.observe(document.documentElement, { attributes: true, attributeFilter: ["class"] });

    return () => {
      observer.disconnect();
      if (previousManifest !== null) manifestLink?.setAttribute("href", previousManifest);
      if (previousTouchIcon !== null) touchIconLink?.setAttribute("href", previousTouchIcon);
      for (const { element, removeOnCleanup, previousContent } of managedAppleMetas) {
        if (removeOnCleanup) {
          element.remove();
        } else if (previousContent !== null) {
          element.setAttribute("content", previousContent);
        }
      }
      themeMetas.forEach((meta, index) => {
        const prev = previousThemeColors[index];
        if (prev !== null && prev !== undefined) meta.setAttribute("content", prev);
      });
      document.title = previousTitle;
    };
  }, []);

  return (
    <BotBrowserProvider value={{ browserOpen, openBrowser: () => setBrowserOpen(true) }}>
      <div className="bots-shell flex h-dvh min-h-0 w-full min-w-0" style={style}>
        {!compact ? (
          <aside
            className={cn(
              "bots-rail-transition flex shrink-0 flex-col bg-bots-panel [--bots-bg:var(--bots-panel)]",
              collapsed ? "w-19 border-e border-bots-divider" : "w-85",
            )}
          >
            <BotList
              entries={entries}
              activeKey={activeKey}
              variant="sidebar"
              collapsed={collapsed}
              onToggleCollapsed={toggleCollapsed}
              onOpenBrowser={() => setBrowserOpen(true)}
            />
          </aside>
        ) : null}
        <main className="relative flex min-h-0 min-w-0 flex-1 flex-col">
          {compact && onIndex ? (
            <BotList
              entries={entries}
              activeKey={null}
              variant="screen"
              onOpenBrowser={() => setBrowserOpen(true)}
            />
          ) : (
            <Outlet />
          )}
        </main>
        <BotBrowserSheet
          open={browserOpen}
          environmentId={browserEnvironmentId}
          threadId={active?.thread?.id ?? null}
          compact={compact}
          onClose={() => setBrowserOpen(false)}
        />
      </div>
    </BotBrowserProvider>
  );
}
