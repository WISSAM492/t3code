import { useSyncExternalStore } from "react";

const STORAGE_KEY = "t3code:bots-message-reactions";

export const QUICK_BOT_REACTIONS = ["😂", "👍", "❤️", "👎", "🎉"] as const;
export const EXTRA_BOT_REACTIONS = ["🔥", "👀", "🤯", "🙏", "💯", "🤔", "✨", "👏"] as const;

type ReactionMap = Readonly<Record<string, ReadonlyArray<string>>>;

const EMPTY_REACTIONS: ReadonlyArray<string> = [];
const listeners = new Set<() => void>();
let cache: ReactionMap | null = null;

function readStore(): ReactionMap {
  if (cache !== null) return cache;
  try {
    const raw = window.localStorage.getItem(STORAGE_KEY);
    if (raw === null) {
      cache = {};
      return cache;
    }
    const parsed: unknown = JSON.parse(raw);
    if (typeof parsed !== "object" || parsed === null || Array.isArray(parsed)) {
      cache = {};
      return cache;
    }
    const clean: Record<string, ReadonlyArray<string>> = {};
    for (const [key, value] of Object.entries(parsed)) {
      if (Array.isArray(value)) {
        const emojis = value.filter(
          (item): item is string => typeof item === "string" && item !== "",
        );
        if (emojis.length > 0) clean[key] = emojis;
      }
    }
    cache = clean;
    return cache;
  } catch {
    cache = {};
    return cache;
  }
}

function writeStore(next: ReactionMap) {
  cache = next;
  try {
    window.localStorage.setItem(STORAGE_KEY, JSON.stringify(next));
  } catch {
    // Storage may be unavailable in private browsing modes.
  }
  for (const listener of listeners) listener();
}

function reactionKey(threadKey: string, messageId: string): string {
  return `${threadKey}:${messageId}`;
}

function subscribe(listener: () => void): () => void {
  listeners.add(listener);
  const onStorage = (event: StorageEvent) => {
    if (event.key !== STORAGE_KEY) return;
    cache = null;
    listener();
  };
  window.addEventListener("storage", onStorage);
  return () => {
    listeners.delete(listener);
    window.removeEventListener("storage", onStorage);
  };
}

export function useMessageReactions(threadKey: string, messageId: string): ReadonlyArray<string> {
  const key = reactionKey(threadKey, messageId);
  return useSyncExternalStore(
    subscribe,
    () => readStore()[key] ?? EMPTY_REACTIONS,
    () => EMPTY_REACTIONS,
  );
}

export function toggleMessageReaction(threadKey: string, messageId: string, emoji: string): void {
  const key = reactionKey(threadKey, messageId);
  const current = readStore();
  const existing = current[key] ?? EMPTY_REACTIONS;
  const nextList = existing.includes(emoji)
    ? existing.filter((item) => item !== emoji)
    : [...existing, emoji];
  const next: Record<string, ReadonlyArray<string>> = { ...current };
  if (nextList.length === 0) {
    delete next[key];
  } else {
    next[key] = nextList;
  }
  writeStore(next);
}
