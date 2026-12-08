import { useAtomValue } from "@effect/atom-react";
import { squashAtomCommandFailure } from "@t3tools/client-runtime/state/runtime";
import type { ProjectBot } from "@t3tools/contracts";
import { useNavigate } from "@tanstack/react-router";
import { T, useGT, Var } from "gt-react";
import {
  BookOpenIcon,
  ChevronRightIcon,
  ClockIcon,
  GlobeIcon,
  LibraryIcon,
  MonitorIcon,
  Trash2Icon,
  XIcon,
} from "lucide-react";
import { useState } from "react";
import { createPortal } from "react-dom";

import { requestConfirmDialog } from "../confirmDialog";
import { toastManager } from "../components/ui/toast";
import { projectEnvironment } from "../state/projects";
import { serverEnvironment } from "../state/server";
import { useOrchestrationCommand } from "../state/use-orchestration-command";

import { BotAvatar, MainBotBadge } from "./BotAvatar";
import { useBotBrowser } from "./BotBrowserContext";
import { BotEditor, type BotDraft } from "./BotEditor";
import { BotSwitch } from "./BotSwitch";
import {
  BotComputerPanel,
  BotLibraryPanel,
  BotRoutinesPanel,
  BotSkillsPanel,
  PanelHeader,
  useBotRoutineCount,
  useBotSkills,
} from "./BotPanels";
import { isThreadRunning, type BotListEntry } from "./botModel";
import { resolveBotDefaults } from "./botDefaults";
import { useBotList } from "./useBots";

type View = "home" | "edit" | "library" | "computer" | "routines" | "skills";

function Row({
  icon,
  label,
  value,
  onClick,
}: {
  readonly icon: React.ReactNode;
  readonly label: string;
  readonly value?: string | undefined;
  readonly onClick: () => void;
}) {
  return (
    <button type="button" className="bots-row" onClick={onClick}>
      <span
        data-bots-row-icon=""
        className="flex size-6 items-center justify-center text-bots-muted"
      >
        {icon}
      </span>
      <span className="flex-1 text-base">{label}</span>
      {value !== undefined && value !== "" ? (
        <span className="max-w-1/2 truncate text-base text-bots-muted">{value}</span>
      ) : null}
      <ChevronRightIcon className="size-4 shrink-0 text-bots-faint" />
    </button>
  );
}

/** Saving a bot as main takes the badge from every other bot, since only one leads the list. */
export function useSaveBot() {
  const updateProject = useOrchestrationCommand(projectEnvironment.update, {
    label: "bot update",
    reportFailure: false,
  });
  const entries = useBotList();
  return async (entry: BotListEntry, bot: ProjectBot, extra: Partial<BotDraft> = {}) => {
    const { environmentId, id: projectId } = entry.project;
    const result = await updateProject({
      environmentId,
      input: {
        projectId,
        bot,
        ...(extra.name === undefined || extra.name === entry.project.title
          ? {}
          : { title: extra.name }),
        ...(extra.modelSelection == null ? {} : { defaultModelSelection: extra.modelSelection }),
      },
    });
    if (result._tag === "Failure") return squashAtomCommandFailure(result);
    if (bot.isMain === true) {
      for (const other of entries) {
        if (other.project.bot.isMain !== true) continue;
        if (other.project.environmentId === environmentId && other.project.id === projectId)
          continue;
        await updateProject({
          environmentId: other.project.environmentId,
          input: { projectId: other.project.id, bot: { ...other.project.bot, isMain: false } },
        });
      }
    }
    return null;
  };
}

