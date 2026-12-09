import { scopedThreadKey, scopeThreadRef } from "@t3tools/client-runtime/environment";
import { resolveWorkspaceFilePath } from "@t3tools/shared/path";
import { squashAtomCommandFailure } from "@t3tools/client-runtime/state/runtime";
import {
  ThreadId,
  type ChatAttachment,
  type EnvironmentId,
  type MessageId,
  type ProjectBot,
  type RunId,
  type ScopedThreadRef,
} from "@t3tools/contracts";
import { useAtomValue } from "@effect/atom-react";
import { Link, useNavigate } from "@tanstack/react-router";
import { T, useGT, useMessages } from "gt-react";
import {
  ArrowDownIcon,
  ChevronLeftIcon,
  GlobeIcon,
  MessageSquarePlusIcon,
  ReplyIcon,
  SlidersHorizontalIcon,
} from "lucide-react";
import {
  use,
  useEffect,
  useEffectEvent,
  useRef,
  useState,
  type ReactNode,
  type RefObject,
} from "react";

import { observeResize } from "~/lib/observeResize";
import { cn, newMessageId, newThreadId } from "~/lib/utils";
import { observeVisibleAnimation } from "~/lib/visibleAnimation";
import { useThreadPreviewState } from "~/previewStateStore";

import ChatMarkdown from "../components/ChatMarkdown";
import { ExpandedImageDialog } from "../components/chat/ExpandedImageDialog";
import type { ExpandedImagePreview } from "../components/chat/ExpandedImagePreview";
import { QueuedRunsControl, type EditQueuedRunRequest } from "../components/chat/QueuedRunsControl";
import { ActivityShimmerOverlay } from "../components/chat/TimelineRowParts";
import { usePreviewSession } from "../components/preview/usePreviewSession";
import { toastManager } from "../components/ui/toast";
import { useClientSettings } from "../hooks/useSettings";
import { useRightPanelStore, type ThreadRightPanelState } from "../rightPanelStore";
import {
  useAssistantMessageText,
  useEnvironmentSupportsServerBrowser,
  useThreadError,
  useThreadStatus,
  useThreadShell,
  useTimelineVisibleTurnItems,
} from "../state/entities";
import { serverEnvironment } from "../state/server";
import { threadEnvironment } from "../state/threads";
import { useOrchestrationCommand } from "../state/use-orchestration-command";

import { BotAvatar } from "./BotAvatar";
import { useBotBrowser } from "./BotBrowserContext";
import { BotComposer, type BotComposerSend, type BotReplyTarget } from "./BotComposer";
import { BotMessageActionRail, BotReactionBadge } from "./BotMessageActions";
import { BotPendingRequests } from "./BotPendingRequests";
import { resolveBotDefaults } from "./botDefaults";
import {
  buildBotTimeline,
  buildReplyExcerpt,
  deriveBotLiveActivity,
  formatBotReplyMessage,
  isThreadRunning,
  isThreadUnread,
  itemTime,
  parseBotReplyMessage,
  type BotActivityKind,
  type BotChatMessage,
  type BotListEntry,
  withoutContextReferences,
} from "./botModel";
import { BotAttachment, BotAttachmentContext, BotFileSheet } from "./BotAttachments";
import { BotMessageMenu, useLongPress, type BotMessageMenuTarget } from "./BotMessageMenu";
import { BotNoticeRow } from "./BotNoticeRow";
import { useBotsMessageSwipes } from "./useBotsMessageSwipes";
import { useMessageReactions } from "./botReactions";
import { formatBotDividerTime, formatBotMessageTime } from "./botTime";
import { botsViewTransition } from "./botsTransition";

const NEAR_BOTTOM_PX = 96;
const TITLE_MAX_LENGTH = 60;
const EMPTY_OPTIMISTIC_MESSAGES: never[] = [];

function botActivityLabel(kind: BotActivityKind, gt: ReturnType<typeof useGT>): string {
  switch (kind) {
    case "opening_browser":
      return gt`Opening browser`;
    case "using_browser":
      return gt`Using browser`;
    case "searching_web":
      return gt`Searching the web`;
    case "editing_files":
      return gt`Editing files`;
    case "reading_files":
      return gt`Reading files`;
    case "running_command":
      return gt`Running command`;
    case "updating_routines":
      return gt`Updating routines`;
    case "coordinating_task":
      return gt`Coordinating task`;
    case "thinking":
      return gt`Thinking`;
    case "working":
      return gt`Working`;
  }
}

function BotLiveActivityRow({
  bot,
  kind,
}: {
  readonly bot: ProjectBot;
  readonly kind: BotActivityKind;
}) {
  const gt = useGT();
  const label = botActivityLabel(kind, gt);
  return (
    <div
      role="status"
      aria-live="polite"
      className="bots-msg-in flex items-center gap-2.5 self-start px-1 py-1 text-sm leading-relaxed text-bots-muted"
    >
      <BotAvatar bot={bot} size={24} expression="thinking" />
      <span
        key={kind}
        ref={observeVisibleAnimation}
        className="bots-activity-fade relative shrink-0 overflow-hidden whitespace-nowrap"
      >
        {label}
        <ActivityShimmerOverlay>{label}</ActivityShimmerOverlay>
      </span>
    </div>
  );
}

