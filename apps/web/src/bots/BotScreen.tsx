import type { EnvironmentId, ProjectId } from "@t3tools/contracts";
import { Navigate, useNavigate } from "@tanstack/react-router";
import { T } from "gt-react";
import { useState } from "react";

import { cn } from "~/lib/utils";
import { useMediaQuery } from "../hooks/useMediaQuery";
import { useAllEnvironmentProjectSnapshotsReady } from "../state/entities";

import { BotChat, parseBotThreadParam } from "./BotChat";
import { BotProfile } from "./BotProfile";
import { findBotEntry, useBotList, type BotsSearch } from "./useBots";

export function BotScreen({
  params,
  search,
}: {
  readonly params: { readonly environmentId: string; readonly projectId: string };
  readonly search: BotsSearch;
}) {
  const navigate = useNavigate();
  const compact = useMediaQuery("max-md");
  const entries = useBotList();
  const ready = useAllEnvironmentProjectSnapshotsReady();
  const environmentId = params.environmentId as EnvironmentId;
  const projectId = params.projectId as ProjectId;
  const entry = findBotEntry(entries, environmentId, projectId);
  const profileOpen = search.panel === "profile";
  const [drawerMounted, setDrawerMounted] = useState(profileOpen);
  if (profileOpen && !drawerMounted) setDrawerMounted(true);

  if (entry === null) {
    return ready ? (
      <Navigate to="/bots" replace />
    ) : (
      <p className="m-auto text-sm text-bots-muted">
        <T>Loading…</T>
      </p>
    );
  }

  const setProfile = (open: boolean) =>
    void navigate({
      to: "/bots/$environmentId/$projectId",
      params: { environmentId, projectId },
      search: (current) => {
        const { panel: _panel, ...rest } = current as BotsSearch;
        return open ? { ...rest, panel: "profile" as const } : rest;
      },
    });
  const otherUnreadCount = entries.filter((other) => other !== entry && other.unread).length;

  if (compact && profileOpen) {
    return (
      <div
        key="mobile-profile"
        className="bots-scroll bots-screen-in h-full overflow-y-auto scrollbar-gutter-both"
      >
        <BotProfile entry={entry} onClose={() => setProfile(false)} />
      </div>
    );
  }

  return (
    <div className="flex h-full min-h-0">
      <div key="chat-canvas" className={cn("min-w-0 flex-1", compact && "bots-screen-in")}>
        <BotChat
          key={`${environmentId}:${projectId}`}
          entry={entry}
          threadId={parseBotThreadParam(search.thread)}
          otherUnreadCount={otherUnreadCount}
          profileOpen={profileOpen}
          compact={compact}
          onToggleProfile={() => setProfile(!profileOpen)}
        />
      </div>
      {!compact && drawerMounted ? (
        <aside
          data-open={profileOpen ? "" : undefined}
          onTransitionEnd={(event) => {
            if (
              !profileOpen &&
              event.target === event.currentTarget &&
              event.propertyName === "width"
            ) {
              setDrawerMounted(false);
            }
          }}
          className={cn(
            "bots-drawer shrink-0 overflow-hidden bg-bots-panel [--bots-bg:var(--bots-panel)]",
            profileOpen ? "w-95 opacity-100" : "pointer-events-none w-0 opacity-0",
          )}
        >
          <div
            className={cn(
              "bots-scroll bots-drawer-inner h-full w-95 overflow-y-auto",
              profileOpen ? "translate-x-0" : "translate-x-4",
            )}
          >
            <BotProfile entry={entry} onClose={() => setProfile(false)} />
          </div>
        </aside>
      ) : null}
    </div>
  );
}
