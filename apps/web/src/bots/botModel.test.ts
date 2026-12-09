import type { OrchestrationV2ProjectedTurnItem } from "@t3tools/contracts";
import * as DateTime from "effect/DateTime";
import { describe, expect, it } from "vite-plus/test";

import {
  botAccentColor,
  buildBotTimeline,
  buildReplyExcerpt,
  classifyBotActivityItem,
  deriveBotLiveActivity,
  fileBadge,
  formatBotReplyMessage,
  latestMessagePreview,
  parseBotReplyMessage,
  previewText,
  withoutContextReferences,
} from "./botModel";

const at = (iso: string) => DateTime.makeUnsafe(iso);

function item(
  type: "user_message" | "assistant_message" | "reasoning" | "error",
  id: string,
  iso: string,
  text = "hi",
): OrchestrationV2ProjectedTurnItem {
  return {
    item: {
      type,
      id,
      text,
      startedAt: at(iso),
      updatedAt: at(iso),
      streaming: false,
      attachments: [],
    },
  } as unknown as OrchestrationV2ProjectedTurnItem;
}

describe("buildBotTimeline", () => {
  it("keeps messages and provider errors, with a divider per day and per long pause", () => {
    const rows = buildBotTimeline([
      item("user_message", "a", "2026-12-05T10:00:00Z"),
      item("reasoning", "r", "2026-12-05T10:00:05Z"),
      item("assistant_message", "b", "2026-12-05T10:00:10Z"),
      item("assistant_message", "empty", "2026-12-05T10:00:11Z", "  "),
      item("error", "failed", "2026-12-05T10:00:12Z"),
      item("user_message", "c", "2026-12-05T12:00:00Z"),
      item("user_message", "d", "2026-12-06T12:00:00Z"),
    ]);
    expect(
      rows.map((row) =>
        row.kind === "divider" ? "|" : row.kind === "notice" ? row.notice.id : row.message.id,
      ),
    ).toEqual(["|", "a", "b", "failed", "|", "c", "|", "d"]);
  });
});

describe("latestMessagePreview", () => {
  it("shows the newest message with words, not the conversation title", () => {
    expect(
      latestMessagePreview([
        item("user_message", "u", "2026-12-05T10:00:00Z", "make a bot"),
        item("assistant_message", "a", "2026-12-05T10:00:10Z", "**Done.** Meet *Joker*."),
        item("assistant_message", "files", "2026-12-05T10:00:20Z", "  "),
      ]),
    ).toBe("Done. Meet Joker.");
    expect(
      latestMessagePreview([
        item("user_message", "u", "2026-12-05T10:00:00Z", formatBotReplyMessage("old", "thanks!")),
      ]),
    ).toBe("thanks!");
    expect(latestMessagePreview([])).toBeNull();
  });
});

describe("bot presentation helpers", () => {
  it("falls back for a color a newer server sends", () => {
    expect(botAccentColor({ avatar: { shape: "blob", color: "chartreuse" } })).toBe("gray");
    expect(botAccentColor({ avatar: { shape: "blob", color: "red" } })).toBe("red");
  });

  it("turns markdown into a one-line preview", () => {
    expect(previewText("**Done**\n\nSee [the report](https://x.test) and `clamp`")).toBe(
      "Done See the report and clamp",
    );
  });

  it("drops the composer's context links, which the attachment card already shows", () => {
    expect(
      withoutContextReferences(
        "[EE321-Exp6-FM-Guide.pdf](t3-context://v1/file/file_11b2) Here is the lab guide",
      ),
    ).toBe("Here is the lab guide");
    expect(withoutContextReferences("See [docs](https://x.test)")).toBe(
      "See [docs](https://x.test)",
    );
  });

  it("labels files by extension, then by type", () => {
    expect(fileBadge("EE321-Exp6.pdf", "application/pdf")).toBe("PDF");
    expect(fileBadge("notes", "text/plain")).toBe("TXT");
  });

  it("formats and parses single-line quote replies cleanly", () => {
    const excerpt = buildReplyExcerpt("**الـ Precision Rectifier**\nيشيل الجزء السالب");
    expect(excerpt).toBe("الـ Precision Rectifier يشيل الجزء السالب");
    const wire = formatBotReplyMessage(excerpt, "طيب والفلتر بعده؟");
    expect(wire).toBe("> الـ Precision Rectifier يشيل الجزء السالب\n\nطيب والفلتر بعده؟");
    expect(parseBotReplyMessage(wire)).toEqual({
      quote: "الـ Precision Rectifier يشيل الجزء السالب",
      body: "طيب والفلتر بعده؟",
    });
    expect(parseBotReplyMessage("normal message without quote")).toEqual({
      quote: null,
      body: "normal message without quote",
    });
  });
});

