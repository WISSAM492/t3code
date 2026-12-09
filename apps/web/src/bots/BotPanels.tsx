import { useAtomValue } from "@effect/atom-react";
import { scopeThreadRef } from "@t3tools/client-runtime/environment";
import { squashAtomCommandFailure } from "@t3tools/client-runtime/state/runtime";
import {
  ThreadId,
  type EditorId,
  type ResolvedKeybindingsConfig,
  type ScheduledTask,
  type ScheduledTaskUpsertInput,
} from "@t3tools/contracts";
import {
  binaryPreviewKind,
  isWorkspaceAudioPreviewPath,
  isWorkspaceFontPreviewPath,
  isWorkspaceImagePreviewPath,
  isWorkspaceVideoPreviewPath,
  officePreviewKind,
} from "@t3tools/shared/filePreview";
import { Link } from "@tanstack/react-router";
import { T, useGT, useMessages, Var } from "gt-react";
import {
  AlertTriangleIcon,
  ChevronLeftIcon,
  ChevronRightIcon,
  FileTextIcon,
  FolderIcon,
  GlobeIcon,
  PlayIcon,
  PlusIcon,
  Trash2Icon,
} from "lucide-react";
import { lazy, Suspense, useState } from "react";

import { DraftId } from "~/composerDraftStore";
import { cn, newThreadId } from "~/lib/utils";

import ChatMarkdown from "../components/ChatMarkdown";
import { Spinner } from "../components/ui/spinner";
import { toastManager } from "../components/ui/toast";
import { useClientSettings } from "../hooks/useSettings";
import { projectEnvironment } from "../state/projects";
import { useEnvironmentQuery } from "../state/query";
import { serverEnvironment } from "../state/server";
import { threadEnvironment } from "../state/threads";
import { useAtomCommand } from "../state/use-atom-command";
import { useOrchestrationCommand } from "../state/use-orchestration-command";
import { scheduleLabel } from "../components/settings/scheduledTasksSettings.logic";

import { useBotBrowser } from "./BotBrowserContext";
import { BotSwitch } from "./BotSwitch";
import { isThreadRunning, type BotListEntry } from "./botModel";
import { resolveBotDefaults } from "./botDefaults";
import { BotsPullIndicator, useBotsPullToRefresh } from "./useBotsPullToRefresh";

const FilePreviewPanel = lazy(() => import("../components/files/FilePreviewPanel"));
const EMPTY_KEYBINDINGS: ResolvedKeybindingsConfig = [];
const EMPTY_EDITORS: ReadonlyArray<EditorId> = [];

function isNonTextLibraryFile(relativePath: string): boolean {
  return (
    /\.pdf$/i.test(relativePath) ||
    isWorkspaceImagePreviewPath(relativePath) ||
    isWorkspaceVideoPreviewPath(relativePath) ||
    isWorkspaceAudioPreviewPath(relativePath) ||
    isWorkspaceFontPreviewPath(relativePath) ||
    officePreviewKind({ name: relativePath }) !== null ||
    binaryPreviewKind({ name: relativePath }) !== null
  );
}

export function PanelHeader({
  title,
  onBack,
}: {
  readonly title: string;
  readonly onBack: () => void;
}) {
  const gt = useGT();
  return (
    <div className="flex items-center gap-2 pb-4">
      <button
        type="button"
        className="bots-glass bots-press flex size-10 items-center justify-center rounded-full"
        onClick={onBack}
        aria-label={gt`Back`}
      >
        <ChevronLeftIcon className="size-5" />
      </button>
      <h2 className="text-lg font-semibold">{title}</h2>
    </div>
  );
}

function reportFailure(title: string, error: unknown) {
  toastManager.add({ type: "error", title, description: String(error) });
}

