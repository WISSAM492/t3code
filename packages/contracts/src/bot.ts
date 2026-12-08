import * as Schema from "effect/Schema";

import { TrimmedNonEmptyString } from "./baseSchemas.ts";

export const BOT_SYSTEM_PROMPT_MAX_LENGTH = 32_000;

export const BOT_AVATAR_SHAPES = ["blob", "star", "cloud", "pebble", "squircle", "drop"] as const;
export type BotAvatarShape = (typeof BOT_AVATAR_SHAPES)[number];

export const BOT_ACCENT_COLORS = [
  "white",
  "red",
  "green",
  "blue",
  "purple",
  "amber",
  "pink",
  "teal",
  "brown",
  "gray",
] as const;
export type BotAccentColor = (typeof BOT_ACCENT_COLORS)[number];

/**
 * A trusted system prompt the server attaches to every turn of a bot's threads. `replace` swaps
 * the harness's own prompt where the provider allows it; T3 Code's instructions are included by
 * default only in `append` mode.
 */
export const SystemPromptOverride = Schema.Struct({
  mode: Schema.Literals(["append", "replace"]),
  text: Schema.String.check(Schema.isMaxLength(BOT_SYSTEM_PROMPT_MAX_LENGTH)),
  includeT3Instructions: Schema.optional(Schema.Boolean),
});
export type SystemPromptOverride = typeof SystemPromptOverride.Type;

export function includesT3Instructions(override: SystemPromptOverride | undefined): boolean {
  if (override === undefined) return true;
  return override.includeT3Instructions ?? override.mode === "append";
}

// Strings, not literals: a shell from a newer server must still decode; clients fall back.
const BotAvatarToken = TrimmedNonEmptyString.check(Schema.isMaxLength(32));

export const ProjectBot = Schema.Struct({
  avatar: Schema.Struct({ shape: BotAvatarToken, color: BotAvatarToken }),
  /** The featured bot shown above the list. */
  isMain: Schema.optional(Schema.Boolean),
  /** False mutes this bot's thread notifications on every client. */
  notifications: Schema.optional(Schema.Boolean),
  systemPrompt: SystemPromptOverride,
});
export type ProjectBot = typeof ProjectBot.Type;
