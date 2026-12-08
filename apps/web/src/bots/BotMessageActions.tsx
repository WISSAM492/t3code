import { Popover as PopoverPrimitive } from "@base-ui/react/popover";
import { useGT } from "gt-react";
import { CheckIcon, CopyIcon, ReplyIcon, SmileIcon, SmilePlusIcon } from "lucide-react";
import { useState } from "react";

import { cn } from "~/lib/utils";
import { writeTextToClipboard } from "../hooks/useCopyToClipboard";

import {
  EXTRA_BOT_REACTIONS,
  QUICK_BOT_REACTIONS,
  toggleMessageReaction,
  useMessageReactions,
} from "./botReactions";

function ReactionPickerPopup({
  threadKey,
  messageId,
  reactions,
  onPicked,
}: {
  readonly threadKey: string;
  readonly messageId: string;
  readonly reactions: ReadonlyArray<string>;
  readonly onPicked: () => void;
}) {
  const gt = useGT();
  const [expanded, setExpanded] = useState(false);

  const pick = (emoji: string) => {
    toggleMessageReaction(threadKey, messageId, emoji);
    onPicked();
  };

  return (
    <div className="flex flex-col gap-1.5 p-1.5">
      <div className="flex items-center gap-0.5">
        {QUICK_BOT_REACTIONS.map((emoji) => {
          const active = reactions.includes(emoji);
          return (
            <button
              key={emoji}
              type="button"
              onClick={() => pick(emoji)}
              aria-label={gt`React with ${{ emoji }}`}
              aria-pressed={active}
              className={cn(
                "bots-press flex size-9 items-center justify-center rounded-full text-lg leading-none transition-transform hover:scale-120",
                active && "bg-bots-surface-hover",
              )}
            >
              {emoji}
            </button>
          );
        })}
        <button
          type="button"
          onClick={() => setExpanded((open) => !open)}
          aria-label={gt`More reactions`}
          aria-expanded={expanded}
          className={cn(
            "bots-pill flex size-9 items-center justify-center text-bots-muted hover:text-bots-text",
            expanded && "bg-bots-surface-hover text-bots-text",
          )}
        >
          <SmilePlusIcon className="size-4.5" />
        </button>
      </div>
      {expanded ? (
        <div className="grid grid-cols-4 gap-0.5 border-t border-bots-divider pt-1.5">
          {EXTRA_BOT_REACTIONS.map((emoji) => {
            const active = reactions.includes(emoji);
            return (
              <button
                key={emoji}
                type="button"
                onClick={() => pick(emoji)}
                aria-label={gt`React with ${{ emoji }}`}
                aria-pressed={active}
                className={cn(
                  "bots-press flex size-9 items-center justify-center rounded-full text-lg leading-none transition-transform hover:scale-120",
                  active && "bg-bots-surface-hover",
                )}
              >
                {emoji}
              </button>
            );
          })}
        </div>
      ) : null}
    </div>
  );
}

/** Corner reaction badge resting on the top edge of a bubble; clicking opens the picker or toggles. */
export function BotReactionBadge({
  threadKey,
  messageId,
  side,
}: {
  readonly threadKey: string;
  readonly messageId: string;
  readonly side: "left" | "right";
}) {
  const gt = useGT();
  const reactions = useMessageReactions(threadKey, messageId);
  const [open, setOpen] = useState(false);

  if (reactions.length === 0) return null;

  return (
    <PopoverPrimitive.Root open={open} onOpenChange={setOpen}>
      <PopoverPrimitive.Trigger
        aria-label={gt`Message reactions`}
        className={cn(
          "bots-glass bots-press bots-react-pop absolute -top-3.5 z-1 flex h-8 items-center justify-center rounded-full text-base leading-none",
          reactions.length === 1 ? "w-8" : "gap-1 px-2.5",
          side === "right" ? "right-3" : "left-3",
        )}
      >
        {reactions.map((emoji) => (
          <span key={emoji}>{emoji}</span>
        ))}
      </PopoverPrimitive.Trigger>
      <PopoverPrimitive.Portal>
        <PopoverPrimitive.Positioner
          side="top"
          align={side === "right" ? "end" : "start"}
          sideOffset={6}
          collisionPadding={12}
          className="z-50"
        >
          <PopoverPrimitive.Popup className="bots-shell bots-glass bots-popover-pop origin-(--transform-origin) rounded-3xl text-bots-text">
            <ReactionPickerPopup
              threadKey={threadKey}
              messageId={messageId}
              reactions={reactions}
              onPicked={() => setOpen(false)}
            />
          </PopoverPrimitive.Popup>
        </PopoverPrimitive.Positioner>
      </PopoverPrimitive.Portal>
    </PopoverPrimitive.Root>
  );
}

