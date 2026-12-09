import { Tooltip as TooltipPrimitive } from "@base-ui/react/tooltip";
import { scopeThreadRef } from "@t3tools/client-runtime/environment";
import { Link, useNavigate } from "@tanstack/react-router";
import { T, useGT, useMessages } from "gt-react";
import {
  GlobeIcon,
  LayoutGridIcon,
  PanelLeftCloseIcon,
  PanelLeftOpenIcon,
  PlusIcon,
  SearchIcon,
  SettingsIcon,
  XIcon,
} from "lucide-react";
import { useState } from "react";

import { cn } from "~/lib/utils";
import { textDirection } from "~/textDirection";
import { useClientSettings } from "../hooks/useSettings";
import { useTimelineVisibleTurnItems } from "../state/entities";
import { useNavigateToMainApp } from "../components/sidebar/mainAppLocation";
import { environmentCatalog } from "../connection/catalog";
import { useAtomCommand } from "../state/use-atom-command";

import { BotAvatar, MainBotBadge } from "./BotAvatar";
import { formatBotListTime } from "./botTime";
import { filterBotList, latestMessagePreview, type BotListEntry } from "./botModel";
import { botsViewTransition } from "./botsTransition";
import { BotsPullIndicator, useBotsPullToRefresh } from "./useBotsPullToRefresh";
import { focusWithoutKeyboardPan } from "./useBotsVisualViewport";

/**
 * The last message of the bot's newest conversation. Conversation summaries carry no message text,
 * so the row reads the recent page of that conversation; it changes when a message finishes, not
 * with every streamed word.
 */
function useLatestMessagePreview(entry: BotListEntry): string {
  const ref =
    entry.thread === null ? null : scopeThreadRef(entry.project.environmentId, entry.thread.id);
  return latestMessagePreview(useTimelineVisibleTurnItems(ref)) ?? "";
}

function BotRow({
  entry,
  active,
  variant,
}: {
  readonly entry: BotListEntry;
  readonly active: boolean;
  readonly variant: "sidebar" | "screen";
}) {
  const resolve = useMessages();
  const timestampFormat = useClientSettings((settings) => settings.timestampFormat);
  const preview = useLatestMessagePreview(entry);
  return (
    <Link
      to="/bots/$environmentId/$projectId"
      params={{ environmentId: entry.project.environmentId, projectId: entry.project.id }}
      viewTransition={botsViewTransition}
      className={cn(
        "flex items-center gap-3.5 rounded-2xl transition-colors hover:bg-bots-surface data-active:bg-bots-surface",
        variant === "screen" ? "px-3.5 py-2.5" : "px-3 py-2.5",
      )}
      data-active={active ? "" : undefined}
    >
      <BotAvatar
        bot={entry.project.bot}
        size={variant === "screen" ? 48 : 44}
        expression={entry.running ? "thinking" : "idle"}
      />
      <span className="flex min-w-0 flex-1 flex-col gap-0.5">
        <span className="flex items-baseline gap-2">
          <span
            className="min-w-0 flex-1 truncate text-left text-base font-medium tracking-tight [unicode-bidi:plaintext]"
            dir="auto"
          >
            {entry.project.title}
          </span>
          {entry.thread !== null ? (
            <span className="shrink-0 text-xs font-normal text-bots-faint tabular-nums">
              {formatBotListTime(entry.lastActivityAt, timestampFormat, resolve)}
            </span>
          ) : null}
        </span>
        <span className="flex items-center gap-2">
          <span
            className="min-w-0 flex-1 truncate text-start text-sm leading-snug text-bots-muted"
            dir={entry.running ? "auto" : (textDirection(preview) ?? "auto")}
          >
            {entry.running ? <T>Working…</T> : preview}
          </span>
          {entry.unread ? <span className="bg-bots-unread size-2.5 shrink-0 rounded-full" /> : null}
        </span>
      </span>
    </Link>
  );
}