function BotActiveBrowserPill({
  threadRef,
  onOpen,
}: {
  readonly threadRef: ScopedThreadRef;
  readonly onOpen: () => void;
}) {
  usePreviewSession(threadRef);
  const previewState = useThreadPreviewState(threadRef);
  const hasServerTab = Object.values(previewState.sessions).some(
    (session) => session.runtime === "server",
  );
  if (!hasServerTab) return null;
  return (
    <button
      type="button"
      onClick={onOpen}
      className="bots-glass bots-press bots-msg-in pointer-events-auto flex h-9 items-center gap-2 rounded-full px-3.5 text-xs font-medium"
    >
      <span className="bg-bot-fill size-2 rounded-full" aria-hidden />
      <GlobeIcon className="size-3.5 text-bots-muted" />
      <span>
        <T>Browser active</T>
      </span>
      <span className="text-bots-faint" aria-hidden>
        ·
      </span>
      <span className="text-bot-accent font-semibold">
        <T>Open</T>
      </span>
    </button>
  );
}

function AssistantBubble({
  message,
  threadKey,
  threadRef,
  cwd,
  animate,
  highlighted,
  compact,
  onOpenMenu,
  onReply,
}: {
  readonly message: Extract<BotChatMessage, { readonly type: "assistant_message" }>;
  readonly threadKey: string;
  readonly threadRef: ScopedThreadRef;
  readonly cwd: string;
  readonly animate: boolean;
  readonly highlighted: boolean;
  readonly compact: boolean;
  readonly onOpenMenu: (bubble: HTMLElement, copyText: string) => void;
  readonly onReply: (text: string) => void;
}) {
  // Streaming text arrives on its own atom, so only this bubble re-renders while it grows.
  const liveText = useAssistantMessageText(threadRef, message.id) ?? message.text;
  const reactions = useMessageReactions(threadKey, message.id);
  const hasText = liveText.trim() !== "";
  const longPress = useLongPress((bubble) => onOpenMenu(bubble, liveText));
  const attachmentActions = use(BotAttachmentContext);

  return (
    <div
      data-bot-message-id={message.id}
      className={cn(
        "group/msg flex max-w-full min-w-0 items-center gap-2 self-start",
        reactions.length > 0 && "pt-2.5",
        animate && "bots-msg-in",
      )}
    >
      <div className="relative flex max-w-2xl min-w-0 flex-col gap-2.5">
        {hasText ? (
          <div
            className={cn("bots-bubble relative px-5 py-4", highlighted && "bots-msg-flash")}
            dir="auto"
            {...(compact && !message.streaming ? longPress : {})}
          >
            <BotReactionBadge threadKey={threadKey} messageId={message.id} side="right" />
            <ChatMarkdown
              text={liveText}
              cwd={cwd}
              threadRef={threadRef}
              environmentId={threadRef.environmentId}
              isStreaming={message.streaming}
              streamingId={message.id}
              onImageExpand={attachmentActions?.onExpand}
            />
          </div>
        ) : null}
        {(message.attachments ?? []).map((attachment) => (
          <BotAttachment key={attachment.id} attachment={attachment} />
        ))}
      </div>
      {hasText && !message.streaming && !compact ? (
        <BotMessageActionRail
          threadKey={threadKey}
          messageId={message.id}
          side="right"
          copyText={liveText}
          revealed={false}
          onReply={() => onReply(liveText)}
        />
      ) : null}
    </div>
  );
}

function UserBubble({
  message,
  threadKey,
  animate,
  highlighted,
  compact,
  onOpenMenu,
  onReply,
  onJumpToQuote,
}: {
  readonly message: Extract<BotChatMessage, { readonly type: "user_message" }>;
  readonly threadKey: string;
  readonly animate: boolean;
  readonly highlighted: boolean;
  readonly compact: boolean;
  readonly onOpenMenu: (bubble: HTMLElement, copyText: string) => void;
  readonly onReply: (text: string) => void;
  readonly onJumpToQuote: (quote: string) => void;
}) {
  const rawText = withoutContextReferences(message.text);
  const { quote, body } = parseBotReplyMessage(rawText);
  const reactions = useMessageReactions(threadKey, message.id);
  const longPress = useLongPress((bubble) => onOpenMenu(bubble, body));

  return (
    <div
      data-bot-message-id={message.id}
      className={cn(
        "group/msg flex max-w-full min-w-0 items-center justify-end gap-2 self-end",
        reactions.length > 0 && "pt-2.5",
        animate && "bots-msg-in",
      )}
    >
      {body !== "" && !compact ? (
        <BotMessageActionRail
          threadKey={threadKey}
          messageId={message.id}
          side="left"
          copyText={body}
          revealed={false}
          onReply={() => onReply(body)}
        />
      ) : null}
      <div className="flex max-w-xl min-w-0 flex-col items-end gap-1.5">
        {quote !== null ? (
          <button
            type="button"
            onClick={() => onJumpToQuote(quote)}
            className="bots-press max-w-md truncate rounded-2xl bg-bots-surface px-3.5 py-2 text-left text-xs text-bots-muted hover:bg-bots-surface-hover [unicode-bidi:plaintext]"
            dir="auto"
          >
            {quote}
          </button>
        ) : null}
        {message.attachments.map((attachment) => (
          <BotAttachment key={attachment.id} attachment={attachment} />
        ))}
        {body !== "" ? (
          <div
            className={cn(
              "bots-prose bg-bot-bubble text-bot-bubble-foreground relative rounded-3xl px-4.5 py-3 whitespace-pre-wrap wrap-anywhere",
              highlighted && "bots-msg-flash",
            )}
            dir="auto"
            {...(compact ? longPress : {})}
          >
            <BotReactionBadge threadKey={threadKey} messageId={message.id} side="left" />
            {body}
          </div>
        ) : null}
      </div>
    </div>
  );
}