/** The bot's folder: browse it, read its notes, add one. */
export function BotLibraryPanel({
  entry,
  onBack,
}: {
  readonly entry: BotListEntry;
  readonly onBack: () => void;
}) {
  const gt = useGT();
  const resolve = useMessages();
  const { environmentId, workspaceRoot } = entry.project;
  const [directory, setDirectory] = useState("");
  const [openFile, setOpenFile] = useState<string | null>(null);
  const [editingDraft, setEditingDraft] = useState<string | null>(null);
  const [savingEdit, setSavingEdit] = useState(false);
  const [fileMutationVersion, setFileMutationVersion] = useState(0);
  const [adding, setAdding] = useState(false);
  const [noteName, setNoteName] = useState("");
  const [noteText, setNoteText] = useState("");
  const listing = useEnvironmentQuery(
    projectEnvironment.listEntries({
      environmentId,
      input: { cwd: workspaceRoot, directoryPath: directory },
    }),
    resolve,
  );
  const pullRef = useBotsPullToRefresh(() => listing.refresh());
  const canEditOpenFile = openFile !== null && !isNonTextLibraryFile(openFile);
  const file = useEnvironmentQuery(
    canEditOpenFile
      ? projectEnvironment.readFile({
          environmentId,
          input: { cwd: workspaceRoot, relativePath: openFile },
        })
      : null,
    resolve,
  );
  const writeFile = useAtomCommand(projectEnvironment.writeFile, "bot library note");
  const entries = (listing.data?.entries ?? []).toSorted(
    (left, right) =>
      Number(right.kind === "directory") - Number(left.kind === "directory") ||
      left.path.localeCompare(right.path),
  );
  const parent = directory.includes("/") ? directory.slice(0, directory.lastIndexOf("/")) : "";

  const saveNote = async () => {
    const name = noteName.trim().replace(/[\\/]/g, "-");
    if (name === "") return;
    const fileName = /\.[a-z0-9]{1,5}$/i.test(name) ? name : `${name}.md`;
    const relativePath = directory === "" ? fileName : `${directory}/${fileName}`;
    const result = await writeFile({
      environmentId,
      input: { cwd: workspaceRoot, relativePath, contents: noteText },
    });
    if (result._tag === "Failure") {
      reportFailure(gt`Could not save the note`, squashAtomCommandFailure(result));
      return;
    }
    setAdding(false);
    setNoteName("");
    setNoteText("");
    listing.refresh();
  };

  const saveEdit = async () => {
    if (openFile === null || editingDraft === null || savingEdit) return;
    setSavingEdit(true);
    const result = await writeFile({
      environmentId,
      input: { cwd: workspaceRoot, relativePath: openFile, contents: editingDraft },
    });
    setSavingEdit(false);
    if (result._tag === "Failure") {
      reportFailure(gt`Could not save the file`, squashAtomCommandFailure(result));
      return;
    }
    setEditingDraft(null);
    setFileMutationVersion((version) => version + 1);
    file.refresh();
  };

  if (openFile !== null) {
    const previewThreadRef = scopeThreadRef(
      environmentId,
      entry.thread?.id ?? ThreadId.make(`bot-library:${entry.project.id}`),
    );
    const previewDraftTarget =
      entry.thread !== null ? previewThreadRef : DraftId.make(`bot-library:${entry.project.id}`);
    return (
      <div className="flex flex-col">
        <PanelHeader
          title={openFile.split("/").at(-1) ?? openFile}
          onBack={() => {
            setEditingDraft(null);
            setOpenFile(null);
          }}
        />
        {editingDraft !== null ? (
          <div className="bots-group flex flex-col gap-2.5 p-3">
            <textarea
              value={editingDraft}
              onChange={(event) => setEditingDraft(event.target.value)}
              rows={14}
              dir="auto"
              aria-label={gt`File contents`}
              className="bots-field resize-y font-mono text-sm leading-relaxed"
            />
            <div className="flex justify-end gap-2">
              <button
                type="button"
                className="bots-pill h-9 px-4 text-sm"
                disabled={savingEdit}
                onClick={() => setEditingDraft(null)}
              >
                <T>Cancel</T>
              </button>
              <button
                type="button"
                className="bg-bot-fill text-bot-on-fill disabled:opacity-35 h-9 rounded-full px-4 text-sm font-semibold"
                disabled={savingEdit}
                onClick={() => void saveEdit()}
              >
                <T>Save</T>
              </button>
            </div>
          </div>
        ) : (
          <>
            <div className="bots-group h-[min(68vh,560px)] overflow-hidden [&_aside]:hidden">
              <Suspense
                fallback={
                  <div className="flex h-full items-center justify-center p-6">
                    <Spinner className="size-4" />
                  </div>
                }
              >
                <FilePreviewPanel
                  environmentId={environmentId}
                  cwd={workspaceRoot}
                  projectName={entry.project.title}
                  projectId={entry.project.id}
                  relativePath={openFile}
                  threadRef={previewThreadRef}
                  composerDraftTarget={previewDraftTarget}
                  keybindings={EMPTY_KEYBINDINGS}
                  availableEditors={EMPTY_EDITORS}
                  openInShortcutEnabled={false}
                  revealLine={null}
                  revealRequestId={0}
                  onOpenFile={(nextPath) => {
                    setEditingDraft(null);
                    setOpenFile(nextPath);
                  }}
                  onNavigateFolder={(nextPath) => {
                    setEditingDraft(null);
                    setOpenFile(null);
                    setDirectory(nextPath);
                  }}
                  folderTrail={undefined}
                  onPendingChange={() => {}}
                  selectedFilePending={false}
                  workspaceMutationId={
                    fileMutationVersion === 0 ? null : String(fileMutationVersion)
                  }
                />
              </Suspense>
            </div>
            {canEditOpenFile &&
            file.data !== null &&
            !file.data.truncated &&
            !file.data.readOnly ? (
              <button
                type="button"
                disabled={file.isPending}
                className="bots-pill mt-4 flex h-10 items-center justify-center text-sm font-medium disabled:opacity-40"
                onClick={() => setEditingDraft(file.data?.contents ?? "")}
              >
                <T>Edit file</T>
              </button>
            ) : null}
          </>
        )}
      </div>
    );
  }

  return (
    <div ref={pullRef} className="relative flex flex-col">
      <BotsPullIndicator />
      <PanelHeader title={gt`Library`} onBack={onBack} />
      <p className="px-1 pb-3 text-xs break-all text-bots-muted">
        {directory === "" ? workspaceRoot : `${workspaceRoot}/${directory}`}
      </p>
      <div className="bots-group">
        {directory !== "" ? (
          <button type="button" className="bots-row" onClick={() => setDirectory(parent)}>
            <span
              data-bots-row-icon=""
              className="flex size-6 items-center justify-center text-bots-muted"
            >
              <ChevronLeftIcon className="size-5" />
            </span>
            <span className="text-base">..</span>
          </button>
        ) : null}
        {entries.map((item) => {
          const name = item.path.split("/").at(-1) ?? item.path;
          return (
            <button
              key={item.path}
              type="button"
              className="bots-row"
              onClick={() =>
                item.kind === "directory" ? setDirectory(item.path) : setOpenFile(item.path)
              }
            >
              <span data-bots-row-icon="" className="flex size-6 items-center justify-center">
                {item.kind === "directory" ? (
                  <FolderIcon className="text-bot-accent size-5" />
                ) : (
                  <FileTextIcon className="size-5 text-bots-muted" />
                )}
              </span>
              <span className="min-w-0 flex-1 truncate text-base" dir="auto">
                {name}
              </span>
              {item.kind === "directory" ? (
                <ChevronRightIcon className="size-4 text-bots-faint" />
              ) : null}
            </button>
          );
        })}
        {entries.length === 0 ? (
          <p className="px-4 py-5 text-sm text-bots-muted">
            {listing.error ?? (listing.isPending ? gt`Loading…` : gt`This folder is empty.`)}
          </p>
        ) : null}
      </div>
      {adding ? (
        <div className="bots-group mt-4 flex flex-col gap-2 p-3">
          <input
            value={noteName}
            onChange={(event) => setNoteName(event.target.value)}
            placeholder={gt`notes.md`}
            aria-label={gt`File name`}
            className="bots-field"
            dir="auto"
          />
          <textarea
            value={noteText}
            onChange={(event) => setNoteText(event.target.value)}
            rows={6}
            dir="auto"
            aria-label={gt`Note`}
            placeholder={gt`What should the bot know?`}
            className="bots-field resize-y"
          />
          <div className="flex justify-end gap-2">
            <button
              type="button"
              className="bots-pill h-9 px-4 text-sm"
              onClick={() => setAdding(false)}
            >
              <T>Cancel</T>
            </button>
            <button
              type="button"
              className="bg-bot-fill text-bot-on-fill disabled:opacity-35 h-9 rounded-full px-4 text-sm font-semibold"
              onClick={() => void saveNote()}
              disabled={noteName.trim() === ""}
            >
              <T>Save</T>
            </button>
          </div>
        </div>
      ) : (
        <button
          type="button"
          className="bots-pill mt-4 flex h-10 items-center justify-center gap-2 text-sm font-medium"
          onClick={() => setAdding(true)}
        >
          <PlusIcon className="size-4" />
          <T>Add a note</T>
        </button>
      )}
    </div>
  );
}

