import { thrownErrorMessage } from "@t3tools/client-runtime/errors";
import {
  previewStreamControlLabel,
  type PreviewStreamControl,
} from "@t3tools/client-runtime/preview/server-browser-stream";
import { squashAtomCommandFailure } from "@t3tools/client-runtime/state/runtime";
import {
  BOTS_BROWSER_PROFILE_ID,
  FILL_PREVIEW_VIEWPORT,
  type EnvironmentId,
  type PreviewSessionSnapshot,
  type PreviewStreamHostSetup,
  type ScopedThreadRef,
  ThreadId,
} from "@t3tools/contracts";
import { previewPdfAssetUrl, resolveAddressBarInput } from "@t3tools/shared/preview";
import { T, useGT, useMessages } from "gt-react";
import {
  ChevronLeftIcon,
  ChevronRightIcon,
  GlobeIcon,
  HandIcon,
  PlusIcon,
  RotateCwIcon,
  XIcon,
} from "lucide-react";
import { type FormEvent, useEffect, useEffectEvent, useRef, useState } from "react";

import { ServerBrowserSurface, type ServerBrowserHandle } from "~/browser/ServerBrowserSurface";
import { previewRuntimeTabId } from "~/browser/previewRuntimeTabId";
import { usePreviewSession } from "~/components/preview/usePreviewSession";
import { m } from "~/i18n/messages";
import { cn } from "~/lib/utils";
import {
  applyPreviewServerSnapshot,
  beginPreviewSessionClose,
  cancelPreviewSessionClose,
  setActivePreviewTab,
  useThreadPreviewState,
} from "~/previewStateStore";
import { useEnvironmentSupportsServerBrowser } from "~/state/entities";
import { useEnvironmentHttpBaseUrl } from "~/state/environments";
import { previewEnvironment } from "~/state/preview";
import { useAtomCommand } from "~/state/use-atom-command";

const BOTS_SHARED_BROWSER_THREAD_ID = ThreadId.make("bots-shared-browser");

function snapshotUrl(snapshot: PreviewSessionSnapshot | null): string {
  if (!snapshot || snapshot.navStatus._tag === "Idle") return "";
  return snapshot.navStatus.url === "about:blank" ? "" : snapshot.navStatus.url;
}

function snapshotTabLabel(snapshot: PreviewSessionSnapshot, fallback: string): string {
  if (snapshot.navStatus._tag === "Idle") return fallback;
  const title = snapshot.navStatus.title.trim();
  if (title.length > 0) return title;
  const url = snapshot.navStatus.url;
  if (url === "about:blank") return fallback;
  try {
    return new URL(url).hostname.replace(/^www\./, "") || fallback;
  } catch {
    return url;
  }
}