/**
 * Phone message row for the chat's swipe gestures (useBotsMessageSwipes): the reply icon that a
 * rightward drag reveals, and the time that sits past the edge until a leftward drag shows it.
 */
function BotSwipeRow({
  message,
  enabled,
  children,
}: {
  readonly message: BotChatMessage;
  readonly enabled: boolean;
  readonly children: ReactNode;
}) {
  const timestampFormat = useClientSettings((settings) => settings.timestampFormat);
  if (!enabled) return children;
  const at = itemTime(message);
  return (
    <div className="relative flex flex-col" data-bots-swipe-row={message.id}>
      <span aria-hidden="true" data-bots-swipe-reply="" className="bots-swipe-reply">
        <ReplyIcon className="size-4" />
      </span>
      {children}
      <time dateTime={at.toISOString()} className="bots-swipe-time">
        {formatBotMessageTime(at, timestampFormat)}
      </time>
    </div>
  );
}

function Divider({ at }: { readonly at: Date }) {
  const resolve = useMessages();
  const timestampFormat = useClientSettings((settings) => settings.timestampFormat);
  return (
    <div className="py-3 text-center text-xs text-bots-muted">
      {formatBotDividerTime(at, timestampFormat, resolve)}
    </div>
  );
}

function BotTimelineContent({
  scrollerRef,
  pinnedRef,
  lastScrollTopRef,
  className,
  children,
}: {
  readonly scrollerRef: RefObject<HTMLDivElement | null>;
  readonly pinnedRef: RefObject<boolean>;
  readonly lastScrollTopRef: RefObject<number>;
  readonly className: string;
  readonly children: ReactNode;
}) {
  const contentRef = useRef<HTMLDivElement | null>(null);

  // Opens at the newest message and follows streaming growth while pinned. Remounts on
  // conversation switch via key={threadKey} so UI re-renders never yank scroll back to bottom.
  // oxlint-disable-next-line t3code/no-unreasoned-state-sync -- subscribes ResizeObserver on the messages and the scroller to keep pinned scroll at bottom while replies stream and the keyboard opens
  useEffect(() => {
    const content = contentRef.current;
    const scrollElement = scrollerRef.current;
    if (content === null || scrollElement === null) return;
    pinnedRef.current = true;
    scrollElement.scrollTop = scrollElement.scrollHeight;
    lastScrollTopRef.current = scrollElement.scrollTop;
    let previousHeight = content.scrollHeight;
    let previousViewport = scrollElement.clientHeight;
    const stopContent = observeResize(content, () => {
      const nextHeight = content.scrollHeight;
      if (pinnedRef.current && nextHeight !== previousHeight) {
        scrollElement.scrollTop = scrollElement.scrollHeight;
        lastScrollTopRef.current = scrollElement.scrollTop;
      }
      previousHeight = nextHeight;
    });
    // A phone keyboard shrinks the scroller, not the content; the newest message stays in view.
    const stopViewport = observeResize(scrollElement, () => {
      const nextViewport = scrollElement.clientHeight;
      if (pinnedRef.current && nextViewport !== previousViewport) {
        scrollElement.scrollTop = scrollElement.scrollHeight;
        lastScrollTopRef.current = scrollElement.scrollTop;
      }
      previousViewport = nextViewport;
    });
    return () => {
      stopContent();
      stopViewport();
    };
  }, [lastScrollTopRef, pinnedRef, scrollerRef]);

  return (
    <div ref={contentRef} className={className}>
      {children}
    </div>
  );
}

/** The file the panel was last asked to open for this thread, as `revealRequestId:path`. */
function panelFileRequestOf(
  byThreadKey: Readonly<Record<string, ThreadRightPanelState>>,
  key: string | null,
): string | null {
  const panel = key === null ? undefined : byThreadKey[key];
  if (panel?.isOpen !== true) return null;
  const surface = panel.surfaces.find((entry) => entry.id === panel.activeSurfaceId);
  return surface?.kind === "file" ? `${surface.revealRequestId}:${surface.relativePath}` : null;
}

