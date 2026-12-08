import { thrownErrorMessage } from "@t3tools/client-runtime/errors";
import {
  secretRequestDisplay,
  type SecretRequestItem,
} from "@t3tools/client-runtime/secret-request";
import {
  buildPendingUserInputAnswers,
  setPendingUserInputCustomAnswer,
  togglePendingUserInputOptionSelection,
  type PendingUserInputDraftAnswer,
} from "@t3tools/client-runtime/state/pending-user-input";
import {
  isAtomCommandInterrupted,
  squashAtomCommandFailure,
} from "@t3tools/client-runtime/state/runtime";
import {
  derivePendingThreadRequests,
  seedUserInputDraftAnswers,
} from "@t3tools/client-runtime/state/thread-requests";
import {
  AuthOrchestrationOperateScope,
  type EnvironmentId,
  type OrchestrationV2ProjectedTurnItem,
  type ProviderApprovalDecision,
  type RuntimeRequestId,
  type ScopedThreadRef,
} from "@t3tools/contracts";
import { Link } from "@tanstack/react-router";
import { T, useGT, useMessages } from "gt-react";
import { ArrowRightIcon, ChevronLeftIcon, ShieldAlertIcon } from "lucide-react";
import { type FormEvent, useState } from "react";

import { m } from "~/i18n/messages";
import { derivePendingUserInputProgress } from "~/pendingUserInput";
import { derivePendingApprovals, derivePendingUserInputs } from "~/session-logic";
import { useQuietThreadProjection } from "~/state/entities";
import { useEnvironmentScope } from "~/state/session";
import { threadEnvironment } from "~/state/threads";
import { useAtomCommand } from "~/state/use-atom-command";
import { useOrchestrationCommand } from "~/state/use-orchestration-command";

import { ApprovalText } from "../components/chat/ApprovalText";
import { ComposerPendingApprovalActions } from "../components/chat/ComposerPendingApprovalActions";
import { ComposerPendingUserInputPanel } from "../components/chat/ComposerPendingUserInputPanel";
import { SecretRequestCard } from "../components/chat/SecretRequestCard";
import { toastManager } from "../components/ui/toast";

function approvalHeading(requestKind: string, gt: ReturnType<typeof useGT>): string {
  switch (requestKind) {
    case "command":
      return gt`Command approval needed`;
    case "file-change":
      return gt`File edit approval needed`;
    case "file-read":
      return gt`File access approval needed`;
    default:
      return gt`Approval needed`;
  }
}