/** Where the bot runs and what it is doing right now. */
export function BotComputerPanel({
  entry,
  onBack,
}: {
  readonly entry: BotListEntry;
  readonly onBack: () => void;
}) {
  const gt = useGT();
  const { openBrowser } = useBotBrowser();
  const { environmentId } = entry.project;
  const settings = useAtomValue(serverEnvironment.settingsValueAtom(environmentId));
  const defaults = resolveBotDefaults(settings, entry.project.id);
  const thread = entry.thread;
  const model = thread?.modelSelection ?? defaults.modelSelection;
  const running = isThreadRunning(thread);
  const rows: ReadonlyArray<readonly [string, string]> = [
    [gt`Status`, running ? gt`Running` : gt`Idle`],
    [gt`Provider`, model?.instanceId ?? gt`Not chosen`],
    [gt`Model`, model?.model ?? gt`Not chosen`],
    [gt`Permissions`, thread?.runtimeMode ?? defaults.runtimeMode],
  ];
  return (
    <div className="flex flex-col">
      <PanelHeader title={gt`Computer`} onBack={onBack} />
      <div className="bots-group">
        {rows.map(([label, value]) => (
          <div key={label} className="bots-row">
            <span className="flex-1 text-base">{label}</span>
            <span className="truncate text-base text-bots-muted">{value}</span>
          </div>
        ))}
      </div>
      <p className="px-1 pt-4 pb-1 text-sm text-bots-muted">
        <T>Folder</T>
      </p>
      <p className="bots-group px-4 py-3 text-sm break-all">{entry.project.workspaceRoot}</p>
      <button
        type="button"
        onClick={openBrowser}
        className="bots-pill mt-4 flex h-10 items-center justify-center gap-2 text-sm font-medium"
      >
        <GlobeIcon className="size-4 text-bots-muted" />
        <T>Open shared browser</T>
      </button>
      {thread !== null ? (
        <Link
          to="/$environmentId/$threadId"
          params={{ environmentId, threadId: thread.id }}
          className="bots-pill mt-2.5 flex h-10 items-center justify-center text-sm font-medium"
        >
          <T>Open the full thread with tool activity</T>
        </Link>
      ) : null}
    </div>
  );
}