function MainBotCard({
  entry,
  active,
  variant,
}: {
  readonly entry: BotListEntry;
  readonly active: boolean;
  readonly variant: "sidebar" | "screen";
}) {
  const avatarSize = variant === "screen" ? 92 : 84;
  const badgeSize = variant === "screen" ? 22 : 20;
  return (
    <Link
      to="/bots/$environmentId/$projectId"
      params={{ environmentId: entry.project.environmentId, projectId: entry.project.id }}
      viewTransition={botsViewTransition}
      className="bots-hero-glow mx-auto flex w-fit flex-col items-center gap-2.5 rounded-full px-8 py-3"
      data-active={active ? "" : undefined}
    >
      <BotAvatar
        bot={entry.project.bot}
        size={avatarSize}
        expression={entry.running ? "thinking" : "idle"}
        interactive
        badge={<MainBotBadge size={badgeSize} />}
      />
      <span className="flex items-center gap-1.5 text-sm font-medium" dir="auto">
        {entry.project.title}
        {entry.unread ? <span className="bg-bots-unread size-2 rounded-full" /> : null}
      </span>
    </Link>
  );
}

function RailTooltip({
  content,
  children,
}: {
  readonly content: React.ReactNode;
  readonly children: React.ReactElement;
}) {
  return (
    <TooltipPrimitive.Root>
      <TooltipPrimitive.Trigger render={children} />
      <TooltipPrimitive.Portal>
        <TooltipPrimitive.Positioner
          side="right"
          sideOffset={10}
          collisionPadding={12}
          className="pointer-events-none z-50"
        >
          <TooltipPrimitive.Popup className="bots-shell bots-glass bots-rail-popover origin-(--transform-origin) rounded-2xl text-bots-text">
            {content}
          </TooltipPrimitive.Popup>
        </TooltipPrimitive.Positioner>
      </TooltipPrimitive.Portal>
    </TooltipPrimitive.Root>
  );
}

function BotRailItem({
  entry,
  active,
  isMain,
}: {
  readonly entry: BotListEntry;
  readonly active: boolean;
  readonly isMain: boolean;
}) {
  const resolve = useMessages();
  const timestampFormat = useClientSettings((settings) => settings.timestampFormat);
  const preview = useLatestMessagePreview(entry);

  return (
    <RailTooltip
      content={
        <div className="flex w-68 flex-col gap-1.5 px-3.5 py-3">
          <div className="flex items-center gap-2">
            <BotAvatar
              bot={entry.project.bot}
              size={18}
              expression={entry.running ? "thinking" : "idle"}
            />
            <span
              className="min-w-0 flex-1 truncate text-left text-sm font-semibold [unicode-bidi:plaintext]"
              dir="auto"
            >
              {entry.project.title}
            </span>
            {entry.thread !== null ? (
              <span className="shrink-0 text-xs text-bots-faint tabular-nums">
                {formatBotListTime(entry.lastActivityAt, timestampFormat, resolve)}
              </span>
            ) : null}
          </div>
          {entry.running || preview !== "" ? (
            <p
              className="line-clamp-2 text-start text-xs leading-relaxed text-bots-muted"
              dir={entry.running ? "auto" : (textDirection(preview) ?? "auto")}
            >
              {entry.running ? <T>Working…</T> : preview}
            </p>
          ) : null}
        </div>
      }
    >
      <Link
        to="/bots/$environmentId/$projectId"
        params={{ environmentId: entry.project.environmentId, projectId: entry.project.id }}
        aria-label={entry.project.title}
        className="bots-press relative mx-auto flex size-13 items-center justify-center rounded-2xl transition-colors hover:bg-bots-surface data-active:bg-bots-surface"
        data-active={active ? "" : undefined}
      >
        <BotAvatar
          bot={entry.project.bot}
          size={isMain ? 40 : 38}
          expression={entry.running ? "thinking" : "idle"}
          badge={isMain ? <MainBotBadge size={16} /> : undefined}
        />
        {entry.unread ? (
          <span className="bg-bots-unread ring-bots-panel absolute top-1.5 right-1.5 size-2.5 rounded-full ring-2" />
        ) : null}
      </Link>
    </RailTooltip>
  );
}

