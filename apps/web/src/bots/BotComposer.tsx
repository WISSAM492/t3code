import { useAtomValue } from "@effect/atom-react";
import { clampFileAttachmentUploadBytes } from "@t3tools/client-runtime/state/attachments";
import type { EnvironmentThreadShell } from "@t3tools/client-runtime/state/models";
import {
  AuthOrchestrationOperateScope,
  type ChatAttachment,
  type EnvironmentId,
  type MessageId,
  type ModelSelection,
  type ProjectId,
  type RunId,
  type ScopedThreadRef,
  ThreadId,
  type UploadChatImageAttachment,
} from "@t3tools/contracts";
import { createModelSelection } from "@t3tools/shared/model";
import { T, useGT, useMessages, Var } from "gt-react";
import {
  ArrowUpIcon,
  CheckIcon,
  PencilIcon,
  PlusIcon,
  ReplyIcon,
  SquareIcon,
  XIcon,
} from "lucide-react";
import { type DragEvent, type RefObject, useEffect, useRef, useState } from "react";
import { useShallow } from "zustand/react/shallow";

import { useAssetUrls } from "~/assets/assetUrls";
import {
  type ComposerFileAttachment,
  type ComposerImageAttachment,
  DraftId,
  composerFileNeedsReattach,
  composerTargetKey,
  useComposerDraftStore,
} from "~/composerDraftStore";
import { useEnvironmentSettings } from "~/hooks/useSettings";
import { useTheme } from "~/hooks/useTheme";
import {
  awaitAttachmentUploads,
  getUploadedAttachments,
  refreshExpiredAttachmentUploads,
  releaseAttachmentUpload,
  releaseDraftAttachment,
  startAttachmentUpload,
  useAttachmentUploadStore,
} from "~/lib/attachmentUploadQueue";
import { cn } from "~/lib/utils";
import { NO_PROVIDER_MODEL_SELECTION } from "~/providerInstances";
import { useEnvironmentProviders } from "~/state/environments";
import { serverEnvironment } from "~/state/server";
import { useEnvironmentScope } from "~/state/session";
import { isImageAttachment } from "~/types";

import {
  ComposerAttachInput,
  ComposerAttachmentFileList,
  ComposerAttachmentMediaRow,
  ComposerFilePreviewDialog,
  ComposerQueuedAttachmentRow,
} from "../components/chat/ComposerAttachmentStrip";
import type { ExpandedImagePreview } from "../components/chat/ExpandedImagePreview";
import { ProviderModelPicker } from "../components/chat/ProviderModelPicker";
import type { EditQueuedRunRequest } from "../components/chat/QueuedRunsControl";
import { readPromptUltrathink } from "../components/chat/TraitsPicker";
import {
  ComposerEffortColumn,
  describeComposerEffort,
} from "../components/chat/ComposerModelEffort";
import {
  attachmentsToReleaseOnUploadCapabilityLoss,
  composerOtherFilesForPresentation,
  fileAttachmentStagingLimit,
  isPreviewableComposerVideo,
} from "../components/chat/composerAttachmentFiles";
import {
  getComposerPromptInjectionState,
  resolveComposerTraitsInput,
} from "../components/chat/composerProviderState";
import {
  countPreparingComposerImages,
  usePreparingComposerImages,
} from "../components/chat/preparingComposerImages";
import { useApplyThreadModelPick } from "../components/chat/useApplyThreadModelPick";
import { useComposerAttachmentIntake } from "../components/chat/useComposerAttachmentIntake";
import { useComposerProviderModel } from "../components/chat/useComposerProviderModel";
import { toastManager } from "../components/ui/toast";

import { resolveBotDefaults } from "./botDefaults";
import { focusWithoutKeyboardPan } from "./useBotsVisualViewport";

