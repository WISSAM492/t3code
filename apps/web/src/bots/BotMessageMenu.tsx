import { useGT } from "gt-react";
import { CheckIcon, CopyIcon, ReplyIcon } from "lucide-react";
import { useRef, useState, type TouchEvent } from "react";

import { cn } from "~/lib/utils";
import { writeTextToClipboard } from "../hooks/useCopyToClipboard";

import { QUICK_BOT_REACTIONS, toggleMessageReaction, useMessageReactions } from "./botReactions";

const HOLD_MS = 420;
const MOVE_SLOP_PX = 8;
const EDGE_GAP_PX = 12;
const MENU_GAP_PX = 10;
const MENU_HEIGHT_PX = 168;
const MAX_LIFTED_RATIO = 0.42;
// Keeps the lifted bubble clear of the floating header.
const SAFE_TOP_PX = 64;

export interface BotMessageMenuTarget {
  readonly threadKey: string;
  readonly messageId: string;
  readonly side: "start" | "end";
  readonly copyText: string;
  readonly bubble: HTMLElement;
  readonly onReply: () => void;
}

/** Touch handlers that call `onHold` with the pressed element after a still, steady press. */
export function useLongPress(onHold: (element: HTMLElement) => void) {
  const press = useRef<{ x: number; y: number; timer: number } | null>(null);
  const held = useRef(false);
  const clear = () => {
    if (press.current !== null) window.clearTimeout(press.current.timer);
    press.current = null;
  };
  return {
    onTouchStart(event: TouchEvent<HTMLElement>) {
      const touch = event.touches[0];
      if (event.touches.length !== 1 || touch === undefined) return clear();
      const element = event.currentTarget;
      clear();
      held.current = false;
      press.current = {
        x: touch.clientX,
        y: touch.clientY,
        timer: window.setTimeout(() => {
          press.current = null;
          held.current = true;
          onHold(element);
        }, HOLD_MS),
      };
    },
    onTouchMove(event: TouchEvent<HTMLElement>) {
      const touch = event.touches[0];
      const start = press.current;
      if (start === null || touch === undefined) return;
      if (Math.hypot(touch.clientX - start.x, touch.clientY - start.y) > MOVE_SLOP_PX) clear();
    },
    onTouchEnd(event: TouchEvent<HTMLElement>) {
      clear();
      // The finger lifting after a hold would otherwise click the menu's backdrop shut.
      if (held.current) event.preventDefault();
      held.current = false;
    },
    onTouchCancel: clear,
  };
}

/**
 * Long-press menu for a message: the bubble lifts above a blurred chat with quick reactions,
 * reply, and copy, like a native messenger. The bubble shown is a still copy of the real one.
 */
export function BotMessageMenu({
  target,
  container,
  onClose,
}: {
  readonly target: BotMessageMenuTarget;
  readonly container: HTMLElement;
  readonly onClose: () => void;
}) {
  const gt = useGT();
  const reactions = useMessageReactions(target.threadKey, target.messageId);
  const [copied, setCopied] = useState(false);
  const [closing, setClosing] = useState(false);

  // Measured once on open; the chat underneath does not move while the menu is up.
  const [{ box, rect, liftedHeight, top, left, shift }] = useState(() => {
    const box = container.getBoundingClientRect();
    const rect = target.bubble.getBoundingClientRect();
    const liftedHeight = Math.min(rect.height, box.height * MAX_LIFTED_RATIO);
    const fromTop = rect.top - box.top;
    const maxTop = box.height - EDGE_GAP_PX - MENU_HEIGHT_PX - MENU_GAP_PX - liftedHeight;
    const top = Math.max(SAFE_TOP_PX, Math.min(fromTop, maxTop));
    return { box, rect, liftedHeight, top, left: rect.left - box.left, shift: fromTop - top };
  });

  const close = () => {
    if (closing) return;
    setClosing(true);
    window.setTimeout(onClose, 160);
  };
  const run = (action: () => void) => {
    action();
    close();
  };
  const copy = () => {
    if (target.copyText.trim() === "") return;
    // Falls back to execCommand: a server on a LAN address over http has no Clipboard API.
    void writeTextToClipboard(target.copyText).then(
      (didCopy) => {
        if (!didCopy) return;
        setCopied(true);
        window.setTimeout(close, 420);
      },
      () => undefined,
    );
  };

  return (
    <div
      className={cn("absolute inset-0 z-40", closing ? "bots-menu-out" : "bots-menu-in")}
      onClick={(event) => event.target === event.currentTarget && close()}
    >
      <div aria-hidden="true" className="bots-menu-backdrop pointer-events-none absolute inset-0" />
      <div
        aria-hidden="true"
        className={cn(
          "bots-menu-lift pointer-events-none absolute overflow-hidden",
          liftedHeight < rect.height && "bots-menu-lift-clipped",
        )}
        style={{
          top,
          left,
          width: rect.width,
          height: liftedHeight,
          ["--bots-lift-from" as string]: `${shift}px`,
          transformOrigin: target.side === "end" ? "100% 0" : "0 0",
        }}
        ref={(node) => {
          if (node !== null && node.childElementCount === 0) {
            node.append(target.bubble.cloneNode(true));
          }
        }}
      />
      <div
        role="menu"
        className={cn(
          "bots-menu-pop absolute flex w-60 flex-col gap-2",
          target.side === "end" ? "items-end" : "items-start",
        )}
        style={{
          top: top + liftedHeight + MENU_GAP_PX,
          ...(target.side === "end"
            ? { right: box.width - (left + rect.width) }
            : { left: Math.max(EDGE_GAP_PX, left) }),
          transformOrigin: target.side === "end" ? "100% 0" : "0 0",
        }}
      >
        <div className="bots-glass flex items-center gap-0.5 rounded-full p-1">
          {QUICK_BOT_REACTIONS.map((emoji) => (
            <button
              key={emoji}
              type="button"
              role="menuitem"
              aria-pressed={reactions.includes(emoji)}
              className={cn(
                "bots-press flex size-10 items-center justify-center rounded-full text-xl",
                reactions.includes(emoji) && "bg-bots-surface-hover",
              )}
              onClick={() =>
                run(() => toggleMessageReaction(target.threadKey, target.messageId, emoji))
              }
            >
              {emoji}
            </button>
          ))}
        </div>
        <div className="bots-glass flex w-full flex-col overflow-hidden rounded-2xl">
          <button
            type="button"
            role="menuitem"
            className="bots-menu-item"
            onClick={() => run(target.onReply)}
          >
            <span>{gt`Reply`}</span>
            <ReplyIcon className="size-4.5" />
          </button>
          {target.copyText.trim() !== "" ? (
            <button type="button" role="menuitem" className="bots-menu-item" onClick={copy}>
              <span>{copied ? gt`Copied` : gt`Copy`}</span>
              {copied ? (
                <CheckIcon className="bots-icon-pop text-bot-accent size-4.5" />
              ) : (
                <CopyIcon className="size-4.5" />
              )}
            </button>
          ) : null}
        </div>
      </div>
    </div>
  );
}