/** The bot list: the desktop sidebar (expanded or collapsed icon rail) and the phone's home screen. */
export function BotList({
  entries,
  activeKey,
  variant,
  collapsed = false,
  onToggleCollapsed,
  onOpenBrowser,
}: {
  readonly entries: ReadonlyArray<BotListEntry>;
  readonly activeKey: string | null;
  readonly variant: "sidebar" | "screen";
  readonly collapsed?: boolean;
  readonly onToggleCollapsed?: () => void;
  readonly onOpenBrowser?: () => void;
}) {
  const gt = useGT();
  const navigate = useNavigate();
  const navigateToCode = useNavigateToMainApp();
  const retryEnvironment = useAtomCommand(environmentCatalog.retryNow, { reportFailure: false });
  // Everything here is live; a pull reconnects at once if the link dropped while backgrounded.
  const pullRef = useBotsPullToRefresh(() =>
    Promise.all(
      [...new Set(entries.map((entry) => entry.project.environmentId))].map((environmentId) =>
        retryEnvironment(environmentId),
      ),
    ),
  );
  const [query, setQuery] = useState("");
  const [searching, setSearching] = useState(false);
  const shown = filterBotList(entries, query);
  const keyOf = (entry: BotListEntry) => `${entry.project.environmentId}:${entry.project.id}`;
  const main = query === "" ? shown.find((entry) => entry.project.bot.isMain === true) : undefined;
  const rest = main === undefined ? shown : shown.filter((entry) => entry !== main);
  const closeSearch = () => {
    setSearching(false);
    setQuery("");
  };

  if (variant === "sidebar" && collapsed) {
    return (
      <TooltipPrimitive.Provider delay={120} closeDelay={80}>
        <div className="relative flex h-full min-h-0 flex-col items-center overflow-hidden">
          <div className="bots-scroll flex min-h-0 w-full flex-1 flex-col items-center overflow-y-auto px-1 pt-5 pb-56 scrollbar-gutter-both">
            {main !== undefined ? (
              <>
                <BotRailItem entry={main} active={activeKey === keyOf(main)} isMain />
                {rest.length > 0 ? (
                  <div className="my-2.5 h-px w-9 shrink-0 bg-bots-divider" />
                ) : null}
              </>
            ) : null}
            <div className="flex w-full flex-col items-center gap-1">
              {rest.map((entry) => (
                <BotRailItem
                  key={keyOf(entry)}
                  entry={entry}
                  active={activeKey === keyOf(entry)}
                  isMain={false}
                />
              ))}
            </div>
          </div>

          <div aria-hidden="true" className="bots-scrim-bottom bots-scrim-bottom-list" />
          <div className="bots-chrome-layer pointer-events-none absolute inset-x-0 bottom-0 z-20">
            <div className="flex flex-col items-center gap-1.5 pt-8 pb-4">
              <RailTooltip
                content={
                  <span className="block px-2.5 py-1.5 text-xs font-medium">
                    <T>New bot</T>
                  </span>
                }
              >
                <button
                  type="button"
                  className="bots-pill pointer-events-auto flex size-10 items-center justify-center text-bots-muted hover:text-bots-text"
                  onClick={() =>
                    void navigate({ to: "/bots/new", viewTransition: botsViewTransition })
                  }
                  aria-label={gt`New bot`}
                >
                  <PlusIcon className="size-4.5" />
                </button>
              </RailTooltip>
              <RailTooltip
                content={
                  <span className="block px-2.5 py-1.5 text-xs font-medium">
                    <T>Switch to Code</T>
                  </span>
                }
              >
                <button
                  type="button"
                  className="bots-pill pointer-events-auto flex size-10 items-center justify-center text-bots-muted hover:text-bots-text"
                  onClick={() => void navigateToCode()}
                  aria-label={gt`Switch to Code`}
                >
                  <LayoutGridIcon className="size-4.5" />
                </button>
              </RailTooltip>
              {onOpenBrowser !== undefined ? (
                <RailTooltip
                  content={
                    <span className="block px-2.5 py-1.5 text-xs font-medium">
                      <T>Browser</T>
                    </span>
                  }
                >
                  <button
                    type="button"
                    className="bots-pill pointer-events-auto flex size-10 items-center justify-center text-bots-muted hover:text-bots-text"
                    onClick={onOpenBrowser}
                    aria-label={gt`Browser`}
                  >
                    <GlobeIcon className="size-4.5" />
                  </button>
                </RailTooltip>
              ) : null}
              <RailTooltip
                content={
                  <span className="block px-2.5 py-1.5 text-xs font-medium">
                    <T>Settings</T>
                  </span>
                }
              >
                <button
                  type="button"
                  className="bots-pill pointer-events-auto flex size-10 items-center justify-center text-bots-muted hover:text-bots-text"
                  onClick={() => void navigate({ to: "/settings" })}
                  aria-label={gt`Settings`}
                >
                  <SettingsIcon className="size-4.5" />
                </button>
              </RailTooltip>
              {onToggleCollapsed !== undefined ? (
                <RailTooltip
                  content={
                    <span className="block px-2.5 py-1.5 text-xs font-medium">
                      <T>Expand sidebar</T>
                    </span>
                  }
                >
                  <button
                    type="button"
                    className="bots-glass bots-pill pointer-events-auto mt-1 flex size-10 items-center justify-center text-bots-muted hover:text-bots-text"
                    onClick={onToggleCollapsed}
                    aria-label={gt`Expand sidebar`}
                  >
                    <PanelLeftOpenIcon className="size-4" />
                  </button>
                </RailTooltip>
              ) : null}
            </div>
          </div>
        </div>
      </TooltipPrimitive.Provider>
    );
  }

  const searchField = (
    <label
      className={cn(
        "bots-glass flex min-w-0 flex-1 items-center gap-2.5 rounded-full px-4",
        variant === "screen" ? "h-12" : "h-11",
      )}
    >
      <SearchIcon className="size-4.5 shrink-0 text-bots-muted" />
      <input
        autoFocus={variant === "sidebar"}
        value={query}
        onChange={(event) => setQuery(event.target.value)}
        placeholder={gt`Search`}
        aria-label={gt`Search bots`}
        className="bots-input min-w-0 flex-1 text-base"
        {...focusWithoutKeyboardPan}
        dir="auto"
      />
      {variant === "sidebar" ? (
        <button type="button" onClick={closeSearch} aria-label={gt`Close search`}>
          <XIcon className="size-4 text-bots-muted" />
        </button>
      ) : null}
    </label>
  );

  return (
    <div className="relative flex h-full min-h-0 flex-col overflow-hidden">
      <div
        aria-hidden="true"
        className={cn(
          "bots-scrim-top",
          variant === "screen" ? "bots-scrim-top-list-compact" : "bots-scrim-top-list",
        )}
      />
      <div className="bots-safe-top bots-chrome-layer pointer-events-none absolute inset-x-0 top-0 z-20">
        <div className="flex items-center gap-2 px-4 pb-3">
          {variant === "screen" ? (
            <button
              type="button"
              className="bots-glass bots-press pointer-events-auto flex size-11 items-center justify-center rounded-full"
              onClick={() => void navigateToCode()}
              aria-label={gt`Switch to Code`}
            >
              <LayoutGridIcon className="size-5" />
            </button>
          ) : searching ? (
            <div className="pointer-events-auto flex min-w-0 flex-1">{searchField}</div>
          ) : (
            <button
              type="button"
              className="bots-glass bots-press pointer-events-auto flex size-10 items-center justify-center rounded-full"
              onClick={() => setSearching(true)}
              aria-label={gt`Search bots`}
            >
              <SearchIcon className="size-4.5" />
            </button>
          )}
          <span className="flex-1" />
          {variant === "screen" && onOpenBrowser !== undefined ? (
            <button
              type="button"
              className="bots-glass bots-press pointer-events-auto flex size-11 items-center justify-center rounded-full"
              onClick={onOpenBrowser}
              aria-label={gt`Browser`}
            >
              <GlobeIcon className="size-5" />
            </button>
          ) : null}
          <button
            type="button"
            className={cn(
              "bots-glass bots-press pointer-events-auto flex items-center justify-center rounded-full",
              variant === "screen" ? "size-11" : "size-10",
            )}
            onClick={() => void navigate({ to: "/bots/new", viewTransition: botsViewTransition })}
            aria-label={gt`New bot`}
          >
            <PlusIcon className={variant === "screen" ? "size-5" : "size-4.5"} />
          </button>
        </div>
      </div>

      <div
        className={cn(
          "bots-scroll min-h-0 flex-1 overflow-y-auto px-2.5",
          variant === "screen" ? "bots-list-inset-compact" : "pt-16 pb-24",
        )}
      >
        <div ref={variant === "screen" ? pullRef : undefined} className="relative">
          {variant === "screen" ? <BotsPullIndicator /> : null}
          {main !== undefined ? (
            <div className={variant === "screen" ? "pt-1 pb-4" : "pt-1 pb-5"}>
              <MainBotCard entry={main} active={activeKey === keyOf(main)} variant={variant} />
            </div>
          ) : null}
          <div className={cn("flex flex-col", variant === "screen" ? "gap-0.5" : "gap-0.5")}>
            {rest.map((entry) => (
              <BotRow
                key={keyOf(entry)}
                entry={entry}
                active={activeKey === keyOf(entry)}
                variant={variant}
              />
            ))}
          </div>
          {shown.length === 0 && query !== "" ? (
            <p className="px-4 py-10 text-center text-sm text-bots-muted">
              <T>No bots match your search.</T>
            </p>
          ) : null}
        </div>
      </div>

      {variant === "screen" ? (
        <>
          <div aria-hidden="true" className="bots-scrim-bottom bots-scrim-bottom-list-compact" />
          <div className="bots-safe-bottom bots-chrome-layer pointer-events-none absolute inset-x-0 bottom-0 z-20">
            <div className="pointer-events-auto flex items-center gap-2.5 px-4 pt-4">
              {searchField}
            </div>
          </div>
        </>
      ) : (
        <>
          <div aria-hidden="true" className="bots-scrim-bottom bots-scrim-bottom-list" />
          <div className="bots-chrome-layer pointer-events-none absolute inset-x-0 bottom-0 z-20">
            <div className="flex items-center gap-2 px-4 pt-6 pb-4">
              <button
                type="button"
                className="bots-glass bots-pill pointer-events-auto flex h-10 items-center gap-2 px-3.5 text-sm font-medium"
                onClick={() => void navigateToCode()}
              >
                <LayoutGridIcon className="size-4 text-bots-muted" />
                <T>Code</T>
              </button>
              <span className="flex-1" />
              {onOpenBrowser !== undefined ? (
                <button
                  type="button"
                  className="bots-glass bots-pill pointer-events-auto flex size-10 items-center justify-center"
                  onClick={onOpenBrowser}
                  aria-label={gt`Browser`}
                >
                  <GlobeIcon className="size-4 text-bots-muted" />
                </button>
              ) : null}
              <button
                type="button"
                className="bots-glass bots-pill pointer-events-auto flex size-10 items-center justify-center"
                onClick={() => void navigate({ to: "/settings" })}
                aria-label={gt`Settings`}
              >
                <SettingsIcon className="size-4 text-bots-muted" />
              </button>
              {onToggleCollapsed !== undefined ? (
                <button
                  type="button"
                  className="bots-glass bots-pill pointer-events-auto flex size-10 items-center justify-center"
                  onClick={onToggleCollapsed}
                  aria-label={gt`Collapse sidebar`}
                >
                  <PanelLeftCloseIcon className="size-4 text-bots-muted" />
                </button>
              ) : null}
            </div>
          </div>
        </>
      )}
    </div>
  );
}