const ROUTINE_TIME_PATTERN = /^([01]?\d|2[0-3]):([0-5]\d)$/;
const HOUR_MS = 60 * 60 * 1000;
type RoutineCadence = "hourly" | "daily" | "weekly";

/** Scheduled tasks bound to this bot. Each run lands in the bot's chat. */
export function BotRoutinesPanel({
  entry,
  onBack,
}: {
  readonly entry: BotListEntry;
  readonly onBack: () => void;
}) {
  const gt = useGT();
  const resolve = useMessages();
  const { environmentId } = entry.project;
  const timestampFormat = useClientSettings((settings) => settings.timestampFormat);
  const tasksQuery = useEnvironmentQuery(
    serverEnvironment.scheduledTasksLive({ environmentId, input: {} }),
    resolve,
  );
  const pullRef = useBotsPullToRefresh(() => tasksQuery.refresh());
  const settings = useAtomValue(serverEnvironment.settingsValueAtom(environmentId));
  const defaults = resolveBotDefaults(settings, entry.project.id);
  const setEnabled = useAtomCommand(
    serverEnvironment.setScheduledTaskEnabled,
    "bot routine toggle",
  );
  const canRunTaskNow = useAtomValue(
    serverEnvironment.runScheduledTaskNow.permissionAtom(environmentId),
  );
  const runTaskNow = useAtomCommand(serverEnvironment.runScheduledTaskNow, {
    label: "bot routine run now",
    reportFailure: false,
  });
  const deleteTask = useAtomCommand(serverEnvironment.deleteScheduledTask, "bot routine delete");
  const upsertTask = useAtomCommand(serverEnvironment.upsertScheduledTask, {
    label: "bot routine create",
    reportFailure: false,
  });
  const createThread = useOrchestrationCommand(threadEnvironment.create, {
    label: "bot routine thread",
    reportFailure: false,
  });
  const [runningTaskId, setRunningTaskId] = useState<string | null>(null);
  const [creating, setCreating] = useState(false);
  const [adding, setAdding] = useState(false);
  const [title, setTitle] = useState("");
  const [prompt, setPrompt] = useState("");
  const [cadence, setCadence] = useState<RoutineCadence>("daily");
  const [time, setTime] = useState("09:00");
  const [weekdays, setWeekdays] = useState<ReadonlyArray<number>>([1]);
  const tasks = (tasksQuery.data?.tasks ?? []).filter(
    (task) => task.projectId === entry.project.id,
  );
  const model = entry.thread?.modelSelection ?? defaults.modelSelection;
  const effectiveRuntimeMode = entry.thread?.runtimeMode ?? defaults.runtimeMode;
  const needsApprovalWarning =
    effectiveRuntimeMode !== "full-access" && effectiveRuntimeMode !== "auto";
  const scheduleValid =
    cadence === "hourly" ||
    (ROUTINE_TIME_PATTERN.test(time) && (cadence === "daily" || weekdays.length > 0));
  const canCreate =
    !creating && title.trim() !== "" && prompt.trim() !== "" && scheduleValid && model !== null;

  const weekdayOptions: ReadonlyArray<readonly [number, string]> = [
    [0, gt`Sun`],
    [1, gt`Mon`],
    [2, gt`Tue`],
    [3, gt`Wed`],
    [4, gt`Thu`],
    [5, gt`Fri`],
    [6, gt`Sat`],
  ];

  const toggleWeekday = (day: number) =>
    setWeekdays((current) =>
      current.includes(day) ? current.filter((value) => value !== day) : [...current, day],
    );

  const runNow = async (task: ScheduledTask) => {
    if (runningTaskId !== null) return;
    setRunningTaskId(task.id);
    const result = await runTaskNow({ environmentId, input: { id: task.id } });
    setRunningTaskId(null);
    if (result._tag === "Failure") {
      reportFailure(gt`Could not run the routine`, squashAtomCommandFailure(result));
      return;
    }
    toastManager.add({ type: "success", title: gt`Started ${{ title: task.title }}` });
  };

  const create = async () => {
    if (!canCreate || model === null) return;
    setCreating(true);
    let targetThreadId = entry.thread?.id ?? null;
    if (targetThreadId === null) {
      const nextThreadId = newThreadId();
      const createdThread = await createThread({
        environmentId,
        input: {
          threadId: nextThreadId,
          projectId: entry.project.id,
          title: entry.project.title,
          modelSelection: model,
          runtimeMode: effectiveRuntimeMode,
          interactionMode: "default",
          branch: null,
          worktreePath: null,
        },
      });
      if (createdThread._tag === "Failure") {
        setCreating(false);
        reportFailure(gt`Could not create the routine`, squashAtomCommandFailure(createdThread));
        return;
      }
      targetThreadId = nextThreadId;
    }
    const schedule: ScheduledTaskUpsertInput["schedule"] =
      cadence === "hourly"
        ? { type: "interval", everyMs: HOUR_MS }
        : cadence === "weekly"
          ? {
              type: "fixed_time",
              timeOfDay: time,
              weekdays: [...weekdays].toSorted((left, right) => left - right),
            }
          : { type: "fixed_time", timeOfDay: time };
    const input: ScheduledTaskUpsertInput = {
      title: title.trim(),
      prompt: prompt.trim(),
      enabled: true,
      schedule,
      projectId: entry.project.id,
      // Runs stay bound to the bot's canonical chat so replies never spawn disposable threads.
      threadId: targetThreadId,
      threadMode: "continue",
      workspaceStrategy: { type: "root" },
      modelSelection: model,
      runtimeMode: effectiveRuntimeMode,
      interactionMode: "default",
    };
    const result = await upsertTask({ environmentId, input });
    setCreating(false);
    if (result._tag === "Failure") {
      reportFailure(gt`Could not create the routine`, squashAtomCommandFailure(result));
      return;
    }
    setAdding(false);
    setTitle("");
    setPrompt("");
    setCadence("daily");
    setWeekdays([1]);
  };

  const toggle = (task: ScheduledTask, enabled: boolean) =>
    void setEnabled({ environmentId, input: { id: task.id, enabled } });

  return (
    <div ref={pullRef} className="relative flex flex-col">
      <BotsPullIndicator />
      <PanelHeader title={gt`Routines`} onBack={onBack} />
      {needsApprovalWarning ? (
        <div className="bots-group mb-3 flex items-start gap-2.5 px-3.5 py-3 text-xs leading-relaxed text-bots-muted">
          <AlertTriangleIcon className="mt-0.5 size-4 shrink-0 text-warning" />
          <p>
            <T>
              Background routines may pause waiting for approval in this permission mode. Switch
              this thread or environment to Auto or Full access mode for unattended runs.
            </T>
          </p>
        </div>
      ) : null}
      <div className="bots-group">
        {tasks.map((task) => {
          const isRunning = runningTaskId === task.id;
          return (
            <div key={task.id} className="bots-row py-2.5">
              <span className="flex min-w-0 flex-1 flex-col">
                <span className="truncate text-base" dir="auto">
                  {task.title}
                </span>
                <span className="truncate text-xs text-bots-muted">
                  {scheduleLabel(
                    task.schedule,
                    timestampFormat,
                    tasksQuery.data?.timeZone,
                    task.nextRunAt,
                    resolve,
                  )}
                </span>
              </span>
              {canRunTaskNow && task.schedule.type !== "webhook" ? (
                <button
                  type="button"
                  className="bots-pill flex size-8 items-center justify-center text-bots-muted disabled:opacity-40"
                  aria-label={gt`Run ${{ title: task.title }} now`}
                  disabled={runningTaskId !== null}
                  onClick={() => void runNow(task)}
                >
                  {isRunning ? <Spinner className="size-3.5" /> : <PlayIcon className="size-3.5" />}
                </button>
              ) : null}
              <BotSwitch
                checked={task.enabled}
                onCheckedChange={(enabled) => toggle(task, enabled)}
              />
              <button
                type="button"
                className="bots-pill flex size-8 items-center justify-center"
                aria-label={gt`Delete ${{ title: task.title }}`}
                onClick={() => void deleteTask({ environmentId, input: { id: task.id } })}
              >
                <Trash2Icon className="size-4 text-bots-muted" />
              </button>
            </div>
          );
        })}
        {tasks.length === 0 ? (
          <p className="px-4 py-5 text-sm text-bots-muted">
            {tasksQuery.error ??
              gt`No routines yet. A routine sends this bot a message on a schedule.`}
          </p>
        ) : null}
      </div>
      {adding ? (
        <div className="bots-group mt-4 flex flex-col gap-2.5 p-3">
          <input
            value={title}
            onChange={(event) => setTitle(event.target.value)}
            placeholder={gt`Morning briefing`}
            aria-label={gt`Routine name`}
            className="bots-field"
            dir="auto"
          />
          <textarea
            value={prompt}
            onChange={(event) => setPrompt(event.target.value)}
            rows={4}
            dir="auto"
            placeholder={gt`What should the bot do each time?`}
            aria-label={gt`Routine message`}
            className="bots-field resize-y"
          />
          <div className="flex gap-1 rounded-full bg-bots-bg p-1">
            {(
              [
                ["hourly", gt`Hourly`],
                ["daily", gt`Daily`],
                ["weekly", gt`Weekly`],
              ] as const
            ).map(([option, label]) => (
              <button
                key={option}
                type="button"
                className={cn(
                  "flex-1 rounded-full px-3 py-1.5 text-xs font-medium transition-colors",
                  cadence === option
                    ? "bg-bots-surface-elevated text-bots-text"
                    : "text-bots-muted",
                )}
                onClick={() => setCadence(option)}
              >
                {label}
              </button>
            ))}
          </div>
          {cadence !== "hourly" ? (
            <label className="flex items-center gap-3 px-1 text-sm">
              <span className="flex-1">
                {cadence === "weekly" ? <T>At</T> : <T>Every day at</T>}
              </span>
              <input
                type="time"
                value={time}
                onChange={(event) => setTime(event.target.value)}
                className="bots-field w-32"
                aria-label={gt`Time of day`}
              />
            </label>
          ) : null}
          {cadence === "weekly" ? (
            <div className="flex flex-wrap gap-1.5 px-0.5">
              {weekdayOptions.map(([day, label]) => {
                const selected = weekdays.includes(day);
                return (
                  <button
                    key={day}
                    type="button"
                    aria-pressed={selected}
                    className={cn(
                      "bots-press rounded-full px-2.5 py-1 text-xs font-medium transition-colors",
                      selected
                        ? "bg-bot-fill text-bot-on-fill"
                        : "bg-bots-surface-elevated text-bots-muted",
                    )}
                    onClick={() => toggleWeekday(day)}
                  >
                    {label}
                  </button>
                );
              })}
            </div>
          ) : null}
          {model === null ? (
            <p className="px-1 text-xs text-bots-muted">
              <T>Choose a model for this bot first.</T>
            </p>
          ) : null}
          <div className="flex justify-end gap-2">
            <button
              type="button"
              className="bots-pill h-9 px-4 text-sm"
              onClick={() => setAdding(false)}
            >
              <T>Cancel</T>
            </button>
            <button
              type="button"
              className="bg-bot-fill text-bot-on-fill disabled:opacity-35 h-9 rounded-full px-4 text-sm font-semibold"
              onClick={() => void create()}
              disabled={!canCreate}
            >
              <T>Create</T>
            </button>
          </div>
        </div>
      ) : (
        <button
          type="button"
          className="bots-pill mt-4 flex h-10 items-center justify-center gap-2 text-sm font-medium"
          onClick={() => setAdding(true)}
        >
          <PlusIcon className="size-4" />
          <T>New routine</T>
        </button>
      )}
      <Link
        to="/settings/scheduled-tasks"
        search={{ environmentId }}
        className="px-1 pt-4 text-center text-xs text-bots-muted hover:underline"
      >
        <T>Other schedules, webhooks and run history live in Settings.</T>
      </Link>
    </div>
  );
}