export function BotChat({
  entry,
  threadId,
  otherUnreadCount,
  profileOpen,
  compact,
  onToggleProfile,
}: {
  readonly entry: BotListEntry;
  /** The route's conversation; null opens the bot's latest one. */
  readonly threadId: ThreadId | "new" | null;
  readonly otherUnreadCount: number;
  readonly profileOpen: boolean;
  /** Phone layout: a back pill instead of the sidebar. */
  readonly compact: boolean;
  readonly onToggleProfile: () => void;
}) {
  const gt = useGT();
  const navigate = useNavigate();
  const timestampFormat = useClientSettings((settings) => settings.timestampFormat);
  const { project } = entry;
  const environmentId: EnvironmentId = project.environmentId;
  const activeThreadId = threadId === "new" ? null : (threadId ?? entry.thread?.id ?? null);
  const threadRef = activeThreadId === null ? null : scopeThreadRef(environmentId, activeThreadId);
  const shell = useThreadShell(threadRef);
  const items = useTimelineVisibleTurnItems(threadRef);
  const { browserOpen, openBrowser } = useBotBrowser();
  const serverBrowserSupported = useEnvironmentSupportsServerBrowser(environmentId);
  const threadError = useThreadError(threadRef);
  const threadStatus = useThreadStatus(threadRef);
  const rows = buildBotTimeline(items);
  // Until the server confirms the conversation, no rows means "not loaded yet", not "empty".
  const historyPending =
    threadRef !== null &&
    threadError === null &&
    threadStatus !== "live" &&
    threadStatus !== "deleted" &&
    rows.length === 0;
  const running = isThreadRunning(shell);
  const defaults = resolveBotDefaults(
    useAtomValue(serverEnvironment.settingsValueAtom(environmentId)),
    project.id,
  );
  const startTurn = useOrchestrationCommand(threadEnvironment.startTurn, { reportFailure: false });
  const interruptTurn = useOrchestrationCommand(threadEnvironment.interruptTurn, "bot stop");
  const editQueuedRun = useOrchestrationCommand(threadEnvironment.editQueuedRun, {
    reportFailure: false,
  });
  const visitThread = useOrchestrationCommand(threadEnvironment.visit, {
    label: "bot thread visit",
    reportFailure: false,
  });

  const scroller = useRef<HTMLDivElement | null>(null);
  const composerInputRef = useRef<HTMLTextAreaElement | null>(null);
  const pinned = useRef(true);
  const lastScrollTop = useRef(0);
  const [bottomState, setBottomState] = useState<{
    readonly threadKey: string;
    readonly atBottom: boolean;
  }>({ threadKey: activeThreadId ?? "new", atBottom: true });
  const [replyState, setReplyState] = useState<{
    readonly threadKey: string;
    readonly target: BotReplyTarget | null;
  }>({ threadKey: activeThreadId ?? "new", target: null });
  const [editingQueuedRunState, setEditingQueuedRunState] = useState<{
    readonly threadKey: string;
    readonly request: EditQueuedRunRequest | null;
  }>({ threadKey: activeThreadId ?? "new", request: null });
  const [expandedImage, setExpandedImage] = useState<ExpandedImagePreview | null>(null);
  const [openFile, setOpenFile] = useState<ChatAttachment | null>(null);
  // File links in replies ask the coding UI's file panel to open; bots show them in a sheet.
  const panelKey = threadRef === null ? null : scopedThreadKey(threadRef);
  const panelFileRequest = useRightPanelStore((state) =>
    panelFileRequestOf(state.byThreadKey, panelKey),
  );
  // A request already in the store when the chat opened is old, not a new tap.
  const [handledPanelFileRequest, setHandledPanelFileRequest] = useState(() =>
    panelFileRequestOf(useRightPanelStore.getState().byThreadKey, panelKey),
  );
  const panelFile =
    threadRef !== null && panelFileRequest !== null && panelFileRequest !== handledPanelFileRequest
      ? resolveWorkspaceFilePath(
          panelFileRequest.slice(panelFileRequest.indexOf(":") + 1),
          project.workspaceRoot,
        )
      : null;
  const closePanelFile = () => {
    setHandledPanelFileRequest(panelFileRequest);
    if (threadRef !== null) useRightPanelStore.getState().close(threadRef);
  };
  const [messageMenu, setMessageMenu] = useState<BotMessageMenuTarget | null>(null);
  const [chatRoot, setChatRoot] = useState<HTMLDivElement | null>(null);
  const [highlightedMessageId, setHighlightedMessageId] = useState<string | null>(null);
  const threadKey = activeThreadId ?? "new";
  const reactionThreadKey = `${environmentId}:${project.id}:${threadKey}`;
  const atBottom = bottomState.threadKey === threadKey ? bottomState.atBottom : true;
  const setAtBottom = (next: boolean) => setBottomState({ threadKey, atBottom: next });
  const replyTarget = replyState.threadKey === threadKey ? replyState.target : null;
  const setReplyTarget = (target: BotReplyTarget | null) => setReplyState({ threadKey, target });
  const editingQueuedRun =
    editingQueuedRunState.threadKey === threadKey ? editingQueuedRunState.request : null;
  const setEditingQueuedRun = (request: EditQueuedRunRequest | null) =>
    setEditingQueuedRunState({ threadKey, request });

  const startReply = (messageId: string, authorName: string, rawText: string) => {
    const preview = buildReplyExcerpt(rawText);
    if (preview === "") return;
    setEditingQueuedRun(null);
    setReplyTarget({ messageId, authorName, preview });
    composerInputRef.current?.focus();
  };

  const replyToMessage = (messageId: string) => {
    const row = rows.find((entry) => entry.kind === "message" && entry.message.id === messageId);
    if (row?.kind !== "message") return;
    if (row.message.type === "user_message") {
      const { body } = parseBotReplyMessage(withoutContextReferences(row.message.text));
      startReply(messageId, gt`You`, body);
    } else {
      startReply(messageId, project.title, row.message.text);
    }
  };
  useBotsMessageSwipes(scroller, compact, replyToMessage);

  const jumpToQuotedMessage = (quote: string) => {
    const needle = quote.replace(/…$/u, "").trim();
    if (needle === "") return;
    const match = rows.find((row) => {
      if (row.kind !== "message") return false;
      const candidate =
        row.message.type === "user_message"
          ? buildReplyExcerpt(parseBotReplyMessage(withoutContextReferences(row.message.text)).body)
          : buildReplyExcerpt(row.message.text);
      return candidate === quote || candidate.startsWith(needle) || candidate.includes(needle);
    });
    if (match === undefined || match.kind !== "message") return;
    const element = scroller.current?.querySelector(
      `[data-bot-message-id="${CSS.escape(match.message.id)}"]`,
    );
    if (element instanceof HTMLElement) {
      pinned.current = false;
      element.scrollIntoView({ behavior: "smooth", block: "center" });
      setHighlightedMessageId(match.message.id);
      window.setTimeout(() => {
        setHighlightedMessageId((current) => (current === match.message.id ? null : current));
      }, 950);
    }
  };
  const messageKeys = rows.flatMap((row) => (row.kind === "message" ? [row.key] : []));
  const messageCount = messageKeys.length;
  const [seenCount, setSeenCount] = useState(messageCount);
  if (atBottom && seenCount !== messageCount) setSeenCount(messageCount);
  const newCount = atBottom ? 0 : Math.max(0, messageCount - seenCount);

  // Track which messages arrived live in an already-open chat so historical messages never animate on load.
  const [bootstrappedThreadId, setBootstrappedThreadId] = useState<ThreadId | null>(null);
  const [timelineMotion, setTimelineMotion] = useState<{
    readonly threadKey: string;
    readonly hydrated: boolean;
    readonly knownKeys: ReadonlySet<string>;
    readonly enteringKeys: ReadonlySet<string>;
  }>(() => ({
    threadKey,
    hydrated: threadKey === "new" || messageKeys.length > 0,
    knownKeys: new Set(messageKeys),
    enteringKeys: new Set(),
  }));

  if (timelineMotion.threadKey !== threadKey) {
    const isFreshSend = bootstrappedThreadId !== null && bootstrappedThreadId === activeThreadId;
    setTimelineMotion({
      threadKey,
      hydrated: isFreshSend || threadKey === "new" || messageKeys.length > 0,
      knownKeys: new Set(messageKeys),
      enteringKeys: isFreshSend ? new Set(messageKeys) : new Set(),
    });
  } else if (!timelineMotion.hydrated && messageKeys.length > 0) {
    setTimelineMotion({
      threadKey,
      hydrated: true,
      knownKeys: new Set(messageKeys),
      enteringKeys: new Set(),
    });
  } else if (timelineMotion.hydrated) {
    const added = messageKeys.filter((key) => !timelineMotion.knownKeys.has(key));
    if (added.length > 0) {
      setTimelineMotion({
        threadKey,
        hydrated: true,
        knownKeys: new Set([...timelineMotion.knownKeys, ...added]),
        enteringKeys: new Set([...timelineMotion.enteringKeys, ...added]),
      });
    }
  }

  const scrollToBottom = (behavior: ScrollBehavior) => {
    const element = scroller.current;
    if (element === null) return;
    element.scrollTo({ top: element.scrollHeight, behavior });
    if (behavior !== "smooth") lastScrollTop.current = element.scrollTop;
  };

  const shouldVisit = shell !== null && isThreadUnread(shell) && atBottom;
  const recordVisit = useEffectEvent((targetThreadId: ThreadId) => {
    void visitThread({
      environmentId,
      input: { threadId: targetThreadId, visitedAt: new Date().toISOString() },
    });
  });
  // oxlint-disable-next-line t3code/no-unreasoned-state-sync -- records the visit on the server once the newest reply is on screen, which clears the unread dot on every device
  useEffect(() => {
    if (!shouldVisit || activeThreadId === null || document.visibilityState !== "visible") return;
    recordVisit(activeThreadId);
  }, [shouldVisit, activeThreadId]);

  const send = async ({
    text,
    attachments,
    modelSelection: pickedModelSelection,
  }: BotComposerSend): Promise<boolean> => {
    const modelSelection = pickedModelSelection ?? shell?.modelSelection ?? defaults.modelSelection;
    if (modelSelection === null) {
      toastManager.add({
        type: "error",
        title: gt`Choose a model for this bot first`,
        description: gt`Open the bot's settings and pick a provider and model.`,
      });
      return false;
    }
    pinned.current = true;
    setAtBottom(true);
    scrollToBottom("auto");
    const outgoingText =
      replyTarget !== null ? formatBotReplyMessage(replyTarget.preview, text) : text;
    const message = {
      messageId: newMessageId(),
      role: "user" as const,
      text: outgoingText,
      attachments: [...attachments],
    };
    const createdAt = new Date().toISOString();
    if (shell === null) {
      const newId = newThreadId();
      const title =
        (text.split("\n")[0] ?? "").slice(0, TITLE_MAX_LENGTH).trim() ||
        attachments[0]?.name ||
        project.title;
      const result = await startTurn({
        environmentId,
        input: {
          threadId: newId,
          message,
          modelSelection,
          titleSeed: title,
          runtimeMode: defaults.runtimeMode,
          interactionMode: "default",
          bootstrap: {
            createThread: {
              projectId: project.id,
              title,
              modelSelection,
              runtimeMode: defaults.runtimeMode,
              interactionMode: "default",
              branch: null,
              worktreePath: null,
              createdAt,
            },
          },
          createdAt,
        },
      });
      if (result._tag === "Failure") {
        toastManager.add({
          type: "error",
          title: gt`Could not send the message`,
          description: String(squashAtomCommandFailure(result)),
        });
        return false;
      }
      setReplyTarget(null);
      setBootstrappedThreadId(newId);
      void navigate({
        to: "/bots/$environmentId/$projectId",
        params: { environmentId, projectId: project.id },
        search: (current) => ({ ...current, thread: newId }),
        replace: true,
      });
      return true;
    }
    const result = await startTurn({
      environmentId,
      input: {
        threadId: shell.id,
        message,
        modelSelection,
        runtimeMode: shell.runtimeMode,
        interactionMode: shell.interactionMode,
        dispatchMode: running ? "queue" : "auto",
        createdAt,
      },
    });
    if (result._tag === "Failure") {
      toastManager.add({
        type: "error",
        title: gt`Could not send the message`,
        description: String(squashAtomCommandFailure(result)),
      });
      return false;
    }
    setReplyTarget(null);
    return true;
  };

  const handleSaveEditedQueuedRun = async (input: {
    readonly runId: RunId;
    readonly messageId: MessageId;
    readonly text: string;
    readonly attachments: ReadonlyArray<ChatAttachment>;
  }): Promise<boolean> => {
    if (shell === null) return false;
    const result = await editQueuedRun({
      environmentId,
      input: {
        threadId: shell.id,
        runId: input.runId,
        text: input.text,
        edit: {
          messageId: input.messageId,
          attachments: [...input.attachments],
        },
      },
    });
    if (result._tag === "Failure") {
      toastManager.add({
        type: "error",
        title: gt`Could not update queued message`,
        description: String(squashAtomCommandFailure(result)),
      });
      return false;
    }
    setEditingQueuedRun(null);
    return true;
  };

  const stop = () => {
    if (shell === null) return;
    void interruptTurn({ environmentId, input: { threadId: shell.id } });
  };

  const startNewChat = () =>
    void navigate({
      to: "/bots/$environmentId/$projectId",
      params: { environmentId, projectId: project.id },
      search: (current) => ({ ...current, thread: "new" }),
    });

  // Read live streaming text on the latest assistant item so the shimmer hides the instant tokens land.
  let latestAssistantItem: Extract<BotChatMessage, { readonly type: "assistant_message" }> | null =
    null;
  for (let index = items.length - 1; index >= 0; index -= 1) {
    const candidate = items[index]?.item;
    if (candidate?.type === "assistant_message") {
      latestAssistantItem = candidate;
      break;
    }
  }
  const latestAssistantLiveText = useAssistantMessageText(threadRef, latestAssistantItem?.id);
  const latestAssistantHasText =
    latestAssistantItem !== null &&
    (latestAssistantLiveText ?? latestAssistantItem.text).trim().length > 0;
  const liveActivity = deriveBotLiveActivity({
    items,
    running,
    latestAssistantHasText,
  });

  return (
    <BotAttachmentContext
      value={{ environmentId, onExpand: setExpandedImage, onOpenFile: setOpenFile }}
    >
      <div ref={setChatRoot} className="relative flex h-full min-h-0 flex-col overflow-hidden">
        <div
          aria-hidden="true"
          className={cn(
            "bots-scrim-top",
            compact ? "bots-scrim-top-chat-compact" : "bots-scrim-top-chat",
          )}
        />
        <div className="bots-safe-top bots-chrome-layer pointer-events-none absolute inset-x-0 top-0 z-20">
          <div className="flex items-start gap-2 px-3.5 pb-4">
            <div className="pointer-events-auto flex w-24 shrink-0">
              {compact ? (
                <Link
                  to="/bots"
                  viewTransition={botsViewTransition}
                  data-bots-motion="header-lead"
                  className="bots-glass bots-press flex h-11 items-center gap-1 rounded-full pr-3 pl-2"
                  aria-label={gt`Back to bots`}
                >
                  <ChevronLeftIcon className="size-6" />
                  {otherUnreadCount > 0 ? (
                    <span className="flex size-6 items-center justify-center rounded-full bg-bots-text text-xs font-semibold text-bots-bg">
                      {otherUnreadCount}
                    </span>
                  ) : null}
                </Link>
              ) : null}
            </div>
            <div className="flex min-w-0 flex-1 justify-center">
              {compact ? (
                <button
                  type="button"
                  onClick={onToggleProfile}
                  className="bots-press pointer-events-auto flex max-w-full flex-col items-center"
                  data-bots-motion="header-avatar"
                  aria-expanded={profileOpen}
                >
                  <BotAvatar
                    bot={project.bot}
                    size={48}
                    className="z-10 -mb-1.5"
                    expression={running ? "thinking" : "idle"}
                    interactive
                  />
                  <span
                    data-bots-motion="header-title"
                    className="bots-glass flex h-8.5 max-w-full items-center rounded-full px-3.5"
                  >
                    <span className="truncate text-sm font-medium" dir="auto">
                      {project.title}
                    </span>
                  </span>
                </button>
              ) : (
                <button
                  type="button"
                  onClick={onToggleProfile}
                  className="bots-glass bots-press pointer-events-auto flex h-10.5 max-w-full items-center gap-2 rounded-full pr-4 pl-1.5"
                  aria-expanded={profileOpen}
                >
                  <BotAvatar
                    bot={project.bot}
                    size={30}
                    expression={running ? "thinking" : "idle"}
                    interactive
                  />
                  <span className="truncate text-sm font-semibold" dir="auto">
                    {project.title}
                  </span>
                </button>
              )}
            </div>
            <div className="pointer-events-auto flex w-24 shrink-0 justify-end gap-2">
              <button
                type="button"
                className={cn(
                  "bots-glass bots-press flex items-center justify-center rounded-full",
                  compact ? "size-11" : "size-10.5",
                )}
                data-bots-motion="header-trail"
                onClick={startNewChat}
                aria-label={gt`New chat`}
              >
                <MessageSquarePlusIcon className="size-4.5" />
              </button>
              {compact ? null : (
                <button
                  type="button"
                  className="bots-glass bots-press flex size-10.5 items-center justify-center rounded-full"
                  onClick={onToggleProfile}
                  aria-label={gt`Bot settings`}
                >
                  <SlidersHorizontalIcon className="size-4.5" />
                </button>
              )}
            </div>
          </div>
        </div>

        <div
          ref={scroller}
          className="bots-scroll min-h-0 flex-1 overflow-x-hidden overflow-y-auto scrollbar-gutter-both"
          onWheel={(event) => {
            if (event.deltaY < 0) pinned.current = false;
          }}
          onScroll={(event) => {
            const element = event.currentTarget;
            const scrollTop = element.scrollTop;
            const distanceFromBottom = element.scrollHeight - scrollTop - element.clientHeight;
            const near = distanceFromBottom < NEAR_BOTTOM_PX;
            if (distanceFromBottom <= 4) {
              pinned.current = true;
            } else if (scrollTop < lastScrollTop.current) {
              pinned.current = false;
            } else if (near && scrollTop > lastScrollTop.current) {
              pinned.current = true;
            }
            lastScrollTop.current = scrollTop;
            if (near !== atBottom) setAtBottom(near);
          }}
        >
          <BotTimelineContent
            key={threadKey}
            scrollerRef={scroller}
            pinnedRef={pinned}
            lastScrollTopRef={lastScrollTop}
            className={cn(
              "mx-auto flex w-full max-w-3xl flex-col gap-3.5 px-4 pb-48",
              compact ? "bots-timeline-top-compact" : "pt-22",
            )}
          >
            {rows.length === 0 && !running && !historyPending ? (
              <div className="flex flex-col items-center gap-3 py-24 text-center">
                <BotAvatar bot={project.bot} size={76} interactive />
                <p className="text-lg font-semibold" dir="auto">
                  {project.title}
                </p>
                <p className="max-w-xs text-sm text-bots-muted">
                  <T>
                    Say hello. Your bot remembers this conversation and works in its own folder.
                  </T>
                </p>
              </div>
            ) : null}
            {rows.map((row) =>
              row.kind === "divider" ? (
                <Divider key={row.key} at={row.at} />
              ) : row.kind === "notice" ? (
                <BotNoticeRow key={row.key} notice={row.notice} />
              ) : row.message.type === "user_message" ? (
                <BotSwipeRow key={row.key} message={row.message} enabled={compact}>
                  <UserBubble
                    message={row.message}
                    threadKey={reactionThreadKey}
                    animate={timelineMotion.enteringKeys.has(row.key)}
                    highlighted={highlightedMessageId === row.message.id}
                    compact={compact}
                    onOpenMenu={(bubble, copyText) =>
                      setMessageMenu({
                        threadKey: reactionThreadKey,
                        messageId: row.message.id,
                        side: "end",
                        copyText,
                        bubble,
                        onReply: () => startReply(row.message.id, gt`You`, copyText),
                      })
                    }
                    onReply={(text) => startReply(row.message.id, gt`You`, text)}
                    onJumpToQuote={jumpToQuotedMessage}
                  />
                </BotSwipeRow>
              ) : threadRef === null ? null : (
                <BotSwipeRow key={row.key} message={row.message} enabled={compact}>
                  <AssistantBubble
                    message={row.message}
                    threadKey={reactionThreadKey}
                    threadRef={threadRef}
                    cwd={project.workspaceRoot}
                    animate={timelineMotion.enteringKeys.has(row.key)}
                    highlighted={highlightedMessageId === row.message.id}
                    compact={compact}
                    onOpenMenu={(bubble, copyText) =>
                      setMessageMenu({
                        threadKey: reactionThreadKey,
                        messageId: row.message.id,
                        side: "start",
                        copyText,
                        bubble,
                        onReply: () => startReply(row.message.id, project.title, copyText),
                      })
                    }
                    onReply={(text) => startReply(row.message.id, project.title, text)}
                  />
                </BotSwipeRow>
              ),
            )}
            {liveActivity !== null ? (
              <BotLiveActivityRow bot={project.bot} kind={liveActivity.kind} />
            ) : null}
            {threadError !== null && !running ? (
              <div className="bots-bubble bots-msg-in self-start px-4.5 py-3 text-sm text-bots-muted">
                {threadError}
              </div>
            ) : null}
            {threadRef !== null ? (
              <BotPendingRequests
                environmentId={environmentId}
                threadRef={threadRef}
                cwd={project.workspaceRoot}
                items={items}
              />
            ) : null}
          </BotTimelineContent>
        </div>

        <div aria-hidden="true" className="bots-scrim-bottom bots-scrim-bottom-chat" />
        <div className="bots-safe-bottom bots-chrome-layer pointer-events-none absolute inset-x-0 bottom-0 z-20">
          <div className="flex flex-col items-center gap-2.5 px-3.5 pt-4">
            <div
              className={cn(
                "bots-jump-pill",
                atBottom
                  ? "pointer-events-none translate-y-2 scale-95 opacity-0"
                  : "pointer-events-auto translate-y-0 scale-100 opacity-100",
              )}
              aria-hidden={atBottom}
            >
              <button
                type="button"
                tabIndex={atBottom ? -1 : 0}
                className="bots-glass bots-press flex h-10 items-center gap-1.5 rounded-full px-4 text-sm font-medium"
                onClick={() => {
                  pinned.current = true;
                  scrollToBottom("smooth");
                }}
              >
                <ArrowDownIcon className="text-bot-accent size-4" />
                {newCount > 0 ? (
                  <span key={newCount} className="bots-jump-nudge text-bot-accent">
                    {gt`${{ count: newCount }} new`}
                  </span>
                ) : (
                  <T>Latest</T>
                )}
              </button>
            </div>
            {threadRef !== null && serverBrowserSupported && !browserOpen ? (
              <BotActiveBrowserPill threadRef={threadRef} onOpen={openBrowser} />
            ) : null}
            {activeThreadId !== null ? (
              <div className="pointer-events-auto w-full max-w-3xl">
                <QueuedRunsControl
                  environmentId={environmentId}
                  threadId={activeThreadId}
                  optimisticMessages={EMPTY_OPTIMISTIC_MESSAGES}
                  editingRunId={editingQueuedRun?.runId ?? null}
                  editBlockedReason={null}
                  timestampFormat={timestampFormat}
                  onEditQueuedRun={(request) => {
                    setReplyTarget(null);
                    setEditingQueuedRun(request);
                    composerInputRef.current?.focus();
                  }}
                  onCancelEdit={() => setEditingQueuedRun(null)}
                  onOpenThread={(targetThreadId, targetEnvId) =>
                    void navigate({
                      to: "/$environmentId/$threadId",
                      params: {
                        environmentId: targetEnvId ?? environmentId,
                        threadId: targetThreadId,
                      },
                    })
                  }
                  onImageExpand={setExpandedImage}
                />
              </div>
            ) : null}
            <div className="pointer-events-auto w-full max-w-3xl">
              <BotComposer
                environmentId={environmentId}
                projectId={project.id}
                workspaceCwd={project.workspaceRoot}
                botName={project.title}
                threadRef={threadRef}
                shell={shell}
                running={running}
                disabled={false}
                replyTo={replyTarget}
                editingQueuedRun={editingQueuedRun}
                inputRef={composerInputRef}
                onCancelReply={() => setReplyTarget(null)}
                onCancelEditQueuedRun={() => setEditingQueuedRun(null)}
                onSaveEditedQueuedRun={handleSaveEditedQueuedRun}
                onSend={send}
                onStop={stop}
                onExpandImage={setExpandedImage}
              />
            </div>
          </div>
        </div>

        {expandedImage !== null ? (
          <ExpandedImageDialog preview={expandedImage} onClose={() => setExpandedImage(null)} />
        ) : null}
        {messageMenu !== null && chatRoot !== null ? (
          <BotMessageMenu
            key={messageMenu.messageId}
            target={messageMenu}
            container={chatRoot}
            onClose={() => setMessageMenu(null)}
          />
        ) : null}
        {openFile === null && panelFile !== null && threadRef !== null ? (
          <BotFileSheet
            file={{ kind: "workspace", path: panelFile, threadRef }}
            environmentId={environmentId}
            threadRef={threadRef}
            compact={compact}
            onClose={closePanelFile}
          />
        ) : null}
        {openFile !== null ? (
          <BotFileSheet
            file={{ kind: "attachment", attachment: openFile }}
            environmentId={environmentId}
            threadRef={threadRef}
            compact={compact}
            onClose={() => setOpenFile(null)}
          />
        ) : null}
      </div>
    </BotAttachmentContext>
  );
}

/** "new" in the route asks for a fresh conversation instead of the latest one. */
export function parseBotThreadParam(value: string | undefined): ThreadId | "new" | null {
  if (value === undefined) return null;
  if (value === "new") return "new";
  return ThreadId.make(value);
}
