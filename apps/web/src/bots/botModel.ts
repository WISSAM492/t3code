import {
  BOT_ACCENT_COLORS,
  BOT_AVATAR_SHAPES,
  type BotAccentColor,
  type BotAvatarShape,
  type OrchestrationV2ProjectedTurnItem,
  type ProjectBot,
  type ProviderDriverKind,
} from "@t3tools/contracts";
import type {
  EnvironmentProject,
  EnvironmentThreadShell,
} from "@t3tools/client-runtime/state/models";
import { hasUnseenCompletion } from "@t3tools/client-runtime/state/thread-status";
import * as DateTime from "effect/DateTime";

export interface BotAccent {
  readonly fill: string;
  /** Text on top of `fill`, for the send button and badges. */
  readonly onFill: string;
  /** The tint for active rows, toggles and links; white bots tint with a calm blue. */
  readonly ui: string;
  /** The user's own bubbles; light fills would wash out, so those stay neutral. */
  readonly bubble: string;
  readonly bubbleText: string;
}

const sereneBubble = (fill: string) =>
  `color-mix(in srgb, ${fill} 11%, var(--bots-surface-elevated))`;

const ACCENTS: Record<BotAccentColor, BotAccent> = {
  white: {
    fill: "#f2f2f2",
    onFill: "#151515",
    ui: "#4c8dff",
    bubble: "var(--bots-surface-elevated)",
    bubbleText: "var(--bots-text)",
  },
  red: {
    fill: "#ef4444",
    onFill: "#ffffff",
    ui: "#ef4444",
    bubble: sereneBubble("#ef4444"),
    bubbleText: "var(--bots-text)",
  },
  green: {
    fill: "#4ac66d",
    onFill: "#0d1f12",
    ui: "#4ac66d",
    bubble: sereneBubble("#4ac66d"),
    bubbleText: "var(--bots-text)",
  },
  blue: {
    fill: "#3d7bfa",
    onFill: "#ffffff",
    ui: "#4c8dff",
    bubble: sereneBubble("#3d7bfa"),
    bubbleText: "var(--bots-text)",
  },
  purple: {
    fill: "#8b5cf6",
    onFill: "#ffffff",
    ui: "#9b74ff",
    bubble: sereneBubble("#8b5cf6"),
    bubbleText: "var(--bots-text)",
  },
  amber: {
    fill: "#f5a524",
    onFill: "#1f1404",
    ui: "#f5a524",
    bubble: sereneBubble("#f5a524"),
    bubbleText: "var(--bots-text)",
  },
  pink: {
    fill: "#ec4899",
    onFill: "#ffffff",
    ui: "#f062a8",
    bubble: sereneBubble("#ec4899"),
    bubbleText: "var(--bots-text)",
  },
  teal: {
    fill: "#14b8a6",
    onFill: "#042f2b",
    ui: "#2dd4bf",
    bubble: sereneBubble("#14b8a6"),
    bubbleText: "var(--bots-text)",
  },
  brown: {
    fill: "#b27a4b",
    onFill: "#1c1006",
    ui: "#c98d5c",
    bubble: sereneBubble("#b27a4b"),
    bubbleText: "var(--bots-text)",
  },
  gray: {
    fill: "#8d8d8d",
    onFill: "#121212",
    ui: "#a3a3a3",
    bubble: "var(--bots-surface-elevated)",
    bubbleText: "var(--bots-text)",
  },
};

const isAccentColor = (value: string): value is BotAccentColor =>
  (BOT_ACCENT_COLORS as ReadonlyArray<string>).includes(value);
const isAvatarShape = (value: string): value is BotAvatarShape =>
  (BOT_AVATAR_SHAPES as ReadonlyArray<string>).includes(value);

/** A newer server can send a color or shape this client does not draw; it falls back. */
export function botAccentColor(bot: Pick<ProjectBot, "avatar"> | null | undefined): BotAccentColor {
  const color = bot?.avatar.color ?? "gray";
  return isAccentColor(color) ? color : "gray";
}

export function botAccent(bot: Pick<ProjectBot, "avatar"> | null | undefined): BotAccent {
  return ACCENTS[botAccentColor(bot)];
}

