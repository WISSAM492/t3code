import { Tooltip as TooltipPrimitive } from "@base-ui/react/tooltip";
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
import { useClientSettings } from "../hooks/useSettings";
import { useNavigateToMainApp } from "../components/sidebar/mainAppLocation";

import { BotAvatar, MainBotBadge } from "./BotAvatar";
import { formatBotListTime } from "./botTime";
import { filterBotList, previewText, type BotListEntry } from "./botModel";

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
  // Shells leave message bodies out, so the row shows the conversation's title.
  const preview = entry.thread === null ? "" : previewText(entry.thread.title);
  return (
    <Link
      to="/bots/$environmentId/$projectId"
      params={{ environmentId: entry.project.environmentId, projectId: entry.project.id }}
      className={cn(
        "flex items-center gap-3.5 rounded-2xl transition-colors hover:bg-bots-surface data-active:bg-bots-surface",
        variant === "screen" ? "px-3.5 py-3" : "px-3 py-2.5",
      )}
      data-active={active ? "" : undefined}
    >
      <BotAvatar
        bot={entry.project.bot}
        size={variant === "screen" ? 50 : 46}
        expression={entry.running ? "thinking" : "idle"}
      />
      <span className="flex min-w-0 flex-1 flex-col gap-0.5">
        <span className="flex items-baseline gap-2">
          <span
            className="min-w-0 flex-1 truncate text-left text-base font-semibold [unicode-bidi:plaintext]"
            dir="auto"
          >
            {entry.project.title}
          </span>
          {entry.thread !== null ? (
            <span className="shrink-0 text-xs text-bots-muted">
              {formatBotListTime(entry.lastActivityAt, timestampFormat, resolve)}
            </span>
          ) : null}
        </span>
        <span className="flex items-center gap-2">
          <span
            className="min-w-0 flex-1 truncate text-left text-sm text-bots-muted [unicode-bidi:plaintext]"
            dir="auto"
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
  const avatarSize = variant === "screen" ? 96 : 86;
  const badgeSize = variant === "screen" ? 28 : 26;
  return (
    <Link
      to="/bots/$environmentId/$projectId"
      params={{ environmentId: entry.project.environmentId, projectId: entry.project.id }}
      className="mx-auto flex w-fit flex-col items-center gap-2.5 rounded-3xl px-6 py-4 transition-colors hover:bg-bots-surface data-active:bg-bots-surface"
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
  const preview = entry.thread === null ? "" : previewText(entry.thread.title);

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
              <span className="shrink-0 text-xs text-bots-muted">
                {formatBotListTime(entry.lastActivityAt, timestampFormat, resolve)}
              </span>
            ) : null}
          </div>
          {entry.running || preview !== "" ? (
            <p
              className="line-clamp-2 text-left text-xs leading-relaxed text-bots-muted [unicode-bidi:plaintext]"
              dir="auto"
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
          badge={isMain ? <MainBotBadge size={18} /> : undefined}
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
        <div className="relative flex h-full min-h-0 flex-col items-center">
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

          <div className="bots-scrim-bottom pointer-events-none absolute inset-x-0 bottom-0 z-10">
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
                  onClick={() => void navigate({ to: "/bots/new" })}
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
    <label className="bots-glass flex h-11 min-w-0 flex-1 items-center gap-2 rounded-full px-4">
      <SearchIcon className="size-4 shrink-0 text-bots-muted" />
      <input
        autoFocus={variant === "sidebar"}
        value={query}
        onChange={(event) => setQuery(event.target.value)}
        placeholder={gt`Search`}
        aria-label={gt`Search bots`}
        className="bots-input min-w-0 flex-1 text-base"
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
    <div className="relative flex h-full min-h-0 flex-col">
      <div className="bots-scrim-top pointer-events-none absolute inset-x-0 top-0 z-10 pt-safe">
        <div className="flex items-center gap-2 px-4 pt-3.5 pb-5">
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
            onClick={() => void navigate({ to: "/bots/new" })}
            aria-label={gt`New bot`}
          >
            <PlusIcon className={variant === "screen" ? "size-5" : "size-4.5"} />
          </button>
        </div>
      </div>

      <div
        className={cn(
          "bots-scroll min-h-0 flex-1 overflow-y-auto px-2.5",
          variant === "screen" ? "pt-18 pb-28" : "pt-16 pb-24",
        )}
      >
        {main !== undefined ? (
          <div className={variant === "screen" ? "pt-3 pb-7" : "pt-2 pb-6"}>
            <MainBotCard entry={main} active={activeKey === keyOf(main)} variant={variant} />
          </div>
        ) : null}
        <div className={cn("flex flex-col", variant === "screen" ? "gap-1" : "gap-0.5")}>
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

      {variant === "screen" ? (
        <div className="bots-scrim-bottom pointer-events-none absolute inset-x-0 bottom-0 z-10 pb-safe">
          <div className="pointer-events-auto flex items-center gap-2.5 px-4 pt-8 pb-4">
            {searchField}
          </div>
        </div>
      ) : (
        <div className="bots-scrim-bottom pointer-events-none absolute inset-x-0 bottom-0 z-10">
          <div className="flex items-center gap-2 px-4 pt-8 pb-4">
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
      )}
    </div>
  );
}