const MAX_ROWS_HEIGHT = 200;
const EMPTY_IMAGES: ComposerImageAttachment[] = [];
const EMPTY_FILES: ComposerFileAttachment[] = [];
const EMPTY_PENDING_USER_INPUTS: never[] = [];
const EMPTY_INLINE_FILE_IDS = new Set<string>();
const EMPTY_SNAP_SHOT_ANIMATIONS: never[] = [];
const EMPTY_STRING_ARRAY: ReadonlyArray<string> = [];

function readDataUrl(file: File): Promise<string> {
  return new Promise((resolve, reject) => {
    const reader = new FileReader();
    reader.addEventListener("load", () => resolve(String(reader.result)));
    reader.addEventListener("error", () => reject(reader.error));
    reader.readAsDataURL(file);
  });
}

export interface BotReplyTarget {
  readonly messageId: string;
  readonly authorName: string;
  readonly preview: string;
}

export interface BotComposerSend {
  readonly text: string;
  readonly attachments: ReadonlyArray<ChatAttachment | UploadChatImageAttachment>;
  readonly modelSelection: ModelSelection | null;
}

/** Floating Grok Bot composer powered by T3's attachment, model/thinking, and queue-edit engines. */
export function BotComposer({
  environmentId,
  projectId,
  workspaceCwd,
  botName,
  threadRef,
  shell,
  running,
  disabled,
  replyTo,
  editingQueuedRun,
  inputRef,
  onCancelReply,
  onCancelEditQueuedRun,
  onSaveEditedQueuedRun,
  onSend,
  onStop,
  onExpandImage,
}: {
  readonly environmentId: EnvironmentId;
  readonly projectId: ProjectId;
  readonly workspaceCwd: string;
  readonly botName: string;
  readonly threadRef: ScopedThreadRef | null;
  readonly shell: EnvironmentThreadShell | null;
  readonly running: boolean;
  readonly disabled: boolean;
  readonly replyTo: BotReplyTarget | null;
  readonly editingQueuedRun: EditQueuedRunRequest | null;
  readonly inputRef?: RefObject<HTMLTextAreaElement | null>;
  readonly onCancelReply: () => void;
  readonly onCancelEditQueuedRun: () => void;
  readonly onSaveEditedQueuedRun: (input: {
    readonly runId: RunId;
    readonly messageId: MessageId;
    readonly text: string;
    readonly attachments: ReadonlyArray<ChatAttachment>;
  }) => Promise<boolean>;
  /** Resolves true once the message is on its way, so the draft can clear. */
  readonly onSend: (message: BotComposerSend) => Promise<boolean>;
  readonly onStop: () => void;
  readonly onExpandImage: (preview: ExpandedImagePreview) => void;
}) {
  const gt = useGT();
  const { resolvedTheme } = useTheme();
  const serverConfig = useAtomValue(serverEnvironment.configValueAtom(environmentId));
  const serverSettings = useAtomValue(serverEnvironment.settingsValueAtom(environmentId));
  const providers = useEnvironmentProviders().get(environmentId) ?? [];
  const settings = useEnvironmentSettings(environmentId);
  const canOperateThread = useEnvironmentScope(environmentId, AuthOrchestrationOperateScope);
  const defaults = resolveBotDefaults(serverSettings, projectId);
  const applyThreadModelPick = useApplyThreadModelPick();
  const resolveMessage = useMessages();

  const composerDraftTarget = threadRef ?? DraftId.make(`bot-draft:${environmentId}:${projectId}`);
  const attachmentTargetKey = composerTargetKey(composerDraftTarget);
  const activeIntakeThreadId = threadRef?.threadId ?? ThreadId.make(`bot-draft:${projectId}`);

  const { draftImages, draftFiles } = useComposerDraftStore(
    useShallow((state) => {
      const draft = state.draftsByThreadKey[attachmentTargetKey];
      return {
        draftImages: draft?.images ?? EMPTY_IMAGES,
        draftFiles: draft?.files ?? EMPTY_FILES,
      };
    }),
  );
  const preparingImages = usePreparingComposerImages(attachmentTargetKey).filter(
    (image) => !image.hidden,
  );
  const uploadsByImageId = useAttachmentUploadStore((state) => state.uploadsByImageId);

  const attachmentUploadsCapabilityKnown = serverConfig !== null;
  const supportsAttachmentUploads = serverConfig !== null;
  const advertisedFileAttachmentBytes =
    serverConfig?.environment.capabilities.fileAttachments?.maxUploadBytes ?? null;
  const maxFileAttachmentBytes =
    advertisedFileAttachmentBytes === null
      ? null
      : clampFileAttachmentUploadBytes(advertisedFileAttachmentBytes);
  const fileStagingLimit = fileAttachmentStagingLimit({
    attachmentUploadsCapabilityKnown,
    supportsAttachmentUploads,
    maxFileAttachmentBytes,
  });

  const [text, setText] = useState("");
  const [sending, setSending] = useState(false);
  const [dragOver, setDragOver] = useState(false);
  const [previewFileId, setPreviewFileId] = useState<string | null>(null);
  const [editDraft, setEditDraft] = useState<{
    readonly runId: RunId;
    readonly text: string;
    readonly attachments: ReadonlyArray<ChatAttachment>;
  } | null>(null);

  if (editingQueuedRun !== null && editDraft?.runId !== editingQueuedRun.runId) {
    setEditDraft({
      runId: editingQueuedRun.runId,
      text: editingQueuedRun.text,
      attachments: editingQueuedRun.attachments,
    });
  } else if (editingQueuedRun === null && editDraft !== null) {
    setEditDraft(null);
  }

  const activeText = editDraft !== null ? editDraft.text : text;
  const fileInput = useRef<HTMLInputElement | null>(null);
  const localTextArea = useRef<HTMLTextAreaElement | null>(null);
  const textArea = inputRef ?? localTextArea;
  const promptRef = useRef(activeText);
  const composerImagesRef = useRef(draftImages);
  const composerFilesRef = useRef(draftFiles);
  const composerEditorRef = useRef(null);
  const isRevertingCheckpointRef = useRef(false);

  // oxlint-disable-next-line t3code/no-unreasoned-state-sync -- keeps intake hook refs aligned with the live draft snapshot
  useEffect(() => {
    promptRef.current = activeText;
    composerImagesRef.current = draftImages;
    composerFilesRef.current = draftFiles;
  }, [activeText, draftFiles, draftImages]);

  // oxlint-disable-next-line t3code/no-unreasoned-state-sync -- syncs staged attachments with the background upload queue
  useEffect(() => {
    if (!attachmentUploadsCapabilityKnown) return;
    if (!supportsAttachmentUploads) {
      for (const attachment of attachmentsToReleaseOnUploadCapabilityLoss([
        ...draftImages,
        ...draftFiles,
      ])) {
        releaseAttachmentUpload(attachment.id);
      }
      return;
    }
    if (!canOperateThread) return;
    const invalidFiles =
      maxFileAttachmentBytes === null
        ? draftFiles
        : draftFiles.filter((file) => file.sizeBytes > maxFileAttachmentBytes);
    for (const attachment of attachmentsToReleaseOnUploadCapabilityLoss(invalidFiles)) {
      releaseAttachmentUpload(attachment.id);
    }
    const uploadableFiles =
      maxFileAttachmentBytes === null
        ? []
        : draftFiles.filter((file) => file.sizeBytes <= maxFileAttachmentBytes);
    for (const attachment of [...draftImages, ...uploadableFiles]) {
      if (attachment.type === "file" && composerFileNeedsReattach(attachment)) continue;
      startAttachmentUpload({
        environmentId,
        image: attachment,
        draftTarget: composerDraftTarget,
      });
    }
  }, [
    attachmentUploadsCapabilityKnown,
    canOperateThread,
    composerDraftTarget,
    draftFiles,
    draftImages,
    environmentId,
    maxFileAttachmentBytes,
    supportsAttachmentUploads,
  ]);

  const {
    providerInstanceEntries,
    selectedProviderEntry,
    lockedContinuationGroupKey,
    selectedInstanceId,
    selectedProvider,
    selectedProviderModels,
    composerModelOptions,
    selectedModel,
  } = useComposerProviderModel({
    providerStatuses: providers,
    settings,
    activeProjectId: projectId,
    threadRef: composerDraftTarget,
    threadModelSelection: shell?.modelSelection ?? null,
    projectModelSelection: defaults.modelSelection,
    promptInjectionState: getComposerPromptInjectionState(activeText),
    threadStarted: shell !== null,
    candidateInstanceIds: [shell?.modelSelection.instanceId, defaults.modelSelection?.instanceId],
    lockedProvider: null,
    lockedInstanceId: null,
  });

  const modelOptionsByInstance = new Map(
    providerInstanceEntries.map((entry) => [entry.instanceId, entry.models]),
  );
  const selectedOptions = composerModelOptions?.[selectedInstanceId];
  const resolvedModelSelection: ModelSelection | null =
    selectedProviderEntry !== null &&
    selectedInstanceId !== NO_PROVIDER_MODEL_SELECTION.instanceId &&
    selectedModel !== ""
      ? createModelSelection(selectedInstanceId, selectedModel, selectedOptions)
      : (shell?.modelSelection ?? defaults.modelSelection);

  const removeDraftImage = (imageId: string) => {
    const existing = draftImages.find((image) => image.id === imageId);
    useComposerDraftStore.getState().removeImage(composerDraftTarget, imageId);
    if (existing) releaseDraftAttachment(existing);
  };

  const removeDraftFile = (fileId: string) => {
    const existing = draftFiles.find((file) => file.id === fileId);
    useComposerDraftStore.getState().removeFile(composerDraftTarget, fileId);
    if (existing) releaseDraftAttachment(existing);
  };

  const { stageComposerAttachments, removeComposerImage, foldPastedText } =
    useComposerAttachmentIntake({
      activeThreadId: activeIntakeThreadId,
      activePendingProgress: null,
      activePendingIsResponding: false,
      pendingUserInputs: EMPTY_PENDING_USER_INPUTS,
      supportsQuestionAttachments: false,
      isLiteralPendingAnswer: false,
      projectSelectionRequired: false,
      questionAttachmentTarget: null,
      attachmentTargetKey,
      fileStagingLimit,
      promptRef,
      composerImagesRef,
      composerFilesRef,
      composerEditorRef,
      isRevertingCheckpointRef,
      setThreadError: (_threadId, error) => {
        if (error !== null) {
          toastManager.add({ type: "warning", title: error });
        }
      },
      countReservedAttachments: () =>
        composerImagesRef.current.length +
        composerFilesRef.current.length +
        countPreparingComposerImages(attachmentTargetKey),
      addComposerImage: (image) =>
        useComposerDraftStore.getState().addImage(composerDraftTarget, image) ? [image.id] : [],
      addComposerImagesToDraft: (images) =>
        useComposerDraftStore.getState().addImages(composerDraftTarget, images),
      addComposerFilesToDraft: (files) =>
        useComposerDraftStore
          .getState()
          .addFiles(composerDraftTarget, files, { appendReference: false }),
      removeComposerImageFromDraft: removeDraftImage,
      insertAttachmentReferences: () => false,
    });

  const queuedImageResources = (editDraft?.attachments ?? []).flatMap((attachment) =>
    isImageAttachment(attachment)
      ? [{ _tag: "attachment" as const, attachmentId: attachment.id }]
      : [],
  );
  const queuedImageUrls = useAssetUrls(environmentId, queuedImageResources);
  const queuedUrlById = new Map(
    queuedImageUrls.flatMap((url, index) => {
      const resource = queuedImageResources[index];
      return url && resource ? [[resource.attachmentId, url] as const] : [];
    }),
  );
  const queuedAttachmentItems = (editDraft?.attachments ?? []).map((attachment) => ({
    attachment,
    url: queuedUrlById.get(attachment.id) ?? null,
  }));

  const videos = draftFiles.filter((file) => isPreviewableComposerVideo(file, environmentId));
  const otherFiles = composerOtherFilesForPresentation(
    draftFiles,
    environmentId,
    EMPTY_INLINE_FILE_IDS,
  );
  const previewFile =
    previewFileId !== null ? (draftFiles.find((file) => file.id === previewFileId) ?? null) : null;
  const hasPreparingOrUploading =
    preparingImages.length > 0 ||
    [...draftImages, ...draftFiles].some(
      (attachment) => uploadsByImageId[attachment.id]?.status === "uploading",
    );

  const hasContent =
    editDraft !== null
      ? editDraft.text.trim().length > 0 || editDraft.attachments.length > 0
      : text.trim().length > 0 || draftImages.length > 0 || draftFiles.length > 0;
  const canSend = !disabled && !sending && hasContent && preparingImages.length === 0;

  const resize = (element: HTMLTextAreaElement) => {
    const previous = element.style.height;
    element.style.height = "auto";
    const target = `${Math.min(element.scrollHeight, MAX_ROWS_HEIGHT)}px`;
    element.style.height = previous;
    void element.offsetHeight;
    element.style.height = target;
  };

  const resetHeight = () => {
    if (textArea.current !== null) textArea.current.style.height = "auto";
  };

  const resolveOutgoingAttachments = async (): Promise<ReadonlyArray<
    ChatAttachment | UploadChatImageAttachment
  > | null> => {
    const allDraftAttachments = [...draftImages, ...draftFiles];
    if (allDraftAttachments.length === 0) return [];

    if (
      allDraftAttachments.some(
        (attachment) => attachment.type === "file" && composerFileNeedsReattach(attachment),
      )
    ) {
      toastManager.add({
        type: "warning",
        title: gt`Reattach expired files before sending`,
      });
      return null;
    }

    if (supportsAttachmentUploads) {
      for (const attachment of allDraftAttachments) {
        startAttachmentUpload({
          environmentId,
          image: attachment,
          draftTarget: composerDraftTarget,
        });
      }
      await awaitAttachmentUploads(allDraftAttachments.map((attachment) => attachment.id));
      await refreshExpiredAttachmentUploads({
        environmentId,
        images: allDraftAttachments,
        draftTarget: composerDraftTarget,
      });
      const uploaded = getUploadedAttachments({
        environmentId,
        images: allDraftAttachments,
      });
      if (uploaded === null) {
        toastManager.add({
          type: "error",
          title: gt`Some attachments failed to upload`,
          description: gt`Retry or remove failed attachments, then send again.`,
        });
        return null;
      }
      return uploaded;
    }

    if (draftFiles.length > 0) {
      toastManager.add({
        type: "warning",
        title: gt`This server does not support file attachments`,
      });
      return null;
    }

    return Promise.all(
      draftImages.map(async (image): Promise<UploadChatImageAttachment> => ({
        type: "image",
        name: image.name,
        mimeType: image.mimeType,
        sizeBytes: image.sizeBytes,
        dataUrl: await readDataUrl(image.file),
      })),
    );
  };

  const send = async () => {
    if (!canSend) return;
    if (editingQueuedRun !== null && editDraft !== null) {
      setSending(true);
      const saved = await onSaveEditedQueuedRun({
        runId: editingQueuedRun.runId,
        messageId: editingQueuedRun.messageId,
        text: editDraft.text.trim(),
        attachments: editDraft.attachments,
      });
      setSending(false);
      if (saved) {
        setEditDraft(null);
        resetHeight();
      }
      return;
    }

    setSending(true);
    const attachments = await resolveOutgoingAttachments();
    if (attachments === null) {
      setSending(false);
      return;
    }
    const sent = await onSend({
      text: text.trim(),
      attachments,
      modelSelection: resolvedModelSelection,
    });
    setSending(false);
    if (!sent) return;
    setText("");
    useComposerDraftStore.getState().clearComposerContent(composerDraftTarget);
    resetHeight();
  };

  const handleDrop = (event: DragEvent<HTMLDivElement>) => {
    event.preventDefault();
    setDragOver(false);
    if (disabled || editDraft !== null) return;
    const files = Array.from(event.dataTransfer.files);
    if (files.length > 0) {
      void stageComposerAttachments(files, { skipImageInlineChip: true });
    }
  };

  const handleModelPick = (instanceId: ModelSelection["instanceId"], model: string) => {
    const nextSelection = createModelSelection(instanceId, model);
    useComposerDraftStore
      .getState()
      .setModelSelection(composerDraftTarget, nextSelection, { explicit: true });
    if (threadRef !== null) {
      void applyThreadModelPick(threadRef);
    }
  };

  const hasMediaRow =
    editDraft === null &&
    (draftImages.length > 0 || preparingImages.length > 0 || videos.length > 0);
  const hasFileList = editDraft === null && otherFiles.length > 0;
  const showPickers =
    editDraft === null &&
    providerInstanceEntries.length > 0 &&
    selectedInstanceId !== NO_PROVIDER_MODEL_SELECTION.instanceId &&
    selectedModel !== "";
  // One chip for model and effort, as in the coding composer: the effort rides in its label and
  // its levels dock beside the model list.
  const traitsInput = resolveComposerTraitsInput({
    provider: selectedProvider,
    instanceId: selectedInstanceId,
    model: selectedModel,
    models: selectedProviderModels,
    modelOptions: selectedOptions,
    reportedModelSelection: shell?.modelSelection ?? null,
    promptUltrathink: readPromptUltrathink(activeText),
    onPromptEdit: (edit) => setText((current) => edit(current)),
    ...(threadRef !== null
      ? { threadRef, onDraftModelOptionsChange: () => void applyThreadModelPick(threadRef) }
      : { draftId: composerDraftTarget as DraftId }),
  });
  const effort = describeComposerEffort(traitsInput, settings.effortDisplay, "sm", resolveMessage);

  return (
    <div
      onDragOver={(event) => {
        if (disabled || editDraft !== null) return;
        if (event.dataTransfer.types.includes("Files")) {
          event.preventDefault();
          if (!dragOver) setDragOver(true);
        }
      }}
      onDragLeave={(event) => {
        if (!event.currentTarget.contains(event.relatedTarget as Node | null)) {
          setDragOver(false);
        }
      }}
      onDrop={handleDrop}
      className={cn(
        "bots-glass flex flex-col gap-1.5 rounded-4xl p-2 transition-shadow",
        dragOver && "bots-composer-drag",
      )}
    >
      {editDraft !== null ? (
        <div className="bots-msg-in flex items-center gap-2.5 rounded-2xl bg-bots-surface-elevated px-3 py-2">
          <PencilIcon className="text-bot-accent size-3.5 shrink-0" />
          <span className="min-w-0 flex-1 truncate text-xs font-medium text-bots-text">
            <T>Editing queued message</T>
          </span>
          <button
            type="button"
            className="bots-pill flex size-7 shrink-0 items-center justify-center text-bots-muted hover:text-bots-text"
            onClick={() => {
              onCancelEditQueuedRun();
              resetHeight();
            }}
            aria-label={gt`Cancel editing queued message`}
          >
            <XIcon className="size-3.5" />
          </button>
        </div>
      ) : replyTo !== null ? (
        <div
          key={replyTo.messageId}
          className="bots-msg-in flex items-center gap-2.5 rounded-2xl bg-bots-surface-elevated px-3 py-2"
        >
          <ReplyIcon className="text-bot-accent size-3.5 shrink-0" />
          <div className="flex min-w-0 flex-1 flex-col gap-0.5">
            <span className="truncate text-xs font-medium text-bots-text">
              <T>
                Replying to <Var>{replyTo.authorName}</Var>
              </T>
            </span>
            <span
              className="truncate text-left text-xs text-bots-muted [unicode-bidi:plaintext]"
              dir="auto"
            >
              {replyTo.preview}
            </span>
          </div>
          <button
            type="button"
            className="bots-pill flex size-7 shrink-0 items-center justify-center text-bots-muted hover:text-bots-text"
            onClick={onCancelReply}
            aria-label={gt`Cancel reply`}
          >
            <XIcon className="size-3.5" />
          </button>
        </div>
      ) : null}

      {editDraft !== null && queuedAttachmentItems.length > 0 ? (
        <div className="px-1.5 pt-1">
          <ComposerQueuedAttachmentRow
            attachments={queuedAttachmentItems}
            onRemove={(attachmentId) =>
              setEditDraft((current) =>
                current === null
                  ? null
                  : {
                      ...current,
                      attachments: current.attachments.filter((item) => item.id !== attachmentId),
                    },
              )
            }
          />
        </div>
      ) : null}

      {hasMediaRow || hasFileList ? (
        <div className="px-1.5 pt-1">
          {hasMediaRow ? (
            <ComposerAttachmentMediaRow
              images={draftImages}
              expandedImages={draftImages}
              preparingImages={preparingImages}
              videos={videos}
              pendingSnapShotAnimations={EMPTY_SNAP_SHOT_ANIMATIONS}
              pendingSnapShotIds={EMPTY_STRING_ARRAY}
              uncommittedSnapShotIds={EMPTY_STRING_ARRAY}
              nonPersistedImageIds={EMPTY_STRING_ARRAY}
              snapShotAnimations={false}
              supportsAttachmentUploads={supportsAttachmentUploads}
              maxFileAttachmentBytes={maxFileAttachmentBytes}
              environmentId={environmentId}
              attachmentDraftTarget={composerDraftTarget}
              canOperateThread={canOperateThread}
              onCopySnapshot={async () => undefined}
              onSaveImageEdit={async () => null}
              onExpandImage={onExpandImage}
              onFileOpen={() => undefined}
              onRemoveImage={removeComposerImage}
              onRemoveFile={removeDraftFile}
            />
          ) : null}
          {hasFileList ? (
            <ComposerAttachmentFileList
              files={otherFiles}
              resolvedTheme={resolvedTheme}
              supportsAttachmentUploads={supportsAttachmentUploads}
              maxFileAttachmentBytes={maxFileAttachmentBytes}
              fileStagingLimit={fileStagingLimit}
              environmentId={environmentId}
              attachmentDraftTarget={composerDraftTarget}
              canOperateThread={canOperateThread}
              onPreviewFile={setPreviewFileId}
              onRemoveFile={removeDraftFile}
            />
          ) : null}
        </div>
      ) : null}

      <textarea
        ref={textArea}
        {...focusWithoutKeyboardPan}
        rows={1}
        dir="auto"
        value={activeText}
        disabled={disabled}
        placeholder={editDraft !== null ? gt`Edit queued message…` : gt`Message ${{ botName }}`}
        aria-label={editDraft !== null ? gt`Edit queued message` : gt`Message ${{ botName }}`}
        className="bots-input bots-textarea-smooth max-h-50 min-h-10 w-full resize-none px-2 pt-1.5 pb-1 text-base leading-6 [unicode-bidi:plaintext]"
        onChange={(event) => {
          const nextValue = event.target.value;
          if (editDraft !== null) {
            setEditDraft({ ...editDraft, text: nextValue });
          } else {
            setText(nextValue);
          }
          resize(event.target);
        }}
        onPaste={(event) => {
          if (editDraft !== null) return;
          const pastedFiles = Array.from(event.clipboardData.files);
          if (pastedFiles.length > 0) {
            event.preventDefault();
            void stageComposerAttachments(pastedFiles, { skipImageInlineChip: true });
            return;
          }
          const plainText = event.clipboardData.getData("text/plain");
          if (
            plainText.length > 0 &&
            foldPastedText(plainText, false, {
              start: event.currentTarget.selectionStart ?? activeText.length,
              end: event.currentTarget.selectionEnd ?? activeText.length,
            })
          ) {
            event.preventDefault();
          }
        }}
        onKeyDown={(event) => {
          if (event.key === "Escape") {
            if (editDraft !== null) {
              event.preventDefault();
              onCancelEditQueuedRun();
              resetHeight();
              return;
            }
            if (replyTo !== null) {
              event.preventDefault();
              onCancelReply();
              return;
            }
          }
          if (event.key === "Enter" && !event.shiftKey && !event.nativeEvent.isComposing) {
            event.preventDefault();
            void send();
          }
        }}
      />

      <div className="flex min-w-0 items-center gap-2">
        {editDraft === null ? (
          <>
            <button
              type="button"
              className="bots-pill flex size-9 shrink-0 items-center justify-center bg-bots-surface-elevated"
              onClick={() => fileInput.current?.click()}
              aria-label={gt`Attach files`}
              disabled={disabled}
            >
              <PlusIcon className="size-5 text-bots-muted" />
            </button>
            <ComposerAttachInput
              ref={fileInput}
              onPickFiles={(files) => {
                if (files.length > 0) {
                  void stageComposerAttachments(files, { skipImageInlineChip: true });
                }
              }}
            />
          </>
        ) : null}
        {showPickers ? (
          <ProviderModelPicker
            environmentId={environmentId}
            workspaceCwd={workspaceCwd}
            activeInstanceId={selectedInstanceId}
            model={selectedModel}
            lockedProvider={null}
            lockedContinuationGroupKey={lockedContinuationGroupKey}
            instanceEntries={providerInstanceEntries}
            modelOptionsByInstance={modelOptionsByInstance}
            size="sm"
            isComposerOwned
            popupAlign="start"
            disabled={disabled}
            triggerClassName="h-9 min-w-0 max-w-64 shrink rounded-full bg-bots-surface-elevated px-3 text-bots-text hover:bg-bots-surface-hover"
            triggerSuffix={effort.suffix}
            triggerDetail={effort.detail}
            effortColumn={<ComposerEffortColumn traits={traitsInput} />}
            onInstanceModelChange={handleModelPick}
          />
        ) : null}
        {hasPreparingOrUploading ? (
          <span className="shrink-0 text-xs text-bots-muted">
            <T>Uploading…</T>
          </span>
        ) : null}
        <span className="flex-1" />
        <div className="flex shrink-0 items-center gap-1.5">
          {running && canSend && editDraft === null ? (
            <button
              type="button"
              className="bots-press flex size-9 shrink-0 items-center justify-center rounded-full bg-bots-surface-elevated text-bots-muted hover:text-bots-text"
              onClick={onStop}
              aria-label={gt`Stop`}
            >
              <SquareIcon className="size-3.5 fill-current" />
            </button>
          ) : null}
          {running && !canSend && editDraft === null ? (
            <button
              type="button"
              className="bots-press bg-bot-fill text-bot-on-fill flex size-9 shrink-0 items-center justify-center rounded-full"
              onClick={onStop}
              aria-label={gt`Stop`}
            >
              <SquareIcon key="stop" className="bots-icon-pop size-3.5 fill-current" />
            </button>
          ) : (
            <button
              type="button"
              className={cn(
                "bots-press bg-bot-fill text-bot-on-fill flex size-9 shrink-0 items-center justify-center rounded-full",
                canSend ? "scale-100 opacity-100" : "scale-90 opacity-35",
              )}
              onClick={() => void send()}
              disabled={!canSend}
              aria-label={
                editDraft !== null
                  ? gt`Save queued message`
                  : running
                    ? gt`Queue message`
                    : gt`Send`
              }
            >
              {editDraft !== null ? (
                <CheckIcon key="save" className="bots-icon-pop size-4.5" />
              ) : (
                <ArrowUpIcon key="send" className="bots-icon-pop size-5" />
              )}
            </button>
          )}
        </div>
      </div>

      {previewFile !== null ? (
        <ComposerFilePreviewDialog
          file={previewFile}
          onRemove={removeDraftFile}
          onPreviewFileIdChange={setPreviewFileId}
        />
      ) : null}
    </div>
  );
}