export function accentFor(color: BotAccentColor): BotAccent {
  return ACCENTS[color];
}

export function botAvatarShape(bot: Pick<ProjectBot, "avatar"> | null | undefined): BotAvatarShape {
  const shape = bot?.avatar.shape ?? "blob";
  return isAvatarShape(shape) ? shape : "blob";
}

/** Pi carries T3 Code's instructions in an extension fixed at launch, so it cannot take a bot prompt. */
const DRIVERS_WITHOUT_BOT_PROMPTS: ReadonlySet<string> = new Set(["pi"]);

export function driverSupportsBotPrompt(driver: ProviderDriverKind): boolean {
  return !DRIVERS_WITHOUT_BOT_PROMPTS.has(driver);
}

export const NEW_BOT_SHAPES: ReadonlyArray<BotAvatarShape> = BOT_AVATAR_SHAPES;
export const NEW_BOT_COLORS: ReadonlyArray<BotAccentColor> = BOT_ACCENT_COLORS;

export function newBotTemplate(input: {
  readonly existingCount: number;
  readonly isMain: boolean;
}): ProjectBot {
  const palette = BOT_ACCENT_COLORS.filter((color) => color !== "white");
  return {
    avatar: {
      shape: input.isMain
        ? "blob"
        : BOT_AVATAR_SHAPES[input.existingCount % BOT_AVATAR_SHAPES.length]!,
      color: input.isMain ? "white" : palette[input.existingCount % palette.length]!,
    },
    ...(input.isMain ? { isMain: true } : {}),
    notifications: true,
    systemPrompt: { mode: "append", text: "" },
  };
}

export type BotProject = EnvironmentProject & { readonly bot: ProjectBot };

export function isBotProject(project: EnvironmentProject): project is BotProject {
  return project.bot != null;
}

export interface BotListEntry {
  readonly project: BotProject;
  /** The conversation the bot opens on: its most recently active thread. */
  readonly thread: EnvironmentThreadShell | null;
  readonly lastActivityAt: string;
  readonly unread: boolean;
  readonly running: boolean;
}

/** The last message either side sent; a visit or rename does not move a bot up the list. */
const activityOf = (thread: EnvironmentThreadShell) =>
  [thread.latestRun?.completedAt, thread.latestUserMessageAt, thread.createdAt].reduce<string>(
    (latest, candidate) => (candidate != null && candidate > latest ? candidate : latest),
    thread.createdAt,
  );

function laterIso(left: string, right: string): string {
  return Date.parse(left) >= Date.parse(right) ? left : right;
}

/** Shells carry no message bodies, so a reply counts as unread by the same rule as the sidebar. */
export function isThreadUnread(thread: EnvironmentThreadShell): boolean {
  return hasUnseenCompletion(thread);
}

export function isThreadRunning(thread: EnvironmentThreadShell | null): boolean {
  const status = thread?.latestRun?.status;
  return (
    status === "preparing" || status === "queued" || status === "starting" || status === "running"
  );
}

/** The main bot leads; the rest follow the newest conversation, like a messenger. */
export function buildBotList(
  projects: ReadonlyArray<EnvironmentProject>,
  threads: ReadonlyArray<EnvironmentThreadShell>,
): ReadonlyArray<BotListEntry> {
  const latestByProject = new Map<string, EnvironmentThreadShell>();
  for (const thread of threads) {
    if (thread.archivedAt !== null || thread.lineage.parentThreadId != null) continue;
    const key = `${thread.environmentId}:${thread.projectId}`;
    const current = latestByProject.get(key);
    if (current === undefined || Date.parse(activityOf(thread)) > Date.parse(activityOf(current))) {
      latestByProject.set(key, thread);
    }
  }
  const entries = projects.filter(isBotProject).map((project): BotListEntry => {
    const thread = latestByProject.get(`${project.environmentId}:${project.id}`) ?? null;
    return {
      project,
      thread,
      lastActivityAt:
        thread === null ? project.updatedAt : laterIso(activityOf(thread), project.createdAt),
      unread: thread !== null && isThreadUnread(thread),
      running: isThreadRunning(thread),
    };
  });
  return entries.toSorted((left, right) => {
    const mainOrder =
      Number(right.project.bot.isMain === true) - Number(left.project.bot.isMain === true);
    if (mainOrder !== 0) return mainOrder;
    return Date.parse(right.lastActivityAt) - Date.parse(left.lastActivityAt);
  });
}

