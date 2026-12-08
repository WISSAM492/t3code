import type { EnvironmentId, ProjectId, ScopedProjectRef } from "@t3tools/contracts";

import { useBotProjects, useThreadShellsForProjectRefs } from "../state/entities";

import { buildBotList, type BotListEntry } from "./botModel";

export interface BotsSearch {
  /** A specific conversation, such as one a notification opened. */
  readonly thread?: string | undefined;
  /** The profile panel: open on desktop's side, full screen on phones. */
  readonly panel?: "profile" | undefined;
}

export function validateBotsSearch(raw: Record<string, unknown>): BotsSearch {
  return {
    ...(typeof raw.thread === "string" && raw.thread.length > 0 ? { thread: raw.thread } : {}),
    ...(raw.panel === "profile" ? { panel: "profile" as const } : {}),
  };
}

export function useBotList(): ReadonlyArray<BotListEntry> {
  const projects = useBotProjects();
  const refs: ReadonlyArray<ScopedProjectRef> = projects.map((project) => ({
    environmentId: project.environmentId,
    projectId: project.id,
  }));
  const threads = useThreadShellsForProjectRefs(refs);
  return buildBotList(projects, threads);
}

export function findBotEntry(
  entries: ReadonlyArray<BotListEntry>,
  environmentId: EnvironmentId,
  projectId: ProjectId,
): BotListEntry | null {
  return (
    entries.find(
      (entry) => entry.project.environmentId === environmentId && entry.project.id === projectId,
    ) ?? null
  );
}