export function useBotRoutineCount(entry: BotListEntry): number {
  const resolve = useMessages();
  const tasksQuery = useEnvironmentQuery(
    serverEnvironment.scheduledTasksLive({ environmentId: entry.project.environmentId, input: {} }),
    resolve,
  );
  return (tasksQuery.data?.tasks ?? []).filter(
    (task) => task.projectId === entry.project.id && task.enabled,
  ).length;
}

const BOT_SKILLS_DIRECTORY = ".agents/skills";

export function useBotSkills(entry: BotListEntry) {
  const resolve = useMessages();
  const listing = useEnvironmentQuery(
    projectEnvironment.listEntries({
      environmentId: entry.project.environmentId,
      input: { cwd: entry.project.workspaceRoot, directoryPath: BOT_SKILLS_DIRECTORY },
    }),
    resolve,
  );
  const skills = (listing.data?.entries ?? [])
    .filter((item) => item.kind === "directory")
    .map((item) => item.path.split("/").at(-1) ?? item.path)
    .toSorted();
  return { skills, refresh: listing.refresh, isPending: listing.isPending };
}

const SKILL_NAME_PATTERN = /^[a-z0-9]+(?:-[a-z0-9]+)*$/;

/** Skills in the bot's `.agents/skills`, which every provider that reads skills picks up. */
export function BotSkillsPanel({
  entry,
  onBack,
}: {
  readonly entry: BotListEntry;
  readonly onBack: () => void;
}) {
  const gt = useGT();
  const resolve = useMessages();
  const { environmentId, workspaceRoot } = entry.project;
  const { skills, refresh, isPending } = useBotSkills(entry);
  const pullRef = useBotsPullToRefresh(refresh);
  const writeFile = useAtomCommand(projectEnvironment.writeFile, "bot skill save");
  const [selectedSkill, setSelectedSkill] = useState<string | null>(null);
  const [editingDraft, setEditingDraft] = useState<string | null>(null);
  const [savingEdit, setSavingEdit] = useState(false);
  const [adding, setAdding] = useState(false);
  const [name, setName] = useState("");
  const [description, setDescription] = useState("");
  const [body, setBody] = useState("");
  const selectedSkillPath =
    selectedSkill === null ? null : `${BOT_SKILLS_DIRECTORY}/${selectedSkill}/SKILL.md`;
  const skillFile = useEnvironmentQuery(
    selectedSkillPath === null
      ? null
      : projectEnvironment.readFile({
          environmentId,
          input: { cwd: workspaceRoot, relativePath: selectedSkillPath },
        }),
    resolve,
  );
  const slug = name.trim().toLowerCase().replace(/\s+/g, "-");
  const canCreate = SKILL_NAME_PATTERN.test(slug) && description.trim() !== "";

  const create = async () => {
    if (!canCreate) return;
    const contents = `---\nname: ${slug}\ndescription: ${description.trim().replace(/\n/g, " ")}\n---\n\n${body.trim()}\n`;
    const result = await writeFile({
      environmentId,
      input: {
        cwd: workspaceRoot,
        relativePath: `${BOT_SKILLS_DIRECTORY}/${slug}/SKILL.md`,
        contents,
      },
    });
    if (result._tag === "Failure") {
      reportFailure(gt`Could not create the skill`, squashAtomCommandFailure(result));
      return;
    }
    setAdding(false);
    setName("");
    setDescription("");
    setBody("");
    refresh();
  };

  const saveEdit = async () => {
    if (selectedSkillPath === null || editingDraft === null || savingEdit) return;
    setSavingEdit(true);
    const result = await writeFile({
      environmentId,
      input: { cwd: workspaceRoot, relativePath: selectedSkillPath, contents: editingDraft },
    });
    setSavingEdit(false);
    if (result._tag === "Failure") {
      reportFailure(gt`Could not save the skill`, squashAtomCommandFailure(result));
      return;
    }
    setEditingDraft(null);
    skillFile.refresh();
  };

  if (selectedSkill !== null) {
    return (
      <div className="flex flex-col">
        <PanelHeader
          title={selectedSkill}
          onBack={() => {
            setSelectedSkill(null);
            setEditingDraft(null);
          }}
        />
        {editingDraft !== null ? (
          <div className="bots-group flex flex-col gap-2.5 p-3">
            <textarea
              value={editingDraft}
              onChange={(event) => setEditingDraft(event.target.value)}
              rows={14}
              dir="auto"
              aria-label={gt`Skill contents`}
              className="bots-field resize-y font-mono text-sm leading-relaxed"
            />
            <div className="flex justify-end gap-2">
              <button
                type="button"
                className="bots-pill h-9 px-4 text-sm"
                disabled={savingEdit}
                onClick={() => setEditingDraft(null)}
              >
                <T>Cancel</T>
              </button>
              <button
                type="button"
                className="bg-bot-fill text-bot-on-fill disabled:opacity-35 h-9 rounded-full px-4 text-sm font-semibold"
                disabled={savingEdit}
                onClick={() => void saveEdit()}
              >
                <T>Save</T>
              </button>
            </div>
          </div>
        ) : (
          <>
            <div className="bots-group p-4" dir="auto">
              {skillFile.data === null ? (
                <p className="text-sm text-bots-muted">{skillFile.error ?? gt`Loading…`}</p>
              ) : (
                <ChatMarkdown
                  text={skillFile.data.contents}
                  cwd={workspaceRoot}
                  environmentId={environmentId}
                />
              )}
            </div>
            {skillFile.data !== null && !skillFile.data.truncated && !skillFile.data.readOnly ? (
              <button
                type="button"
                disabled={skillFile.isPending}
                className="bots-pill mt-4 flex h-10 items-center justify-center text-sm font-medium disabled:opacity-40"
                onClick={() => setEditingDraft(skillFile.data?.contents ?? "")}
              >
                <T>Edit SKILL.md</T>
              </button>
            ) : null}
          </>
        )}
      </div>
    );
  }

  return (
    <div ref={pullRef} className="relative flex flex-col">
      <BotsPullIndicator />
      <PanelHeader title={gt`Skills`} onBack={onBack} />
      <div className="bots-group">
        {skills.map((skill) => (
          <button
            key={skill}
            type="button"
            className="bots-row"
            onClick={() => {
              setEditingDraft(null);
              setSelectedSkill(skill);
            }}
          >
            <span className="min-w-0 flex-1 truncate text-left font-mono text-sm">{skill}</span>
            <ChevronRightIcon className="size-4 shrink-0 text-bots-faint" />
          </button>
        ))}
        {skills.length === 0 ? (
          <p className="px-4 py-5 text-sm text-bots-muted">
            {isPending ? gt`Loading…` : gt`No skills yet.`}
          </p>
        ) : null}
      </div>
      <p className="px-1 pt-2 text-xs text-bots-muted">
        <T>
          Skills live in <Var>{BOT_SKILLS_DIRECTORY}</Var> inside the bot's folder.
        </T>
      </p>
      {adding ? (
        <div className="bots-group mt-4 flex flex-col gap-2 p-3">
          <input
            value={name}
            onChange={(event) => setName(event.target.value)}
            placeholder={gt`lab-report`}
            aria-label={gt`Skill name`}
            className="bots-field font-mono"
          />
          <input
            value={description}
            onChange={(event) => setDescription(event.target.value)}
            placeholder={gt`When the bot should use it`}
            aria-label={gt`Skill description`}
            className="bots-field"
            dir="auto"
          />
          <textarea
            value={body}
            onChange={(event) => setBody(event.target.value)}
            rows={6}
            dir="auto"
            placeholder={gt`Steps, templates and rules`}
            aria-label={gt`Skill instructions`}
            className="bots-field resize-y"
          />
          <div className="flex justify-end gap-2">
            <button
              type="button"
              className="bots-pill h-9 px-4 text-sm"
              onClick={() => setAdding(false)}
            >
              <T>Cancel</T>
            </button>
            <button
              type="button"
              className="bg-bot-fill text-bot-on-fill disabled:opacity-35 h-9 rounded-full px-4 text-sm font-semibold"
              onClick={() => void create()}
              disabled={!canCreate}
            >
              <T>Create</T>
            </button>
          </div>
        </div>
      ) : (
        <button
          type="button"
          className="bots-pill mt-4 flex h-10 items-center justify-center gap-2 text-sm font-medium"
          onClick={() => setAdding(true)}
        >
          <PlusIcon className="size-4" />
          <T>New skill</T>
        </button>
      )}
    </div>
  );
}
