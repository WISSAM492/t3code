import type { EnvironmentId, ProjectId } from "@t3tools/contracts";
import { Navigate, useNavigate } from "@tanstack/react-router";
import { T } from "gt-react";
import { useLayoutEffect, useRef, useState } from "react";

import { cn } from "~/lib/utils";
import { useMediaQuery } from "../hooks/useMediaQuery";
import { useAllEnvironmentProjectSnapshotsReady } from "../state/entities";

import { BotChat, parseBotThreadParam } from "./BotChat";
import { BotProfile } from "./BotProfile";
import type { BotListEntry } from "./botModel";
import { findBotEntry, useBotList, type BotsSearch } from "./useBots";
import { animateProfileClose, animateProfileOpen, cleanupProfileMotion } from "./botsProfileMotion";
import { botsViewTransition } from "./botsTransition";

function CompactProfileSheet({
  entry,
  onClosed,
}: {
  readonly entry: BotListEntry;
  readonly onClosed: () => void;
}) {
  const cardRef = useRef<HTMLDivElement | null>(null);
  const closingRef = useRef(false);
  const [closeSlot, setCloseSlot] = useState<HTMLDivElement | null>(null);

  // oxlint-disable-next-line t3code/no-unreasoned-state-sync -- runs imperative Web Animations on the mounted sheet before paint and restores chat header chrome on unmount
  useLayoutEffect(() => {
    const node = cardRef.current;
    animateProfileOpen(node);
    return () => cleanupProfileMotion(node);
  }, []);

  const handleClose = () => {
    if (closingRef.current) return;
    closingRef.current = true;
    void animateProfileClose(cardRef.current).then(onClosed);
  };

  return (
    <div className="absolute inset-0 z-40" data-bots-motion="profile-sheet">
      <div ref={cardRef} className="bots-scroll bots-sheet h-full overflow-y-auto">
        <BotProfile entry={entry} onClose={handleClose} closeSlot={closeSlot} />
      </div>
      <div
        ref={setCloseSlot}
        className="bots-safe-top pointer-events-none absolute inset-x-0 top-0 flex px-3.5 *:pointer-events-auto"
      />
    </div>
  );
}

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
      viewTransition: botsViewTransition,
    });
  const otherUnreadCount = entries.filter((other) => other !== entry && other.unread).length;

  return (
    <div className="relative flex h-full min-h-0" data-bots-motion="profile-screen">
      <div key="chat-canvas" className="min-w-0 flex-1">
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
      {compact && profileOpen ? (
        <CompactProfileSheet entry={entry} onClosed={() => setProfile(false)} />
      ) : null}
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
