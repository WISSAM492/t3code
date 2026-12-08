import * as NodeAssert from "node:assert/strict";
import { describe, it } from "vite-plus/test";

import {
  buildCodexAdditionalContext,
  buildCodexBotContext,
  CODEX_ADDITIONAL_CONTEXT_VALUE_MAX_BYTES,
} from "./CodexDeveloperInstructions.ts";

describe("buildCodexAdditionalContext", () => {
  describe.each([
    { model: "custom-model", modelName: "Custom 🦊 Model", reasoningEffort: "xhigh" },
  ])("with runtime $model", (runtime) => {
    it.each([{ browser: true, device: true }])(
      "keeps every entry within Codex's per-entry cap with tools %j",
      (availability) => {
        const context = buildCodexAdditionalContext(runtime, availability);

        for (const [key, entry] of Object.entries(context)) {
          // Codex counts ceil(UTF-8 bytes / 4) tokens, excluding keys and wrappers.
          const bytes = Buffer.byteLength(entry.value, "utf8");
          const limit = CODEX_ADDITIONAL_CONTEXT_VALUE_MAX_BYTES;
          NodeAssert.ok(
            bytes <= limit,
            `${key}: ${bytes} UTF-8 bytes exceeds Codex's ${limit}-byte per-entry cap by ${bytes - limit} bytes; split the instructions into separate entries to avoid silent truncation`,
          );
        }
      },
    );
  });
});

describe("buildCodexBotContext", () => {
  it("splits a long bot prompt into ordered entries under the cap without breaking a character", () => {
    // Arabic letters are two bytes and the emoji four, so a byte split would land mid-character.
    const text = "أجب بالعربية 🦊 ".repeat(600);
    const context = buildCodexBotContext({ mode: "append", text });
    const entries = Object.entries(context);
    NodeAssert.ok(entries.length > 1);
    for (const [, entry] of entries) {
      NodeAssert.ok(
        Buffer.byteLength(entry.value, "utf8") <= CODEX_ADDITIONAL_CONTEXT_VALUE_MAX_BYTES,
      );
      NodeAssert.equal(entry.kind, "application");
    }
    NodeAssert.deepEqual(
      entries.map(([key]) => key),
      entries.map((_, index) => `t3_code_bot_${String(index + 1).padStart(2, "0")}`),
    );
    NodeAssert.equal(
      entries.map(([, entry]) => entry.value).join(""),
      `<bot_instructions>\n${text.trim()}\n</bot_instructions>`,
    );
  });

  it("adds nothing for an empty prompt", () => {
    NodeAssert.deepEqual(buildCodexBotContext({ mode: "replace", text: "  " }), {});
  });
});
