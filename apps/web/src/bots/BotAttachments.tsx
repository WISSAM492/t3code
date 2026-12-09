import type {
  ChatAttachment,
  ChatFileAttachment,
  ChatImageAttachment,
  EnvironmentId,
  ScopedThreadRef,
} from "@t3tools/contracts";
import { videoMimeType } from "@t3tools/shared/video";
import { T, useGT } from "gt-react";
import { ChevronRightIcon, FileIcon, PlayIcon, XIcon } from "lucide-react";
import { createContext, use, useState } from "react";

import { cn } from "~/lib/utils";
import { useAssetUrlState } from "../assets/assetUrls";
import {
  buildAttachmentVideoAsset,
  buildAttachmentVideoPreview,
  type ExpandedImagePreview,
} from "../components/chat/ExpandedImagePreview";
import { AttachmentFilePreview } from "../components/files/AttachmentFilePreview";
import { AttachmentImage } from "../components/media/AttachmentImage";

import { fileBadge, fileTitle, formatFileSize } from "./botModel";

interface BotAttachmentActions {
  readonly environmentId: EnvironmentId;
  readonly onExpand: (preview: ExpandedImagePreview) => void;
  readonly onOpenFile: (attachment: ChatAttachment) => void;
}

export const BotAttachmentContext = createContext<BotAttachmentActions | null>(null);

const MEDIA_FRAME =
  "bots-press relative block overflow-hidden rounded-3xl bg-bots-surface shadow-(--bots-bubble-shadow)";
const MEDIA_SIZE = "max-h-72 w-auto max-w-[min(17rem,70vw)]";

/** A message attachment: images and videos show their content, other files open a preview. */
export function BotAttachment({ attachment }: { readonly attachment: ChatAttachment }) {
  const actions = use(BotAttachmentContext);
  if (actions !== null && attachment.type === "image") {
    return <BotImage attachment={attachment as ChatImageAttachment} actions={actions} />;
  }
  if (actions !== null && attachment.type === "file" && videoMimeType(attachment) !== null) {
    return <BotVideo attachment={attachment as ChatFileAttachment} actions={actions} />;
  }
  return (
    <BotFileCard
      attachment={attachment}
      onOpen={actions === null ? undefined : () => actions.onOpenFile(attachment)}
    />
  );
}

function BotImage({
  attachment,
  actions,
}: {
  readonly attachment: ChatImageAttachment;
  readonly actions: BotAttachmentActions;
}) {
  const gt = useGT();
  const asset = useAssetUrlState(actions.environmentId, {
    _tag: "attachment",
    attachmentId: attachment.id,
  });
  const src = asset._tag === "Success" ? asset.url : null;
  if (asset._tag === "Failure") return <BotFileCard attachment={attachment} />;
  return (
    <button
      type="button"
      className={cn(MEDIA_FRAME, "cursor-zoom-in")}
      aria-label={gt`Preview ${{ label: attachment.name }}`}
      disabled={src === null}
      onClick={() => {
        if (src === null) return;
        actions.onExpand({
          images: [{ src, name: attachment.name, mimeType: attachment.mimeType }],
          index: 0,
        });
      }}
    >
      {src === null ? (
        <span className="block h-44 w-56 max-w-[70vw]" />
      ) : (
        <AttachmentImage
          name={attachment.name}
          mimeType={attachment.mimeType}
          src={src}
          alt={attachment.name}
          decoding="async"
          loading="lazy"
          className={cn("block min-h-24 min-w-24 object-cover", MEDIA_SIZE)}
        />
      )}
    </button>
  );
}

function BotVideo({
  attachment,
  actions,
}: {
  readonly attachment: ChatFileAttachment;
  readonly actions: BotAttachmentActions;
}) {
  const gt = useGT();
  const { resource } = buildAttachmentVideoAsset(actions.environmentId, attachment);
  const asset = useAssetUrlState(actions.environmentId, resource);
  const src = asset._tag === "Success" ? asset.url : null;
  if (asset._tag === "Failure") return <BotFileCard attachment={attachment} />;
  return (
    <button
      type="button"
      className={MEDIA_FRAME}
      aria-label={gt`Play ${{ name: attachment.name }}`}
      onClick={() => {
        const preview = buildAttachmentVideoPreview(actions.environmentId, attachment);
        if (preview !== null) actions.onExpand(preview);
      }}
    >
      {src === null ? (
        <span className="block h-44 w-56 max-w-[70vw]" />
      ) : (
        // The first frame stands in for a poster; iOS only paints one when a time is given.
        <video
          src={`${src}#t=0.1`}
          preload="metadata"
          muted
          playsInline
          className={cn("block min-h-24 min-w-24 object-cover", MEDIA_SIZE)}
        />
      )}
      <span className="absolute inset-0 flex items-center justify-center">
        <span className="bots-glass flex size-12 items-center justify-center rounded-full">
          <PlayIcon className="ms-0.5 size-5 fill-current" />
        </span>
      </span>
    </button>
  );
}

