import { squashAtomCommandFailure } from "@t3tools/client-runtime/state/runtime";
import { scopeProjectRef } from "@t3tools/client-runtime/environment";
import type { EnvironmentId } from "@t3tools/contracts";
import { useNavigate } from "@tanstack/react-router";
import { T, useGT } from "gt-react";
import { useState } from "react";

import {
  Select,
  SelectItem,
  SelectPopup,
  SelectTrigger,
  SelectValue,
} from "../components/ui/select";
import { toastManager } from "../components/ui/toast";
import { useEnvironments, usePrimaryEnvironmentId } from "../state/environments";
import { waitForProject } from "../state/entities";
import { projectEnvironment } from "../state/projects";
import { useOrchestrationCommand } from "../state/use-orchestration-command";

import { BotEditor } from "./BotEditor";
import { isBotProject, newBotTemplate } from "./botModel";
import { useSaveBot } from "./BotProfile";
import { useBotList } from "./useBots";
import { botsViewTransition } from "./botsTransition";

/** Creates a bot: a plain folder under the bots root, its own project, and its prompt. */
export function NewBotScreen() {
  const gt = useGT();
  const navigate = useNavigate();
  const entries = useBotList();
  const primaryEnvironmentId = usePrimaryEnvironmentId();
  const { environments } = useEnvironments();
  const [chosenEnvironmentId, setChosenEnvironmentId] = useState<EnvironmentId | null>(null);
  const environmentId =
    chosenEnvironmentId ?? primaryEnvironmentId ?? environments[0]?.environmentId ?? null;
  const [busy, setBusy] = useState(false);
  const createNew = useOrchestrationCommand(projectEnvironment.createNew, {
    label: "bot create",
    reportFailure: false,
  });
  const saveBot = useSaveBot();
  const isFirst = entries.length === 0;
  const [template] = useState(() =>
    newBotTemplate({ existingCount: entries.length, isMain: isFirst }),
  );

  if (environmentId === null) {
    return (
      <p className="m-auto max-w-sm p-6 text-center text-sm text-bots-muted">
        <T>Connect to a T3 Code environment to create a bot.</T>
      </p>
    );
  }

  return (
    <div className="bots-scroll pt-safe pb-safe h-full overflow-y-auto scrollbar-gutter-both">
      <div className="mx-auto w-full max-w-md px-4 pt-8 pb-16">
        <h1 className="pb-2 text-center text-xl font-semibold">
          {isFirst ? <T>Create your main bot</T> : <T>New bot</T>}
        </h1>
        {environments.length > 1 ? (
          <div className="pb-4">
            <Select
              value={environmentId}
              onValueChange={(value) => {
                if (typeof value === "string") setChosenEnvironmentId(value as EnvironmentId);
              }}
            >
              <SelectTrigger aria-label={gt`Environment`}>
                <SelectValue>
                  {environments.find((candidate) => candidate.environmentId === environmentId)
                    ?.label ?? environmentId}
                </SelectValue>
              </SelectTrigger>
              <SelectPopup alignItemWithTrigger={false}>
                {environments.map((candidate) => (
                  <SelectItem key={candidate.environmentId} value={candidate.environmentId}>
                    {candidate.label}
                  </SelectItem>
                ))}
              </SelectPopup>
            </Select>
          </div>
        ) : null}
        <BotEditor
          key={environmentId}
          environmentId={environmentId}
          initial={{ name: isFirst ? gt`Main Bot` : "", bot: template, modelSelection: null }}
          submitLabel={gt`Create bot`}
          busy={busy}
          onCancel={() => void navigate({ to: "/bots", viewTransition: botsViewTransition })}
          onSubmit={(draft) => {
            setBusy(true);
            void (async () => {
              const created = await createNew({
                environmentId,
                input: { name: draft.name, bot: draft.bot },
              });
              if (created._tag === "Failure") {
                setBusy(false);
                toastManager.add({
                  type: "error",
                  title: gt`Could not create the bot`,
                  description: String(squashAtomCommandFailure(created)),
                });
                return;
              }
              const { projectId } = created.value;
              const project = await waitForProject(scopeProjectRef(environmentId, projectId)).catch(
                () => null,
              );
              if (project !== null && isBotProject(project)) {
                // Sets the model and clears another bot's main badge when this one takes it.
                await saveBot(
                  {
                    project,
                    thread: null,
                    lastActivityAt: project.createdAt,
                    unread: false,
                    running: false,
                  },
                  draft.bot,
                  { modelSelection: draft.modelSelection },
                );
              }
              setBusy(false);
              void navigate({
                to: "/bots/$environmentId/$projectId",
                params: { environmentId, projectId },
              });
            })();
          }}
        />
      </div>
    </div>
  );
}