export function filterBotList(
  entries: ReadonlyArray<BotListEntry>,
  query: string,
): ReadonlyArray<BotListEntry> {
  const needle = query.trim().toLocaleLowerCase();
  if (needle === "") return entries;
  return entries.filter(
    (entry) =>
      entry.project.title.toLocaleLowerCase().includes(needle) ||
      (entry.thread?.title.toLocaleLowerCase().includes(needle) ?? false),
  );
}

/** A one-line preview: markdown markers and line breaks would read as noise in a list row. */
export function previewText(text: string): string {
  return text
    .replace(/```[\s\S]*?```/g, " ")
    .replace(/[`*_>#~]|\[(.*?)\]\(.*?\)/g, (match, label: string | undefined) => label ?? "")
    .replace(/\s+/g, " ")
    .trim();
}

export type BotChatMessage = Extract<
  OrchestrationV2ProjectedTurnItem["item"],
  { readonly type: "user_message" | "assistant_message" }
>;

/** A provider failure or system alert, shown inline so a failed turn never reads as silence. */
export type BotNotice = Extract<
  OrchestrationV2ProjectedTurnItem["item"],
  { readonly type: "error" | "system_notice" }
>;

export type BotTimelineRow =
  | { readonly kind: "divider"; readonly key: string; readonly at: Date }
  | { readonly kind: "message"; readonly key: string; readonly message: BotChatMessage }
  | { readonly kind: "notice"; readonly key: string; readonly notice: BotNotice };

const DIVIDER_GAP_MS = 45 * 60_000;

export const itemTime = (item: BotChatMessage | BotNotice) =>
  new Date(DateTime.toEpochMillis(item.startedAt ?? item.updatedAt));

/**
 * A chat reads as messages, not work: tool calls and reasoning stay in the coding view. Provider
 * errors and system alerts stay, since without them a failed turn looks like the bot ignoring you.
 * A divider opens the day and any gap longer than the conversation's pause.
 */
export function buildBotTimeline(
  items: ReadonlyArray<OrchestrationV2ProjectedTurnItem>,
): ReadonlyArray<BotTimelineRow> {
  const rows: Array<BotTimelineRow> = [];
  let previous: Date | null = null;
  for (const { item } of items) {
    if (item.type === "error" || item.type === "system_notice") {
      rows.push({ kind: "notice", key: item.id, notice: item });
      continue;
    }
    if (item.type !== "user_message" && item.type !== "assistant_message") continue;
    if (item.type === "assistant_message" && item.text.trim() === "" && !item.streaming) {
      if ((item.attachments?.length ?? 0) === 0) continue;
    }
    const at = itemTime(item);
    if (
      previous === null ||
      at.toDateString() !== previous.toDateString() ||
      at.getTime() - previous.getTime() > DIVIDER_GAP_MS
    ) {
      rows.push({ kind: "divider", key: `divider:${item.id}`, at });
    }
    rows.push({ kind: "message", key: item.id, message: item });
    previous = at;
  }
  return rows;
}

/**
 * The coding composer writes attached context into the text as `[name](t3-context://…)`. A bot's
 * bubble already shows the attachment as a card, so the reference itself is left out.
 */
/**
 * A list row's line: the newest message with words in it, as one plain line. A reply quote and
 * attached-context links are left out; an attachment-only message falls through to the one before.
 */
export function latestMessagePreview(
  items: ReadonlyArray<OrchestrationV2ProjectedTurnItem>,
): string | null {
  for (let index = items.length - 1; index >= 0; index -= 1) {
    const item = items[index]?.item;
    if (item?.type !== "user_message" && item?.type !== "assistant_message") continue;
    const text =
      item.type === "user_message"
        ? parseBotReplyMessage(withoutContextReferences(item.text)).body
        : item.text;
    const line = previewText(text);
    if (line !== "") return line;
  }
  return null;
}

export function withoutContextReferences(text: string): string {
  return text.replace(/\[[^\]\n]*\]\(t3-context:\/\/[^\s)]*\)[ \t]*/g, "").trim();
}

export function formatFileSize(bytes: number): string {
  if (bytes < 1024) return `${bytes} B`;
  if (bytes < 1024 * 1024) return `${Math.round(bytes / 1024)} KB`;
  return `${(bytes / (1024 * 1024)).toFixed(1)} MB`;
}

/** The short badge on a file card: PDF, TXT, ZIP. */
export function fileBadge(name: string, mimeType: string): string {
  const extension = /\.([a-z0-9]{1,5})$/i.exec(name)?.[1];
  if (extension !== undefined) return extension.toUpperCase();
  if (mimeType === "application/pdf") return "PDF";
  if (mimeType.startsWith("image/")) return "IMG";
  if (mimeType.startsWith("text/")) return "TXT";
  return "FILE";
}

export function fileTitle(name: string): string {
  return name.replace(/\.[a-z0-9]{1,5}$/i, "");
}

const REPLY_EXCERPT_MAX = 140;

/** Trims a quoted message down to one compact line for reply chips and composer previews. */
export function buildReplyExcerpt(text: string): string {
  const clean = previewText(withoutContextReferences(text));
  if (clean.length <= REPLY_EXCERPT_MAX) return clean;
  return `${clean.slice(0, REPLY_EXCERPT_MAX - 1).trimEnd()}…`;
}

/** Encodes a quote-reply as a standard single-line markdown blockquote so every provider understands it. */
export function formatBotReplyMessage(excerpt: string, body: string): string {
  const quote = buildReplyExcerpt(excerpt);
  const trimmedBody = body.trim();
  if (quote === "") return trimmedBody;
  if (trimmedBody === "") return `> ${quote}`;
  return `> ${quote}\n\n${trimmedBody}`;
}

/** Splits a leading single-line quote-reply back into its quote chip and body for clean rendering. */
export function parseBotReplyMessage(text: string): {
  readonly quote: string | null;
  readonly body: string;
} {
  const match = /^> ([^\n]+)\n\n([\s\S]+)$/.exec(text);
  if (match === null) return { quote: null, body: text };
  const quote = match[1]?.trim() ?? "";
  const body = match[2]?.trim() ?? "";
  if (quote === "" || body === "") return { quote: null, body: text };
  return { quote, body };
}

export type BotActivityKind =
  | "opening_browser"
  | "using_browser"
  | "searching_web"
  | "editing_files"
  | "reading_files"
  | "running_command"
  | "updating_routines"
  | "coordinating_task"
  | "thinking"
  | "working";

export interface BotLiveActivity {
  readonly kind: BotActivityKind;
}

function normalizeToolName(rawName: string | null | undefined): string {
  if (!rawName) return "";
  return rawName
    .trim()
    .toLowerCase()
    .replace(/^mcp[_-]+[^_-]+(?:-[^_-]+)*[_-]+/, "")
    .replace(/^(?:t3[-_]code|default_api)[.:/_-]+/, "");
}

function classifyDynamicToolName(rawName: string | null | undefined): BotActivityKind {
  const name = normalizeToolName(rawName);
  if (name === "") return "working";

  if (name === "preview_open" || name === "preview_navigate" || name === "preview_status") {
    return "opening_browser";
  }
  if (name.startsWith("preview_") || name === "browser_navigate" || name === "browser_click") {
    return "using_browser";
  }
  if (
    name === "web_search" ||
    name === "search_web" ||
    name === "web_fetch" ||
    name === "webfetch" ||
    name === "fetch_url" ||
    name === "read_url_content" ||
    name === "google_search" ||
    name === "internet_search" ||
    name.includes("web_search") ||
    name.includes("web_fetch") ||
    name.startsWith("tavily_") ||
    name.startsWith("brave_") ||
    name.startsWith("exa_")
  ) {
    return "searching_web";
  }
  if (
    name === "schedule" ||
    name === "schedule_task" ||
    name.includes("scheduled_task") ||
    name.includes("routine")
  ) {
    return "updating_routines";
  }
  if (
    name === "delegate_task" ||
    name === "task_status" ||
    name === "task_cancel" ||
    name === "invoke_subagent" ||
    name === "define_subagent" ||
    name === "manage_subagents" ||
    name === "create_threads" ||
    name === "agent" ||
    name === "spawn_agent" ||
    name.startsWith("t3_thread_")
  ) {
    return "coordinating_task";
  }
  if (
    name === "edit" ||
    name === "write" ||
    name === "edit_file" ||
    name === "write_file" ||
    name === "write_to_file" ||
    name === "replace_file_content" ||
    name === "multi_replace_file_content" ||
    name === "apply_patch" ||
    name === "notebook_edit" ||
    name === "create_file" ||
    name === "delete_file" ||
    name.startsWith("str_replace")
  ) {
    return "editing_files";
  }
  if (
    name === "read" ||
    name === "read_file" ||
    name === "view_file" ||
    name === "view_file_outline" ||
    name === "view_code_item" ||
    name === "grep" ||
    name === "grep_search" ||
    name === "ripgrep" ||
    name === "glob" ||
    name === "find_by_name" ||
    name === "find_files" ||
    name === "search_files" ||
    name === "list_dir" ||
    name === "list_files" ||
    name === "ls" ||
    name.startsWith("read_")
  ) {
    return "reading_files";
  }
  if (
    name === "bash" ||
    name === "shell" ||
    name === "exec" ||
    name === "terminal" ||
    name === "run_command" ||
    name === "execute_command" ||
    name === "command_status"
  ) {
    return "running_command";
  }
  return "working";
}

export function classifyBotActivityItem(
  item: OrchestrationV2ProjectedTurnItem["item"],
): BotActivityKind | null {
  switch (item.type) {
    case "user_message":
    case "assistant_message":
    case "approval_request":
    case "user_input_request":
    case "secret_request":
    case "link_request":
    case "feedback_request":
    case "handoff_request":
    case "checkpoint":
    case "notification":
    case "system_notice":
    case "error":
    case "run_interrupt_request":
    case "run_interrupt_result":
    case "fork":
      return null;
    case "reasoning":
      return "thinking";
    case "web_search":
      return "searching_web";
    case "file_change":
      return "editing_files";
    case "file_search":
      return "reading_files";
    case "command_execution":
      return "running_command";
    case "subagent":
    case "thread_created":
      return "coordinating_task";
    case "dynamic_tool":
      return classifyDynamicToolName(item.toolName);
    case "proposed_plan":
    case "todo_list":
    case "compaction":
    case "handoff":
      return "working";
  }
}

function isTurnItemActive(item: OrchestrationV2ProjectedTurnItem["item"]): boolean {
  if (item.status === "running" || item.status === "pending") return true;
  if (item.type === "reasoning" && item.streaming) return true;
  return false;
}

/**
 * The live activity row for a running bot turn. A reply that is streaming text is its own sign of
 * life; once the text stops and the turn is still running (tools, more thought), the row returns,
 * naming the active tool when there is one.
 */
export function deriveBotLiveActivity(input: {
  readonly items: ReadonlyArray<OrchestrationV2ProjectedTurnItem>;
  readonly running: boolean;
  readonly latestAssistantHasText?: boolean;
}): BotLiveActivity | null {
  if (!input.running) return null;

  let turnStart = 0;
  for (let index = input.items.length - 1; index >= 0; index -= 1) {
    if (input.items[index]?.item.type === "user_message") {
      turnStart = index + 1;
      break;
    }
  }
  const activeTurnItems = input.items.slice(turnStart);

  const last = activeTurnItems.at(-1)?.item;
  if (
    last?.type === "assistant_message" &&
    last.streaming &&
    (input.latestAssistantHasText ?? last.text.trim().length > 0)
  ) {
    return null;
  }

  for (let index = activeTurnItems.length - 1; index >= 0; index -= 1) {
    const candidate = activeTurnItems[index]?.item;
    if (!candidate || !isTurnItemActive(candidate)) continue;
    const kind = classifyBotActivityItem(candidate);
    if (kind !== null) return { kind };
  }
  return { kind: "thinking" };
}
