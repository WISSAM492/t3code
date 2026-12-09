import "@fontsource/ibm-plex-sans-arabic/arabic-400.css";
import "@fontsource/ibm-plex-sans-arabic/arabic-500.css";
import "@fontsource/ibm-plex-sans-arabic/arabic-600.css";

import type { EnvironmentId, ProjectId } from "@t3tools/contracts";
import { Outlet, useMatch, useNavigate, useParams } from "@tanstack/react-router";
import { useEffect, useRef, useState, type CSSProperties } from "react";
import { createPortal } from "react-dom";

import { cn } from "~/lib/utils";
import { appearanceFontStack } from "../appearanceFonts";
import { useMediaQuery } from "../hooks/useMediaQuery";
import { syncBrowserChromeTheme } from "../hooks/useTheme";
import { useClientSettings } from "../hooks/useSettings";
import { usePrimaryEnvironmentId } from "../state/environments";

import { BotBrowserProvider } from "./BotBrowserContext";
import { BotBrowserSheet } from "./BotBrowserSheet";
import { BotList } from "./BotList";
import { botAccent } from "./botModel";
import { findBotEntry, useBotList } from "./useBots";
import {
  blockShellZoom,
  installSwipeBack,
  isStandaloneApp,
  replaceBotsHistory,
} from "./botsNativeFeel";
import {
  BOTS_SIDEBAR_DEFAULT_WIDTH,
  BotsSidebarResizer,
  clampSidebarWidth,
} from "./BotsSidebarResizer";
import { useBotsVisualViewport } from "./useBotsVisualViewport";

const SIDEBAR_COLLAPSED_STORAGE_KEY = "t3code:bots-sidebar-collapsed";
const SIDEBAR_WIDTH_STORAGE_KEY = "t3code:bots-sidebar-width";
const BOTS_SANS_FONT_STACK =
  '-apple-system, BlinkMacSystemFont, "Inter Variable", "Segoe UI", "IBM Plex Sans Arabic", system-ui, sans-serif';

function readSidebarCollapsed(): boolean {
  try {
    return window.localStorage.getItem(SIDEBAR_COLLAPSED_STORAGE_KEY) === "1";
  } catch {
    return false;
  }
}

function readSidebarWidth(): number {
  try {
    const stored = Number(window.localStorage.getItem(SIDEBAR_WIDTH_STORAGE_KEY));
    return stored > 0 ? clampSidebarWidth(stored) : BOTS_SIDEBAR_DEFAULT_WIDTH;
  } catch {
    return BOTS_SIDEBAR_DEFAULT_WIDTH;
  }
}