export function BotProfile({
  entry,
  onClose,
  closeSlot,
}: {
  readonly entry: BotListEntry;
  readonly onClose: () => void;
  /** Phone sheet: the close button lives here, outside the card that folds away. */
  readonly closeSlot?: HTMLElement | null;
}) {
  const gt = useGT();
  const navigate = useNavigate();
  const { openBrowser } = useBotBrowser();
  const [nav, setNav] = useState<{
    readonly view: View;
    readonly direction: "initial" | "forward" | "back";
  }>({ view: "home", direction: "initial" });
  const [busy, setBusy] = useState(false);
  const { project } = entry;
  const saveBot = useSaveBot();
  const deleteProject = useOrchestrationCommand(projectEnvironment.delete, {
    label: "bot delete",
    reportFailure: false,
  });
  const routineCount = useBotRoutineCount(entry);
  const { skills } = useBotSkills(entry);
  const settings = useAtomValue(serverEnvironment.settingsValueAtom(project.environmentId));
  const defaults = resolveBotDefaults(settings, project.id);
  const view = nav.view;
  const openView = (next: View) => setNav({ view: next, direction: "forward" });
  const back = () => setNav({ view: "home", direction: "back" });

  const fail = (title: string, error: unknown) =>
    toastManager.add({ type: "error", title, description: String(error) });

  const setNotifications = async (enabled: boolean) => {
    const error = await saveBot(entry, { ...project.bot, notifications: enabled });
    if (error !== null) fail(gt`Could not update notifications`, error);
  };

  const remove = async () => {
    const confirmed = await requestConfirmDialog(
      gt`Delete ${{ name: project.title }}? Its conversations are deleted too. The files in its folder stay on disk.`,
      { variant: "destructive" },
    );
    if (confirmed !== true) return;
    const result = await deleteProject({
      environmentId: project.environmentId,
      input: { projectId: project.id, force: true },
    });
    if (result._tag === "Failure") {
      fail(gt`Could not delete the bot`, squashAtomCommandFailure(result));
      return;
    }
    void navigate({ to: "/bots" });
  };

  const closeButton = (
    <button
      type="button"
      data-bots-motion="profile-close"
      className="bots-glass bots-press flex size-11 items-center justify-center rounded-full"
      onClick={onClose}
      aria-label={gt`Close`}
    >
      <XIcon className="size-5" />
    </button>
  );

  let body: React.ReactNode;
  if (view === "edit") {
    body = (
      <div className="flex flex-col">
        <PanelHeader title={gt`Edit bot`} onBack={back} />
        <BotEditor
          environmentId={project.environmentId}
          initial={{
            name: project.title,
            bot: project.bot,
            modelSelection: defaults.modelSelection,
          }}
          submitLabel={gt`Save`}
          busy={busy}
          onCancel={back}
          onSubmit={(draft) => {
            setBusy(true);
            void saveBot(entry, draft.bot, draft).then((error) => {
              setBusy(false);
              if (error !== null) fail(gt`Could not save the bot`, error);
              else back();
            });
          }}
        />
      </div>
    );
  } else if (view === "library") {
    body = <BotLibraryPanel entry={entry} onBack={back} />;
  } else if (view === "computer") {
    body = <BotComputerPanel entry={entry} onBack={back} />;
  } else if (view === "routines") {
    body = <BotRoutinesPanel entry={entry} onBack={back} />;
  } else if (view === "skills") {
    body = <BotSkillsPanel entry={entry} onBack={back} />;
  } else {
    body = (
      <div className="flex flex-col gap-6">
        <div className="flex h-11 items-center">
          {closeSlot === undefined
            ? closeButton
            : closeSlot === null
              ? null
              : createPortal(closeButton, closeSlot)}
        </div>
        <div className="flex flex-col items-center gap-3" data-bots-motion="profile-avatar">
          <BotAvatar
            bot={project.bot}
            size={112}
            expression={isThreadRunning(entry.thread) ? "thinking" : "idle"}
            interactive
            badge={project.bot.isMain === true ? <MainBotBadge size={24} /> : undefined}
          />
          <h2 className="text-center text-3xl font-semibold tracking-tight" dir="auto">
            {project.title}
          </h2>
          <button
            type="button"
            className="bots-pill bg-bots-surface-elevated px-6 py-2 text-sm font-medium"
            onClick={() => openView("edit")}
          >
            <T>Edit</T>
          </button>
        </div>

        <div className="bots-group">
          <Row
            icon={<LibraryIcon className="size-5" />}
            label={gt`Library`}
            onClick={() => openView("library")}
          />
          <Row
            icon={<MonitorIcon className="size-5" />}
            label={gt`Computer`}
            value={isThreadRunning(entry.thread) ? gt`Running` : gt`Idle`}
            onClick={() => openView("computer")}
          />
          <Row
            icon={<GlobeIcon className="size-5" />}
            label={gt`Browser`}
            value={gt`Shared`}
            onClick={openBrowser}
          />
        </div>

        <div className="flex flex-col gap-2">
          <h3 className="px-4 text-xs font-medium text-bots-muted">
            <T>Configure bot</T>
          </h3>
          <div className="bots-group">
            <Row
              icon={<ClockIcon className="size-5" />}
              label={gt`Routines`}
              value={routineCount > 0 ? gt`${{ count: routineCount }} on` : ""}
              onClick={() => openView("routines")}
            />
            <Row
              icon={<BookOpenIcon className="size-5" />}
              label={gt`Skills`}
              value={skills.join(", ")}
              onClick={() => openView("skills")}
            />
          </div>
        </div>

        <div className="flex flex-col gap-2">
          <label className="bots-group flex min-h-14 items-center gap-3 px-4 py-3">
            <span className="flex-1 text-base">
              <T>Notifications</T>
            </span>
            <BotSwitch
              checked={project.bot.notifications !== false}
              onCheckedChange={(enabled) => void setNotifications(enabled)}
            />
          </label>
          <p className="px-4 text-xs text-bots-muted">
            <T>
              Get notified when <Var>{project.title}</Var> finishes or is waiting for you
            </T>
          </p>
        </div>

        <button
          type="button"
          className="bots-pill flex h-11 items-center justify-center gap-2 text-sm font-medium text-destructive"
          onClick={() => void remove()}
        >
          <Trash2Icon className="size-4" />
          <T>Delete bot</T>
        </button>
      </div>
    );
  }

  const panelMotion =
    nav.direction === "forward"
      ? "bots-panel-forward"
      : nav.direction === "back"
        ? "bots-panel-back"
        : undefined;

  return (
    <div className="bots-safe-top bots-safe-bottom">
      <div className="mx-auto w-full max-w-md px-4 pb-10">
        <div key={view} className={panelMotion}>
          {body}
        </div>
      </div>
    </div>
  );
}