/** Hover/tap action rail beside a message bubble: react, reply, and copy. */
export function BotMessageActionRail({
  threadKey,
  messageId,
  side,
  copyText,
  revealed,
  onReply,
}: {
  readonly threadKey: string;
  readonly messageId: string;
  readonly side: "left" | "right";
  readonly copyText: string;
  readonly revealed: boolean;
  readonly onReply: () => void;
}) {
  const gt = useGT();
  const reactions = useMessageReactions(threadKey, messageId);
  const [pickerOpen, setPickerOpen] = useState(false);
  const [copied, setCopied] = useState(false);

  const copy = () => {
    if (copyText.trim() === "") return;
    void writeTextToClipboard(copyText).then(
      (didCopy) => {
        if (!didCopy) return;
        setCopied(true);
        window.setTimeout(() => setCopied(false), 1_400);
      },
      () => undefined,
    );
  };

  const reactButton = (
    <PopoverPrimitive.Root open={pickerOpen} onOpenChange={setPickerOpen}>
      <PopoverPrimitive.Trigger
        aria-label={gt`Add reaction`}
        className={cn(
          "bots-pill flex size-8 items-center justify-center text-bots-muted hover:text-bots-text",
          pickerOpen && "bg-bots-surface-hover text-bots-text",
        )}
      >
        <SmileIcon className="size-4" />
      </PopoverPrimitive.Trigger>
      <PopoverPrimitive.Portal>
        <PopoverPrimitive.Positioner
          side="bottom"
          align={side === "right" ? "start" : "end"}
          sideOffset={6}
          collisionPadding={12}
          className="z-50"
        >
          <PopoverPrimitive.Popup className="bots-shell bots-glass bots-popover-pop origin-(--transform-origin) rounded-3xl text-bots-text">
            <ReactionPickerPopup
              threadKey={threadKey}
              messageId={messageId}
              reactions={reactions}
              onPicked={() => setPickerOpen(false)}
            />
          </PopoverPrimitive.Popup>
        </PopoverPrimitive.Positioner>
      </PopoverPrimitive.Portal>
    </PopoverPrimitive.Root>
  );

  const replyButton = (
    <button
      type="button"
      onClick={onReply}
      aria-label={gt`Reply to message`}
      className="bots-pill flex size-8 items-center justify-center text-bots-muted hover:text-bots-text"
    >
      <ReplyIcon className="size-4" />
    </button>
  );

  const copyButton =
    copyText.trim() !== "" ? (
      <button
        type="button"
        onClick={copy}
        aria-label={copied ? gt`Copied` : gt`Copy message`}
        className="bots-pill flex size-8 items-center justify-center text-bots-muted hover:text-bots-text"
      >
        {copied ? (
          <CheckIcon className="bots-icon-pop text-bot-accent size-4" />
        ) : (
          <CopyIcon className="size-4" />
        )}
      </button>
    ) : null;

  const visible = pickerOpen || revealed;

  return (
    <div
      data-open={visible ? "" : undefined}
      className={cn(
        "flex shrink-0 items-center gap-0.5 self-center transition-opacity duration-150",
        visible
          ? "opacity-100"
          : "opacity-0 group-hover/msg:opacity-100 group-focus-within/msg:opacity-100",
      )}
    >
      {side === "right" ? (
        <>
          {reactButton}
          {replyButton}
          {copyButton}
        </>
      ) : (
        <>
          {copyButton}
          {replyButton}
          {reactButton}
        </>
      )}
    </div>
  );
}