function BotBrowserSession({
  threadRef,
  compact,
  onClose,
}: {
  readonly threadRef: ScopedThreadRef;
  readonly compact: boolean;
  readonly onClose: () => void;
}) {
  const gt = useGT();
  const resolve = useMessages();
  const serverBrowserSupported = useEnvironmentSupportsServerBrowser(threadRef.environmentId);
  const environmentHttpBaseUrl = useEnvironmentHttpBaseUrl(threadRef.environmentId);
  const previewState = useThreadPreviewState(threadRef);
  const openPreview = useAtomCommand(previewEnvironment.open);
  const closePreview = useAtomCommand(previewEnvironment.close, "bots browser close");

  usePreviewSession(threadRef);

  const tabs = Object.values(previewState.sessions).filter(
    (session) => session.runtime === "server",
  );
  const activeTab =
    (previewState.activeTabId
      ? tabs.find((tab) => tab.tabId === previewState.activeTabId)
      : undefined) ??
    tabs.at(-1) ??
    null;
  const runtimeTabId = activeTab
    ? previewRuntimeTabId(threadRef, previewState.serverEpoch, activeTab.tabId)
    : null;

  const surfaceRef = useRef<ServerBrowserHandle | null>(null);
  const urlInputRef = useRef<HTMLInputElement | null>(null);
  const autoOpenedKeyRef = useRef<string | null>(null);
  const autoClaimedTabRef = useRef<string | null>(null);
  const pendingNavRef = useRef<{ readonly runtimeTabId: string; readonly url: string } | null>(
    null,
  );

  const [opening, setOpening] = useState(false);
  const [openError, setOpenError] = useState<string | null>(null);
  const [control, setControl] = useState<PreviewStreamControl | null>(null);
  const [hostSetup, setHostSetup] = useState<PreviewStreamHostSetup | null>(null);
  const [settledTabId, setSettledTabId] = useState<string | null>(null);
  const [urlDraft, setUrlDraft] = useState<{
    readonly runtimeTabId: string | null;
    readonly syncedUrl: string;
    readonly value: string;
    readonly editing: boolean;
  }>({ runtimeTabId: null, syncedUrl: "", value: "", editing: false });

  const currentUrl = snapshotUrl(activeTab);
  const displayedUrl =
    urlDraft.editing && urlDraft.runtimeTabId === runtimeTabId ? urlDraft.value : currentUrl;

  const isLoading = activeTab?.navStatus._tag === "Loading";
  const inControl = control?.controller === "you";
  const canTakeControl =
    Boolean(activeTab) && control?.canOperate === true && control.controller !== "another-viewer";
  const needsSetupHint =
    openError !== null && /sandbox|apparmor|librar|t3 browser setup/i.test(openError);
  const isInstallingHint = openError !== null && /install|download/i.test(openError);
  const waitingForFirstFrame =
    Boolean(runtimeTabId) &&
    settledTabId !== runtimeTabId &&
    hostSetup === null &&
    openError === null;

  const openSharedTab = async (url?: string) => {
    if (!serverBrowserSupported) return;
    setOpening(true);
    setOpenError(null);
    const result = await openPreview({
      environmentId: threadRef.environmentId,
      input: {
        threadId: threadRef.threadId,
        ...(url ? { url } : {}),
        runtime: "server",
        headless: true,
        profileId: BOTS_BROWSER_PROFILE_ID,
        viewport: FILL_PREVIEW_VIEWPORT,
      },
    });
    setOpening(false);
    if (result._tag === "Failure") {
      const failure = squashAtomCommandFailure(result);
      setOpenError(thrownErrorMessage(failure, m) ?? String(failure));
      return;
    }
    applyPreviewServerSnapshot(threadRef, result.value);
    setActivePreviewTab(threadRef, result.value.tabId);
  };

  const triggerAutoOpen = useEffectEvent(() => {
    void openSharedTab();
  });

  // oxlint-disable-next-line t3code/no-unreasoned-state-sync -- opens one persistent "bots" tab on first view when the thread has no server tab yet
  useEffect(() => {
    const scopeKey = `${threadRef.environmentId}:${threadRef.threadId}`;
    if (!serverBrowserSupported || !previewState.listLoaded || tabs.length > 0 || opening) return;
    if (autoOpenedKeyRef.current === scopeKey) return;
    autoOpenedKeyRef.current = scopeKey;
    triggerAutoOpen();
  }, [
    opening,
    previewState.listLoaded,
    serverBrowserSupported,
    tabs.length,
    threadRef.environmentId,
    threadRef.threadId,
  ]);

  const handleCloseTab = async (tab: PreviewSessionSnapshot) => {
    beginPreviewSessionClose(threadRef, tab.tabId);
    const result = await closePreview({
      environmentId: threadRef.environmentId,
      input: { threadId: threadRef.threadId, tabId: tab.tabId },
    });
    if (result._tag === "Failure") {
      cancelPreviewSessionClose(threadRef, tab, tab.tabId);
    }
  };

  const handleSubmitUrl = (event: FormEvent) => {
    event.preventDefault();
    const raw = displayedUrl.trim();
    if (raw.length === 0) return;
    let resolved: string;
    try {
      resolved = resolveAddressBarInput(raw);
    } catch {
      return;
    }
    setUrlDraft({ runtimeTabId, syncedUrl: currentUrl, value: resolved, editing: false });
    urlInputRef.current?.blur();

    if (!activeTab || !runtimeTabId) {
      void openSharedTab(resolved);
      return;
    }
    if (inControl) {
      surfaceRef.current?.navigate(resolved);
      return;
    }
    if (canTakeControl) {
      pendingNavRef.current = { runtimeTabId, url: resolved };
      surfaceRef.current?.takeControl();
    }
  };

  const handleControlChange = (next: PreviewStreamControl | null) => {
    setControl(next);
    if (
      next?.controller === "you" &&
      pendingNavRef.current &&
      pendingNavRef.current.runtimeTabId === runtimeTabId
    ) {
      const targetUrl = pendingNavRef.current.url;
      pendingNavRef.current = null;
      surfaceRef.current?.navigate(targetUrl);
      return;
    }
    if (
      next &&
      runtimeTabId &&
      activeTab &&
      activeTab.automationOwner === undefined &&
      next.canOperate &&
      next.controller === "unclaimed" &&
      autoClaimedTabRef.current !== runtimeTabId
    ) {
      autoClaimedTabRef.current = runtimeTabId;
      surfaceRef.current?.takeControl();
    }
  };

  const controlButton = (
    <button
      type="button"
      disabled={!canTakeControl}
      onClick={() => {
        if (inControl) surfaceRef.current?.releaseControl();
        else surfaceRef.current?.takeControl();
      }}
      className={cn(
        "bots-pill flex h-9 shrink-0 items-center gap-1.5 px-3 text-xs font-medium disabled:opacity-40",
        inControl ? "bots-control-active" : "bg-bots-surface-elevated text-bots-text",
      )}
    >
      <HandIcon className="size-3.5 shrink-0" />
      <span>{inControl ? <T>Hand back</T> : <T>Take control</T>}</span>
    </button>
  );

  const navButtons = (
    <div className="flex shrink-0 items-center gap-1">
      <button
        type="button"
        disabled={!inControl || !activeTab?.canGoBack}
        onClick={() => surfaceRef.current?.history(-1)}
        aria-label={gt`Back`}
        className="bots-press flex size-9 items-center justify-center rounded-full text-bots-muted transition-colors hover:bg-bots-surface hover:text-bots-text disabled:opacity-35"
      >
        <ChevronLeftIcon className="size-4.5" />
      </button>
      <button
        type="button"
        disabled={!inControl || !activeTab?.canGoForward}
        onClick={() => surfaceRef.current?.history(1)}
        aria-label={gt`Forward`}
        className="bots-press flex size-9 items-center justify-center rounded-full text-bots-muted transition-colors hover:bg-bots-surface hover:text-bots-text disabled:opacity-35"
      >
        <ChevronRightIcon className="size-4.5" />
      </button>
      <button
        type="button"
        disabled={!inControl || !activeTab}
        onClick={() =>
          isLoading ? surfaceRef.current?.stopLoading() : surfaceRef.current?.reload()
        }
        aria-label={isLoading ? gt`Stop loading` : gt`Reload`}
        className="bots-press flex size-9 items-center justify-center rounded-full text-bots-muted transition-colors hover:bg-bots-surface hover:text-bots-text disabled:opacity-35"
      >
        {isLoading ? <XIcon className="size-4" /> : <RotateCwIcon className="size-4" />}
      </button>
    </div>
  );

  const addressForm = (
    <form onSubmit={handleSubmitUrl} className="min-w-0 flex-1">
      <label className="bots-glass flex h-9 min-w-0 items-center gap-2 rounded-full px-3.5">
        <GlobeIcon className="size-3.5 shrink-0 text-bots-muted" />
        <input
          ref={urlInputRef}
          type="text"
          inputMode="url"
          autoCapitalize="off"
          autoComplete="off"
          autoCorrect="off"
          spellCheck={false}
          value={displayedUrl}
          placeholder={gt`Enter a URL to sign in or browse…`}
          aria-label={gt`Address bar`}
          onFocus={(event) => {
            setUrlDraft({
              runtimeTabId,
              syncedUrl: currentUrl,
              value: currentUrl,
              editing: true,
            });
            event.currentTarget.select();
          }}
          onBlur={() =>
            setUrlDraft((current) => (current.editing ? { ...current, editing: false } : current))
          }
          onChange={(event) =>
            setUrlDraft({
              runtimeTabId,
              syncedUrl: currentUrl,
              value: event.target.value,
              editing: true,
            })
          }
          className="bots-input min-w-0 flex-1 text-sm"
        />
      </label>
    </form>
  );

  return (
    <div
      className={cn(
        "flex h-full min-h-0 flex-col text-bots-text",
        compact ? "bg-bots-bg" : "bg-bots-panel",
      )}
    >
      <header className="flex shrink-0 flex-col gap-2 border-b border-bots-divider px-3 py-2.5 sm:px-4">
        <div className="flex items-center gap-2">
          {!compact ? navButtons : null}
          {addressForm}
          {!compact ? controlButton : null}
          <button
            type="button"
            onClick={onClose}
            aria-label={gt`Close browser`}
            className="bots-glass bots-press flex size-9 shrink-0 items-center justify-center rounded-full text-bots-muted hover:text-bots-text"
          >
            <XIcon className="size-4.5" />
          </button>
        </div>

        {compact ? (
          <div className="flex items-center justify-between gap-2">
            {navButtons}
            {controlButton}
          </div>
        ) : null}

        <div className="flex items-center gap-1.5 overflow-x-auto">
          <div className="flex min-w-0 flex-1 items-center gap-1 overflow-x-auto">
            {tabs.map((tab) => {
              const selected = activeTab?.tabId === tab.tabId;
              const label = snapshotTabLabel(tab, gt`New tab`);
              return (
                <div
                  key={tab.tabId}
                  className={cn(
                    "flex max-w-44 shrink-0 items-center gap-1 rounded-full py-1 ps-3 pe-1.5 text-xs transition-colors",
                    selected
                      ? "bg-bots-surface-elevated text-bots-text"
                      : "text-bots-muted hover:bg-bots-surface hover:text-bots-text",
                  )}
                >
                  <button
                    type="button"
                    onClick={() => setActivePreviewTab(threadRef, tab.tabId)}
                    className="min-w-0 flex-1 truncate text-left"
                  >
                    {label}
                  </button>
                  <button
                    type="button"
                    onClick={() => void handleCloseTab(tab)}
                    aria-label={gt`Close tab`}
                    className="flex size-5 shrink-0 items-center justify-center rounded-full text-bots-faint hover:bg-bots-panel hover:text-bots-text"
                  >
                    <XIcon className="size-3" />
                  </button>
                </div>
              );
            })}
            <button
              type="button"
              disabled={!serverBrowserSupported || opening}
              onClick={() => void openSharedTab()}
              aria-label={gt`New tab`}
              className="bots-press flex size-7 shrink-0 items-center justify-center rounded-full text-bots-muted transition-colors hover:bg-bots-surface hover:text-bots-text disabled:opacity-35"
            >
              <PlusIcon className="size-3.5" />
            </button>
          </div>
          <span role="status" className="hidden shrink-0 text-xs text-bots-muted sm:inline">
            {control ? (
              previewStreamControlLabel(control, resolve)
            ) : (
              <T>Shared browser · Persistent logins</T>
            )}
          </span>
        </div>
      </header>

      <div className="relative min-h-0 flex-1 overflow-hidden bg-bots-bg">
        {!serverBrowserSupported ? (
          <div className="flex h-full flex-col items-center justify-center gap-2 p-6 text-center">
            <GlobeIcon className="size-7 text-bots-muted" />
            <p className="text-sm font-medium">
              <T>Shared browser is unavailable on this environment</T>
            </p>
            <p className="max-w-sm text-xs text-bots-muted">
              <T>
                Connect to a server that supports T3 Code's built-in browser to share logins across
                bots.
              </T>
            </p>
          </div>
        ) : runtimeTabId && activeTab ? (
          <>
            <ServerBrowserSurface
              key={runtimeTabId}
              ref={surfaceRef}
              environmentId={threadRef.environmentId}
              threadId={threadRef.threadId}
              tabId={activeTab.tabId}
              visible
              showControlBar={false}
              pdfUrl={
                activeTab.navStatus._tag === "Success"
                  ? previewPdfAssetUrl(activeTab.navStatus.url, environmentHttpBaseUrl)
                  : null
              }
              onFirstFrame={() => setSettledTabId(runtimeTabId)}
              onNoFrames={() => setSettledTabId(runtimeTabId)}
              onControl={handleControlChange}
              onHostSetup={setHostSetup}
              onPopup={(popupTabId) => setActivePreviewTab(threadRef, popupTabId)}
              className="absolute inset-0 h-full w-full"
            />
            {waitingForFirstFrame ? (
              <div className="pointer-events-none absolute inset-0 z-10 flex flex-col items-center justify-center gap-3 bg-bots-bg/92 p-6 text-center">
                <div className="flex items-center gap-1.5" aria-hidden="true">
                  <span className="bots-thinking-dot bg-bots-muted size-2 rounded-full" />
                  <span className="bots-thinking-dot bg-bots-muted size-2 rounded-full" />
                  <span className="bots-thinking-dot bg-bots-muted size-2 rounded-full" />
                </div>
                <p className="text-sm font-medium text-bots-text">
                  <T>Starting shared browser…</T>
                </p>
                <p className="max-w-sm text-xs leading-relaxed text-bots-muted">
                  <T>
                    First launch may take a moment while the browser downloads and starts. Sign-ins
                    are shared across all bots and routines.
                  </T>
                </p>
              </div>
            ) : null}
            {activeTab.navStatus._tag === "LoadFailed" && hostSetup === null ? (
              <div className="absolute inset-0 z-10 flex flex-col items-center justify-center gap-3 bg-bots-bg p-6 text-center">
                <p className="text-sm font-medium text-bots-text">
                  <T>Could not load this page</T>
                </p>
                <p className="max-w-md break-words text-xs text-bots-muted">
                  {activeTab.navStatus.description}
                </p>
                <button
                  type="button"
                  disabled={!inControl}
                  onClick={() => surfaceRef.current?.reload()}
                  className="bots-pill bg-bots-surface-elevated px-4 py-2 text-xs font-medium disabled:opacity-40"
                >
                  <T>Reload</T>
                </button>
              </div>
            ) : null}
          </>
        ) : openError !== null ? (
          <div className="flex h-full flex-col items-center justify-center gap-3 p-6 text-center">
            <p className="text-sm font-medium text-bots-text">
              {isInstallingHint ? (
                <T>Downloading shared browser…</T>
              ) : (
                <T>Could not start the shared browser</T>
              )}
            </p>
            <p className="max-w-md break-words text-xs leading-relaxed text-bots-muted">
              {openError}
            </p>
            {needsSetupHint ? (
              <p className="max-w-md text-xs text-bots-muted">
                <T>Run `t3 browser setup` on the host machine to install browser prerequisites.</T>
              </p>
            ) : null}
            <button
              type="button"
              onClick={() => void openSharedTab()}
              className="bots-pill bg-bots-surface-elevated px-4 py-2 text-xs font-medium"
            >
              <T>Try again</T>
            </button>
          </div>
        ) : (
          <div className="flex h-full flex-col items-center justify-center gap-3 p-6 text-center">
            {opening ? (
              <>
                <div className="flex items-center gap-1.5" aria-hidden="true">
                  <span className="bots-thinking-dot bg-bots-muted size-2 rounded-full" />
                  <span className="bots-thinking-dot bg-bots-muted size-2 rounded-full" />
                  <span className="bots-thinking-dot bg-bots-muted size-2 rounded-full" />
                </div>
                <p className="text-sm font-medium text-bots-text">
                  <T>Starting shared browser…</T>
                </p>
              </>
            ) : (
              <>
                <GlobeIcon className="size-7 text-bots-muted" />
                <p className="text-sm font-medium text-bots-text">
                  <T>Shared bot browser</T>
                </p>
                <p className="max-w-sm text-xs leading-relaxed text-bots-muted">
                  <T>
                    Sign in once to any site. Sessions stay saved for all bots and background
                    routines.
                  </T>
                </p>
                <button
                  type="button"
                  onClick={() => void openSharedTab()}
                  className="bots-pill bg-bots-surface-elevated px-4 py-2 text-xs font-medium"
                >
                  <T>Open tab</T>
                </button>
              </>
            )}
          </div>
        )}
      </div>
    </div>
  );
}

