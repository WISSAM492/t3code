import { useAtomValue } from "@effect/atom-react";
import { squashAtomCommandFailure } from "@t3tools/client-runtime/state/runtime";
import type { ScheduledTask, ScheduledTaskUpsertInput } from "@t3tools/contracts";
import { Link } from "@tanstack/react-router";
import { T, useGT, useMessages, Var } from "gt-react";
import {
  ChevronLeftIcon,
  ChevronRightIcon,
  FileTextIcon,
  FolderIcon,
  PlusIcon,
  Trash2Icon,
} from "lucide-react";
import { useState } from "react";

import ChatMarkdown from "../components/ChatMarkdown";
import { toastManager } from "../components/ui/toast";
import { useClientSettings } from "../hooks/useSettings";
import { projectEnvironment } from "../state/projects";
import { useEnvironmentQuery } from "../state/query";
import { serverEnvironment } from "../state/server";
import { useAtomCommand } from "../state/use-atom-command";
import { scheduleLabel } from "../components/settings/scheduledTasksSettings.logic";

import { BotSwitch } from "./BotSwitch";
import { isThreadRunning, type BotListEntry } from "./botModel";
import { resolveBotDefaults } from "./botDefaults";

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
  const file = useEnvironmentQuery(
    openFile === null
      ? null
      : projectEnvironment.readFile({
          environmentId,
          input: { cwd: workspaceRoot, relativePath: openFile },
        }),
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

  if (openFile !== null) {
    return (
      <div className="flex flex-col">
        <PanelHeader
          title={openFile.split("/").at(-1) ?? openFile}
          onBack={() => setOpenFile(null)}
        />
        <div className="bots-group p-4" dir="auto">
          {file.data === null ? (
            <p className="text-sm text-bots-muted">{file.error ?? gt`Loading…`}</p>
          ) : /\.(md|markdown)$/i.test(openFile) ? (
            <ChatMarkdown
              text={file.data.contents}
              cwd={workspaceRoot}
              environmentId={environmentId}
            />
          ) : (
            <pre className="text-sm leading-relaxed whitespace-pre-wrap wrap-anywhere">
              {file.data.contents}
            </pre>
          )}
        </div>
      </div>
    );
  }

  return (
    <div className="flex flex-col">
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
      {thread !== null ? (
        <Link
          to="/$environmentId/$threadId"
          params={{ environmentId, threadId: thread.id }}
          className="bots-pill mt-4 flex h-10 items-center justify-center text-sm font-medium"
        >
          <T>Open the full thread with tool activity</T>
        </Link>
      ) : null}
    </div>
  );
}

const ROUTINE_TIME_PATTERN = /^([01]?\d|2[0-3]):([0-5]\d)$/;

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
  const settings = useAtomValue(serverEnvironment.settingsValueAtom(environmentId));
  const defaults = resolveBotDefaults(settings, entry.project.id);
  const setEnabled = useAtomCommand(
    serverEnvironment.setScheduledTaskEnabled,
    "bot routine toggle",
  );
  const deleteTask = useAtomCommand(serverEnvironment.deleteScheduledTask, "bot routine delete");
  const upsertTask = useAtomCommand(serverEnvironment.upsertScheduledTask, {
    label: "bot routine create",
    reportFailure: false,
  });
  const [adding, setAdding] = useState(false);
  const [title, setTitle] = useState("");
  const [prompt, setPrompt] = useState("");
  const [time, setTime] = useState("09:00");
  const tasks = (tasksQuery.data?.tasks ?? []).filter(
    (task) => task.projectId === entry.project.id,
  );
  const model = entry.thread?.modelSelection ?? defaults.modelSelection;
  const canCreate =
    title.trim() !== "" &&
    prompt.trim() !== "" &&
    ROUTINE_TIME_PATTERN.test(time) &&
    model !== null;

  const create = async () => {
    if (!canCreate || model === null) return;
    const input: ScheduledTaskUpsertInput = {
      title: title.trim(),
      prompt: prompt.trim(),
      enabled: true,
      schedule: { type: "fixed_time", timeOfDay: time },
      projectId: entry.project.id,
      // Runs continue the bot's current chat so their replies read like any other message.
      ...(entry.thread === null
        ? { threadMode: "new_thread" as const }
        : { threadId: entry.thread.id, threadMode: "continue" as const }),
      workspaceStrategy: { type: "root" },
      modelSelection: model,
      runtimeMode: entry.thread?.runtimeMode ?? defaults.runtimeMode,
      interactionMode: "default",
    };
    const result = await upsertTask({ environmentId, input });
    if (result._tag === "Failure") {
      reportFailure(gt`Could not create the routine`, squashAtomCommandFailure(result));
      return;
    }
    setAdding(false);
    setTitle("");
    setPrompt("");
  };

  const toggle = (task: ScheduledTask, enabled: boolean) =>
    void setEnabled({ environmentId, input: { id: task.id, enabled } });

  return (
    <div className="flex flex-col">
      <PanelHeader title={gt`Routines`} onBack={onBack} />
      <div className="bots-group">
        {tasks.map((task) => (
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
        ))}
        {tasks.length === 0 ? (
          <p className="px-4 py-5 text-sm text-bots-muted">
            {tasksQuery.error ??
              gt`No routines yet. A routine sends this bot a message on a schedule.`}
          </p>
        ) : null}
      </div>
      {adding ? (
        <div className="bots-group mt-4 flex flex-col gap-2 p-3">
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
          <label className="flex items-center gap-3 px-1 text-sm">
            <span className="flex-1">
              <T>Every day at</T>
            </span>
            <input
              type="time"
              value={time}
              onChange={(event) => setTime(event.target.value)}
              className="bots-field w-32"
              aria-label={gt`Time of day`}
            />
          </label>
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
  const { environmentId, workspaceRoot } = entry.project;
  const { skills, refresh, isPending } = useBotSkills(entry);
  const writeFile = useAtomCommand(projectEnvironment.writeFile, "bot skill create");
  const [adding, setAdding] = useState(false);
  const [name, setName] = useState("");
  const [description, setDescription] = useState("");
  const [body, setBody] = useState("");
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

  return (
    <div className="flex flex-col">
      <PanelHeader title={gt`Skills`} onBack={onBack} />
      <div className="bots-group">
        {skills.map((skill) => (
          <div key={skill} className="bots-row">
            <span className="min-w-0 flex-1 truncate font-mono text-sm">{skill}</span>
          </div>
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