function BotFileCard({
  attachment,
  onOpen,
}: {
  readonly attachment: ChatAttachment;
  readonly onOpen?: (() => void) | undefined;
}) {
  const badge = fileBadge(attachment.name, attachment.mimeType);
  const content = (
    <>
      <span className="relative flex size-11 shrink-0 flex-col items-center justify-center overflow-hidden rounded-xl bg-bots-surface-elevated">
        <span className="flex flex-1 items-center justify-center text-bots-muted">
          <FileIcon className="size-5" />
        </span>
        <span className="bg-bot-fill text-bot-on-fill flex w-full items-center justify-center py-0.5 text-4xs leading-none font-bold tracking-wide">
          {badge}
        </span>
      </span>
      <span className="flex min-w-0 flex-1 flex-col gap-0.5">
        <span
          className="truncate text-left text-base font-medium [unicode-bidi:plaintext]"
          dir="auto"
        >
          {fileTitle(attachment.name)}
        </span>
        <span className="text-xs text-bots-muted">
          {badge} · {formatFileSize(attachment.sizeBytes)}
        </span>
      </span>
      {onOpen ? <ChevronRightIcon className="size-4 shrink-0 text-bots-faint" /> : null}
    </>
  );
  const className = "bots-bubble flex min-w-0 items-center gap-3.5 rounded-3xl px-4 py-3.5";
  return onOpen ? (
    <button type="button" className={cn(className, "bots-press text-left")} onClick={onOpen}>
      {content}
    </button>
  ) : (
    <div className={className}>{content}</div>
  );
}

/** Full-screen preview for a file attachment: PDFs, documents, sheets, code and text. */
export type BotSheetFile =
  | { readonly kind: "attachment"; readonly attachment: ChatAttachment }
  /** A file in the bot's folder that a reply links to, by absolute path. */
  | { readonly kind: "workspace"; readonly path: string; readonly threadRef: ScopedThreadRef };

export function BotFileSheet({
  file,
  environmentId,
  threadRef,
  compact,
  onClose,
}: {
  readonly file: BotSheetFile;
  readonly environmentId: EnvironmentId;
  readonly threadRef: ScopedThreadRef | null;
  readonly compact: boolean;
  readonly onClose: () => void;
}) {
  const gt = useGT();
  const [actionsSlot, setActionsSlot] = useState<HTMLDivElement | null>(null);
  const name =
    file.kind === "attachment" ? file.attachment.name : (file.path.split("/").at(-1) ?? file.path);
  // Workspace files carry no type; the preview picks its viewer from the extension.
  const mimeType =
    file.kind === "attachment" ? file.attachment.mimeType : "application/octet-stream";
  return (
    <div
      className={cn(
        "fixed inset-0 z-50 flex",
        compact ? "bg-bots-bg" : "items-center justify-center bg-black/50 p-6",
      )}
      onClick={compact ? undefined : (event) => event.target === event.currentTarget && onClose()}
    >
      <div
        role="dialog"
        aria-modal="true"
        aria-label={name}
        tabIndex={-1}
        ref={(node) => node?.focus()}
        onKeyDown={(event) => {
          if (event.key === "Escape") onClose();
        }}
        className={cn(
          "bots-screen-in flex min-h-0 flex-1 flex-col bg-bots-bg text-bots-text outline-none",
          compact
            ? "bots-safe-top bots-safe-bottom"
            : "h-full max-w-5xl overflow-hidden rounded-3xl border border-bots-divider",
        )}
      >
        <header className="flex shrink-0 items-center gap-3 px-3.5 pb-3">
          <button
            type="button"
            className="bots-glass bots-press flex size-11 shrink-0 items-center justify-center rounded-full"
            onClick={onClose}
            aria-label={gt`Close`}
          >
            <XIcon className="size-5" />
          </button>
          <span className="flex min-w-0 flex-1 flex-col">
            <span className="truncate text-sm font-semibold [unicode-bidi:plaintext]" dir="auto">
              {fileTitle(name)}
            </span>
            <span className="text-xs text-bots-muted">
              {fileBadge(name, mimeType)}
              {file.kind === "attachment" ? ` · ${formatFileSize(file.attachment.sizeBytes)}` : ""}
            </span>
          </span>
          <div ref={setActionsSlot} className="flex shrink-0 items-center gap-1" />
        </header>
        <div className="relative min-h-0 flex-1 overflow-hidden" data-bots-selectable>
          {file.kind === "workspace" ? (
            <AttachmentFilePreview
              name={name}
              mimeType={mimeType}
              sizeBytes={0}
              asset={{
                environmentId,
                resource: {
                  _tag: "media-file",
                  threadId: file.threadRef.threadId,
                  path: file.path,
                },
              }}
              threadRef={file.threadRef}
              actionsTarget={actionsSlot}
            />
          ) : file.attachment.sizeBytes > 0 ? (
            <AttachmentFilePreview
              name={name}
              mimeType={mimeType}
              sizeBytes={file.attachment.sizeBytes}
              asset={{ environmentId, attachmentId: file.attachment.id }}
              {...(threadRef !== null ? { threadRef } : {})}
              actionsTarget={actionsSlot}
            />
          ) : (
            <p className="m-auto p-8 text-center text-sm text-bots-muted">
              <T>This file is empty.</T>
            </p>
          )}
        </div>
      </div>
    </div>
  );
}