/** Inline approvals, multi-choice/free-text questions, and secret requests inside /bots. */
export function BotPendingRequests({
  environmentId,
  threadRef,
  cwd,
  items,
}: {
  readonly environmentId: EnvironmentId;
  readonly threadRef: ScopedThreadRef;
  readonly cwd: string;
  readonly items: ReadonlyArray<OrchestrationV2ProjectedTurnItem>;
}) {
  const gt = useGT();
  const messages = useMessages();
  const canOperate = useEnvironmentScope(environmentId, AuthOrchestrationOperateScope);
  const projection = useQuietThreadProjection(threadRef)?.projection ?? null;

  const respondToApproval = useOrchestrationCommand(threadEnvironment.respondToApproval, {
    reportFailure: false,
  });
  const respondToUserInput = useOrchestrationCommand(threadEnvironment.respondToUserInput, {
    reportFailure: false,
  });
  const dismissUserInput = useAtomCommand(threadEnvironment.dismissUserInput, {
    reportFailure: false,
  });

  const [respondingApprovalIds, setRespondingApprovalIds] = useState<
    ReadonlyArray<RuntimeRequestId>
  >([]);
  const [respondingInputIds, setRespondingInputIds] = useState<ReadonlyArray<RuntimeRequestId>>([]);
  const [answersByRequestId, setAnswersByRequestId] = useState<
    Readonly<Record<string, Readonly<Record<string, PendingUserInputDraftAnswer>>>>
  >({});
  const [questionIndexByRequestId, setQuestionIndexByRequestId] = useState<
    Readonly<Record<string, number>>
  >({});

  const pendingRequests =
    projection !== null && projection.thread.id === threadRef.threadId
      ? derivePendingThreadRequests(projection)
      : { approvals: [], userInputs: [] };
  const pendingApprovals = derivePendingApprovals(pendingRequests.approvals);
  const pendingUserInputs = derivePendingUserInputs(pendingRequests.userInputs);
  const pendingSecrets = items.filter(
    (
      entry,
    ): entry is OrchestrationV2ProjectedTurnItem & {
      readonly item: SecretRequestItem;
    } =>
      entry.item.type === "secret_request" &&
      secretRequestDisplay(entry.item, entry.visibility, messages).kind === "pending",
  );

  if (
    pendingApprovals.length === 0 &&
    pendingUserInputs.length === 0 &&
    pendingSecrets.length === 0
  ) {
    return null;
  }

  const handleRespondToApproval = async (
    requestId: RuntimeRequestId,
    decision: ProviderApprovalDecision,
  ) => {
    if (!canOperate) return;
    setRespondingApprovalIds((current) =>
      current.includes(requestId) ? current : [...current, requestId],
    );
    const result = await respondToApproval({
      environmentId,
      input: { threadId: threadRef.threadId, requestId, decision },
    });
    setRespondingApprovalIds((current) => current.filter((id) => id !== requestId));
    if (result._tag === "Failure" && !isAtomCommandInterrupted(result)) {
      const error = squashAtomCommandFailure(result);
      toastManager.add({
        type: "error",
        title: gt`Could not submit approval`,
        description: thrownErrorMessage(error, m) ?? String(error),
      });
    }
  };

  const activeUserInput = pendingUserInputs[0] ?? null;
  const activeInputKey = activeUserInput?.requestId ?? "";
  const rawAnswers = activeUserInput ? (answersByRequestId[activeInputKey] ?? {}) : {};
  const seededAnswers = activeUserInput
    ? seedUserInputDraftAnswers(activeUserInput.questions, rawAnswers)
    : {};
  const questionIndex = activeUserInput ? (questionIndexByRequestId[activeInputKey] ?? 0) : 0;
  const progress = activeUserInput
    ? derivePendingUserInputProgress(activeUserInput.questions, seededAnswers, questionIndex)
    : null;
  const activeInputResponding =
    activeUserInput !== null &&
    (activeUserInput.responseCapability === "not_resumable" ||
      respondingInputIds.includes(activeUserInput.requestId));

  const submitUserInput = async (
    requestId: RuntimeRequestId,
    draftAnswers: Record<string, PendingUserInputDraftAnswer>,
  ) => {
    if (!activeUserInput || !canOperate || activeInputResponding) return;
    const answers = buildPendingUserInputAnswers(activeUserInput.questions, draftAnswers);
    if (answers === null) return;
    setRespondingInputIds((current) =>
      current.includes(requestId) ? current : [...current, requestId],
    );
    const result = await respondToUserInput({
      environmentId,
      input: { threadId: threadRef.threadId, requestId, answers },
    });
    setRespondingInputIds((current) => current.filter((id) => id !== requestId));
    if (result._tag === "Failure" && !isAtomCommandInterrupted(result)) {
      const error = squashAtomCommandFailure(result);
      toastManager.add({
        type: "error",
        title: gt`Could not submit answer`,
        description: thrownErrorMessage(error, m) ?? String(error),
      });
    }
  };

  const handleToggleOption = (questionId: string, optionValue: string): boolean => {
    if (!activeUserInput || !canOperate || activeInputResponding) return false;
    const question = activeUserInput.questions.find((candidate) => candidate.id === questionId);
    if (!question) return false;
    setAnswersByRequestId((current) => {
      const existing = current[activeInputKey] ?? {};
      return {
        ...current,
        [activeInputKey]: {
          ...existing,
          [questionId]: togglePendingUserInputOptionSelection(
            question,
            existing[questionId],
            optionValue,
          ),
        },
      };
    });
    return true;
  };

  const handleAdvance = () => {
    if (!activeUserInput || !progress || activeInputResponding) return;
    if (progress.isLastQuestion) {
      if (progress.isComplete) {
        void submitUserInput(activeUserInput.requestId, seededAnswers);
      }
      return;
    }
    if (!progress.canAdvance) return;
    setQuestionIndexByRequestId((current) => ({
      ...current,
      [activeInputKey]: progress.questionIndex + 1,
    }));
  };

  const handleDismiss = (requestId: RuntimeRequestId) => {
    if (!canOperate) return;
    setRespondingInputIds((current) =>
      current.includes(requestId) ? current : [...current, requestId],
    );
    void dismissUserInput({
      environmentId,
      input: { threadId: threadRef.threadId, requestId },
    }).finally(() => {
      setRespondingInputIds((current) => current.filter((id) => id !== requestId));
    });
  };

  const handleCustomAnswerSubmit = (event: FormEvent) => {
    event.preventDefault();
    handleAdvance();
  };

  return (
    <div className="flex w-full flex-col gap-3">
      {pendingSecrets.map((entry) => (
        <div key={entry.item.id} className="bots-msg-in w-full">
          <SecretRequestCard
            environmentId={environmentId}
            item={entry.item}
            visibility={entry.visibility}
          />
        </div>
      ))}

      {pendingApprovals.map((approval) => {
        const isResponding = respondingApprovalIds.includes(approval.requestId);
        const canRespond = canOperate && approval.responseCapability === "live";
        return (
          <div
            key={approval.requestId}
            className="bots-bubble bots-msg-in flex flex-col gap-3 px-4.5 py-4"
          >
            <div className="flex items-start gap-2.5">
              <ShieldAlertIcon className="text-bot-accent mt-0.5 size-4 shrink-0" />
              <div className="flex min-w-0 flex-1 flex-col gap-1">
                <p className="text-sm font-medium text-bots-text">
                  {approvalHeading(approval.requestKind, gt)}
                </p>
                {approval.reason ? (
                  <p className="text-xs text-bots-muted" dir="auto">
                    {approval.reason}
                  </p>
                ) : null}
              </div>
            </div>
            {approval.detail ? (
              <div className="overflow-hidden rounded-2xl bg-bots-surface-elevated px-3.5 py-2.5">
                <ApprovalText text={approval.detail} className="font-mono text-xs text-bots-text" />
              </div>
            ) : null}
            {approval.responseCapability === "not_resumable" ? (
              <p className="text-xs text-bots-muted">
                <T>This approval expired on an earlier session.</T>{" "}
                <Link
                  to="/$environmentId/$threadId"
                  params={{ environmentId, threadId: threadRef.threadId }}
                  className="font-medium text-bot-accent underline-offset-2 hover:underline"
                >
                  <T>Open the full thread</T>
                </Link>
              </p>
            ) : (
              <div className="flex flex-wrap items-center justify-end gap-2">
                <ComposerPendingApprovalActions
                  requestId={approval.requestId}
                  isResponding={isResponding}
                  canRespond={canRespond}
                  options={approval.options}
                  onRespondToApproval={handleRespondToApproval}
                />
              </div>
            )}
          </div>
        );
      })}

      {activeUserInput !== null && progress !== null ? (
        <div className="bots-bubble bots-msg-in flex flex-col gap-2 overflow-hidden py-2">
          <ComposerPendingUserInputPanel
            pendingUserInputs={pendingUserInputs}
            cwd={cwd}
            threadRef={threadRef}
            disabled={!canOperate}
            respondingRequestIds={[...respondingInputIds]}
            answers={seededAnswers}
            questionIndex={progress.questionIndex}
            onToggleOption={handleToggleOption}
            onAdvance={handleAdvance}
            onDismiss={handleDismiss}
          />
          {progress.activeQuestion ? (
            <form
              onSubmit={handleCustomAnswerSubmit}
              className="flex flex-wrap items-center gap-2 border-t border-bots-divider px-4 pt-2.5 pb-1"
            >
              {progress.activeQuestion.allowCustomAnswer !== false ? (
                <input
                  type="text"
                  dir="auto"
                  disabled={!canOperate || activeInputResponding}
                  value={progress.customAnswer}
                  placeholder={gt`Or type your own answer…`}
                  aria-label={gt`Custom answer`}
                  onChange={(event) => {
                    const value = event.target.value;
                    const activeQuestion = progress.activeQuestion;
                    if (!activeQuestion) return;
                    const questionId = activeQuestion.id;
                    setAnswersByRequestId((current) => {
                      const existing = current[activeInputKey] ?? {};
                      return {
                        ...current,
                        [activeInputKey]: {
                          ...existing,
                          [questionId]: setPendingUserInputCustomAnswer(
                            activeQuestion,
                            existing[questionId],
                            value,
                          ),
                        },
                      };
                    });
                  }}
                  className="bots-input min-w-44 flex-1 rounded-full bg-bots-surface-elevated px-3.5 py-2 text-sm text-bots-text"
                />
              ) : (
                <span className="flex-1" />
              )}
              <div className="flex shrink-0 items-center gap-1.5">
                {progress.questionIndex > 0 ? (
                  <button
                    type="button"
                    disabled={activeInputResponding}
                    onClick={() =>
                      setQuestionIndexByRequestId((current) => ({
                        ...current,
                        [activeInputKey]: Math.max(0, progress.questionIndex - 1),
                      }))
                    }
                    className="bots-pill flex h-8 items-center gap-1 bg-bots-surface-elevated px-3 text-xs font-medium text-bots-muted hover:text-bots-text disabled:opacity-40"
                  >
                    <ChevronLeftIcon className="size-3.5" />
                    <T>Back</T>
                  </button>
                ) : null}
                <button
                  type="submit"
                  disabled={
                    !canOperate ||
                    activeInputResponding ||
                    (progress.isLastQuestion ? !progress.isComplete : !progress.canAdvance)
                  }
                  className="bots-pill bg-bot-fill text-bot-on-fill flex h-8 items-center gap-1 px-3.5 text-xs font-medium disabled:opacity-35"
                >
                  <span>{progress.isLastQuestion ? <T>Submit</T> : <T>Next</T>}</span>
                  <ArrowRightIcon className="size-3.5" />
                </button>
              </div>
            </form>
          ) : null}
        </div>
      ) : null}
    </div>
  );
}