function storeSidebarPreference(key: string, value: string) {
  try {
    window.localStorage.setItem(key, value);
  } catch {
    // Storage may be unavailable in private browsing modes.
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
  const [sidebarWidth, setSidebarWidth] = useState(readSidebarWidth);
  const [browserOpen, setBrowserOpen] = useState(false);
  const shellRef = useRef<HTMLDivElement | null>(null);
  const screenLayerRef = useRef<HTMLDivElement | null>(null);
  const listLayerRef = useRef<HTMLDivElement | null>(null);
  const navigate = useNavigate();
  useBotsVisualViewport(shellRef, compact);
  const setSidebarCollapsed = (next: boolean) => {
    setCollapsed(next);
    storeSidebarPreference(SIDEBAR_COLLAPSED_STORAGE_KEY, next ? "1" : "0");
  };
  const toggleCollapsed = () => setSidebarCollapsed(!collapsed);
  const resizeSidebar = (width: number) => {
    setSidebarWidth(width);
    storeSidebarPreference(SIDEBAR_WIDTH_STORAGE_KEY, String(width));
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
  // From the rendered match, not the pending location: a screen transition snapshots the old
  // screen after navigation starts.
  const onIndex = useMatch({ from: "/bots/", shouldThrow: false }) !== undefined;

  // oxlint-disable-next-line t3code/no-unreasoned-state-sync -- installs document gesture listeners and a history.pushState wrapper while the phone shell is mounted
  useEffect(() => {
    const shell = shellRef.current;
    if (!compact || shell === null) return;
    const cleanups = [blockShellZoom(shell)];
    if (isStandaloneApp()) {
      cleanups.push(
        replaceBotsHistory(),
        installSwipeBack({
          screen: () => screenLayerRef.current,
          under: () => listLayerRef.current,
          canSwipe: () =>
            document.querySelector('[data-bots-motion="profile-sheet"], [role="dialog"]') === null,
          onBack: () => navigate({ to: "/bots" }),
        }),
      );
    }
    return () => {
      for (const cleanup of cleanups) cleanup();
    };
  }, [compact, navigate]);

  // oxlint-disable-next-line t3code/no-unreasoned-state-sync -- syncs document PWA manifest, apple-touch-icon, iOS standalone meta tags, title, and theme-color while mounted on /bots
  useEffect(() => {
    const manifestLink = document.querySelector('link[rel="manifest"]');
    const touchIconLink = document.querySelector('link[rel="apple-touch-icon"]');
    const themeMetas = Array.from(document.querySelectorAll('meta[name="theme-color"]'));
    const previousThemeColors = themeMetas.map((meta) => meta.getAttribute("content"));
    const previousTitle = document.title;

    const appleMetaEntries: ReadonlyArray<readonly [string, string]> = [
      ["apple-mobile-web-app-capable", "yes"],
      ["apple-mobile-web-app-status-bar-style", "default"],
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

    const previousRootBackground = document.documentElement.style.backgroundColor;
    const previousBodyBackground = document.body.style.backgroundColor;

    const syncThemeColor = () => {
      // Matches the shell's canvas so the status bar, overscroll, and keyboard area read as one surface.
      const isDark = document.documentElement.classList.contains("dark");
      const color = isDark ? "#141414" : "#f6f6f5";
      const expectedRgb = isDark ? "rgb(20, 20, 20)" : "rgb(246, 246, 245)";
      if (
        document.documentElement.style.backgroundColor !== color &&
        document.documentElement.style.backgroundColor !== expectedRgb
      ) {
        document.documentElement.style.backgroundColor = color;
      }
      if (
        document.body.style.backgroundColor !== color &&
        document.body.style.backgroundColor !== expectedRgb
      ) {
        document.body.style.backgroundColor = color;
      }
      for (const meta of themeMetas) {
        if (meta.getAttribute("content") !== color) meta.setAttribute("content", color);
      }
    };
    syncThemeColor();

    const observer = new MutationObserver(syncThemeColor);
    observer.observe(document.documentElement, {
      attributes: true,
      attributeFilter: ["class", "style", "data-theme-id"],
    });
    observer.observe(document.body, { attributes: true, attributeFilter: ["style"] });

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
      document.documentElement.style.backgroundColor = previousRootBackground;
      document.body.style.backgroundColor = previousBodyBackground;
      document.title = previousTitle;
      window.requestAnimationFrame(() => syncBrowserChromeTheme());
    };
  }, []);

  return (
    <BotBrowserProvider value={{ browserOpen, openBrowser: () => setBrowserOpen(true) }}>
      <div
        ref={shellRef}
        className={cn(
          "bots-shell flex min-h-0 w-full min-w-0",
          compact ? "bots-viewport-lock bots-native-touch" : "h-dvh",
        )}
        style={style}
      >
        {compact && typeof document !== "undefined"
          ? createPortal(<div aria-hidden="true" className="bots-ios-edge-fix" />, document.body)
          : null}
        {!compact ? (
          <aside
            className={cn(
              "bots-rail-transition relative flex shrink-0 flex-col bg-bots-panel [--bots-bg:var(--bots-panel)]",
              collapsed && "w-19 border-e border-bots-divider",
            )}
            style={collapsed ? undefined : { width: sidebarWidth }}
          >
            <BotsSidebarResizer
              collapsed={collapsed}
              width={sidebarWidth}
              onCollapsedChange={setSidebarCollapsed}
              onWidthChange={resizeSidebar}
            />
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
          {compact ? (
            <>
              {/* The list stays mounted under a bot's screen, keeping its scroll position and
                  giving the back swipe something real to reveal. */}
              <div
                ref={listLayerRef}
                className="bots-stack-under absolute inset-0 flex flex-col"
                data-covered={onIndex ? undefined : ""}
                inert={!onIndex}
              >
                <BotList
                  entries={entries}
                  activeKey={null}
                  variant="screen"
                  onOpenBrowser={() => setBrowserOpen(true)}
                />
              </div>
              {onIndex ? null : (
                <div
                  ref={screenLayerRef}
                  className="bots-stack-screen absolute inset-0 z-10 flex flex-col bg-bots-bg"
                >
                  <Outlet />
                </div>
              )}
            </>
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