function projectedItem(fields: Record<string, unknown>): OrchestrationV2ProjectedTurnItem {
  return {
    item: {
      id: "item-1",
      status: "running",
      startedAt: at("2026-12-08T01:00:00Z"),
      updatedAt: at("2026-12-08T01:00:00Z"),
      ...fields,
    },
  } as unknown as OrchestrationV2ProjectedTurnItem;
}

describe("deriveBotLiveActivity", () => {
  it("classifies reasoning, browser, web, file, command, routine, delegation, and fallback tools", () => {
    expect(
      classifyBotActivityItem(projectedItem({ type: "reasoning", text: "", streaming: true }).item),
    ).toBe("thinking");
    expect(
      classifyBotActivityItem(
        projectedItem({ type: "dynamic_tool", toolName: "mcp_t3-code_preview_open" }).item,
      ),
    ).toBe("opening_browser");
    expect(
      classifyBotActivityItem(
        projectedItem({ type: "dynamic_tool", toolName: "preview_navigate" }).item,
      ),
    ).toBe("opening_browser");
    expect(
      classifyBotActivityItem(
        projectedItem({ type: "dynamic_tool", toolName: "preview_snapshot" }).item,
      ),
    ).toBe("using_browser");
    expect(
      classifyBotActivityItem(
        projectedItem({ type: "dynamic_tool", toolName: "preview_act" }).item,
      ),
    ).toBe("using_browser");
    expect(classifyBotActivityItem(projectedItem({ type: "web_search" }).item)).toBe(
      "searching_web",
    );
    expect(
      classifyBotActivityItem(projectedItem({ type: "dynamic_tool", toolName: "search_web" }).item),
    ).toBe("searching_web");
    expect(classifyBotActivityItem(projectedItem({ type: "file_change" }).item)).toBe(
      "editing_files",
    );
    expect(
      classifyBotActivityItem(projectedItem({ type: "dynamic_tool", toolName: "write_file" }).item),
    ).toBe("editing_files");
    expect(classifyBotActivityItem(projectedItem({ type: "file_search" }).item)).toBe(
      "reading_files",
    );
    expect(
      classifyBotActivityItem(projectedItem({ type: "dynamic_tool", toolName: "read_file" }).item),
    ).toBe("reading_files");
    expect(classifyBotActivityItem(projectedItem({ type: "command_execution" }).item)).toBe(
      "running_command",
    );
    expect(
      classifyBotActivityItem(
        projectedItem({ type: "dynamic_tool", toolName: "schedule_task" }).item,
      ),
    ).toBe("updating_routines");
    expect(
      classifyBotActivityItem(
        projectedItem({ type: "dynamic_tool", toolName: "mcp_t3-code_delegate_task" }).item,
      ),
    ).toBe("coordinating_task");
    expect(classifyBotActivityItem(projectedItem({ type: "subagent" }).item)).toBe(
      "coordinating_task",
    );
    expect(
      classifyBotActivityItem(
        projectedItem({ type: "dynamic_tool", toolName: "custom_mystery_tool" }).item,
      ),
    ).toBe("working");
  });

  it("shows activity for a running turn except while reply text streams", () => {
    const userMsg = item("user_message", "u1", "2026-12-08T01:00:00Z", "check x.com");
    expect(deriveBotLiveActivity({ items: [userMsg], running: false })).toBeNull();
    expect(deriveBotLiveActivity({ items: [userMsg], running: true })).toEqual({
      kind: "thinking",
    });

    const browserOpen = projectedItem({
      id: "t1",
      type: "dynamic_tool",
      toolName: "preview_open",
      status: "running",
    });
    expect(deriveBotLiveActivity({ items: [userMsg, browserOpen], running: true })).toEqual({
      kind: "opening_browser",
    });

    const streamingAssistant = projectedItem({
      id: "a1",
      type: "assistant_message",
      text: "Here is what I found",
      streaming: true,
      status: "running",
    });
    expect(
      deriveBotLiveActivity({
        items: [
          userMsg,
          { ...browserOpen, item: { ...browserOpen.item, status: "completed" } },
          streamingAssistant,
        ],
        running: true,
        latestAssistantHasText: true,
      }),
    ).toBeNull();

    const midTurnSearch = projectedItem({
      id: "t2",
      type: "web_search",
      status: "running",
    });
    expect(
      deriveBotLiveActivity({
        items: [userMsg, streamingAssistant, midTurnSearch],
        running: true,
        latestAssistantHasText: true,
      }),
    ).toEqual({ kind: "searching_web" });

    // The bot said what it is about to do and is still working: it is thinking, not done.
    const finishedAssistant = projectedItem({
      id: "a2",
      type: "assistant_message",
      text: "Creating the new bot now.",
      streaming: false,
      status: "completed",
    });
    expect(
      deriveBotLiveActivity({
        items: [userMsg, finishedAssistant],
        running: true,
        latestAssistantHasText: true,
      }),
    ).toEqual({ kind: "thinking" });
  });
});