export function BotBrowserSheet({
  open,
  environmentId,
  threadId,
  compact,
  onClose,
}: {
  readonly open: boolean;
  readonly environmentId: EnvironmentId | null;
  readonly threadId: ThreadId | null;
  readonly compact: boolean;
  readonly onClose: () => void;
}) {
  const gt = useGT();

  // oxlint-disable-next-line t3code/no-unreasoned-state-sync -- listens for Escape outside the streamed browser canvas to dismiss the sheet
  useEffect(() => {
    if (!open) return;
    const onKeyDown = (event: KeyboardEvent) => {
      if (event.key !== "Escape") return;
      const target = event.target as HTMLElement | null;
      if (target?.closest("[data-server-browser-surface]")) return;
      onClose();
    };
    window.addEventListener("keydown", onKeyDown);
    return () => window.removeEventListener("keydown", onKeyDown);
  }, [onClose, open]);

  if (!open || environmentId === null) return null;

  const threadRef: ScopedThreadRef = {
    environmentId,
    threadId: threadId ?? BOTS_SHARED_BROWSER_THREAD_ID,
  };

  if (compact) {
    return (
      <div
        role="dialog"
        aria-modal="true"
        aria-label={gt`Shared browser`}
        className="bots-screen-in fixed inset-0 z-50 flex flex-col bg-bots-bg pt-safe pb-safe"
      >
        <BotBrowserSession
          key={`${threadRef.environmentId}:${threadRef.threadId}`}
          threadRef={threadRef}
          compact
          onClose={onClose}
        />
      </div>
    );
  }

  return (
    <div
      role="dialog"
      aria-modal="true"
      aria-label={gt`Shared browser`}
      className="fixed inset-0 z-50 flex items-center justify-center p-4 lg:p-6"
    >
      <button
        type="button"
        aria-label={gt`Close browser`}
        onClick={onClose}
        className="bots-backdrop absolute inset-0"
      />
      <div className="bots-screen-in bots-browser-sheet relative z-10 flex h-full w-full max-w-6xl flex-col overflow-hidden rounded-3xl border border-bots-divider bg-bots-panel">
        <BotBrowserSession
          key={`${threadRef.environmentId}:${threadRef.threadId}`}
          threadRef={threadRef}
          compact={false}
          onClose={onClose}
        />
      </div>
    </div>
  );
}
