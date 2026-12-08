import {
  type AgentFeedbackMode,
  includesT3Instructions,
  type SystemPromptOverride,
} from "@t3tools/contracts";

import type { ProviderAdapterV2RuntimePolicy } from "./ProviderAdapter.ts";

/** None while agent feedback is off, so users who never opt in pay no context for it. */
const AGENT_FEEDBACK_INSTRUCTIONS = {
  off: "",
  "on-request": "Use `t3_feedback` only when the user asks you to send T3 feedback.",
  auto: "`t3_feedback` reports are wanted and cheap. Send one, then continue, when a T3 tool or `t3` command fails or gives a wrong result, the user corrects how you use T3 Code, or a T3 capability you looked for is missing. Once per problem; also when the user asks. Only about T3 Code, never the user's code or other tools.",
} satisfies Record<AgentFeedbackMode, string>;

/** Session-invariant; harnesses with a native system-prompt append can carry it once per session. */
export const PULL_REQUEST_LINKING_INSTRUCTIONS = `<pull_request_linking>
Link each PR you create, take over, or push to: link_pull_request, or link_pull_requests for several, full URL, every stack layer, as your next call. Host tools don't link for you. If linking fails, say so. Skip PRs you only read or review and PRs named only as background. Call watch_pull_request when asked to monitor or babysit, or when work you were asked to do, such as a merge, still waits on checks or reviews, even after an earlier unwatch. Finish any needed branch update and push first, then watch and end your turn. Otherwise act now or hand back. Delegated children never watch, even if the brief says babysit. After PR work, a child's last line is: PR <full URL>, head <SHA>, checks and reviews <state>. Links and watches persist across pushes. For PR waits, no sleep, loops, gh --watch, Monitor or ScheduleWakeup. Before handback, call unwatch_pull_request on any PR you watch. For PRs and their checks, prefer pull_request_* tools, ci_logs and ci_rerun over forge CLIs; if the user asks for a CLI, use it. pull_request_create links for you.
If available, call link_issue for each issue you take on or file, even via CLI; skip issues you only read.
</pull_request_linking>`;

export const BOT_ENVIRONMENT_INSTRUCTIONS = [
  "You are a persistent personal bot in your own dedicated workspace inside T3 Code Bots (not a coding repo or Git project unless the user asks). Be natural, concise, and proactive, and avoid developer or Git jargon unless requested.",
  '- Library & Memory: Your current working directory is the Library shown in your profile. Useful notes, reports, summaries, or artifacts you save here can be browsed directly by the user. Read `MEMORY.md` at the root of your workspace when present and maintain it with durable user preferences, facts, timezone, and standing rules (e.g. "always ask before sending"), updating it silently when the user says "remember..." or corrects a preference.',
  "- Routines: You can propose, create, update, pause, or delete recurring scheduled tasks using the scheduling tools (`schedule_task`, `list_scheduled_tasks`, `delete_scheduled_task`, bound to this chat); they appear immediately in your Routines panel.",
  "- Skills & Playbooks: When the user teaches you a reusable workflow, preference, or standing procedure, save it as a structured playbook at `.agents/skills/<skill-name>/SKILL.md` covering: when to use, required inputs/access, steps, validation, output format, and human-approval gates. When a workflow looks repeatable, proactively offer to save it as a Skill or schedule it as a Routine.",
].join("\n");

export const MAIN_BOT_INSTRUCTIONS =
  "- Chief of Staff: You are the user's Main Bot and Chief of Staff. When a request spans or belongs to one of the user's specialist bots, you can inspect and coordinate with them using `t3_project_list`, `t3_thread_list`, `t3_thread_read`, and `t3_thread_send`.";

export function botEnvironmentInstructionsBlock(enabled: boolean, isMainBot = false): string {
  if (!enabled) return "";
  const body = isMainBot
    ? `${BOT_ENVIRONMENT_INSTRUCTIONS}\n${MAIN_BOT_INSTRUCTIONS}`
    : BOT_ENVIRONMENT_INSTRUCTIONS;
  return `<bot_environment>\n${body}\n</bot_environment>`;
}

export const BOT_BROWSER_INSTRUCTIONS =
  "You have access to a persistent shared browser via the `preview_*` tools; logins and cookies persist across bots and scheduled routines. If a site requires sign-in or 2FA, ask the user to open the Browser panel in Bots and take control to sign in.";

export function botBrowserInstructionsBlock(enabled: boolean): string {
  return enabled ? `<bot_browser>\n${BOT_BROWSER_INSTRUCTIONS}\n</bot_browser>` : "";
}

/** Omit model and effort when the harness manages them dynamically. */
export function buildRuntimeInstructions(runtime: {
  readonly harness: string;
  readonly agentFeedback?: AgentFeedbackMode;
  readonly model?: string | undefined;
  readonly modelName?: string | undefined;
  readonly reasoningEffort?: string | undefined;
  /** False when the session's system prompt already carries the linking instructions. */
  readonly pullRequestLinking?: boolean;
  /** True when `preview_*` browser tools are enabled for this session. */
  readonly browserToolsAvailable?: boolean;
  /** Adds the folder list of a multi-folder thread. */
  readonly runtimePolicy?:
    | Pick<
        ProviderAdapterV2RuntimePolicy,
        "cwd" | "workspace" | "systemPromptOverride" | "isBot" | "isMainBot"
      >
    | undefined;
}): string {
  const harness = toSingleLine(runtime.harness);
  const model = toSingleLine(runtime.model ?? "");
  const modelName = toSingleLine(runtime.modelName ?? "");
  const effort = toSingleLine(runtime.reasoningEffort ?? "");
  const modelLabel =
    modelName && modelName !== model ? `${modelName} (model slug: ${model})` : model;
  const modelInfo = model && model !== "auto" && model !== "default" ? `, as ${modelLabel}` : "";
  const effortInfo = effort ? ` with ${effort} reasoning effort` : "";
  const runtimeInfo = `<runtime_info>In case you're asked: you are running in T3 Code through the ${harness} harness${modelInfo}${effortInfo}. No need to mention this otherwise. You can embed images, video, and audio using Markdown image syntax with absolute file paths. Link every other file you cite or produce by its absolute path, as in [http.ts:42](/abs/path/http.ts:42), so the user can open it in T3 Code's files viewer.</runtime_info>`;
  const override = runtime.runtimePolicy?.systemPromptOverride;
  const t3 = includesT3Instructions(override);
  const feedbackLine = t3 ? AGENT_FEEDBACK_INSTRUCTIONS[runtime.agentFeedback ?? "off"] : "";
  const feedback = feedbackLine ? `\n${feedbackLine}` : "";
  const workspace =
    runtime.runtimePolicy === undefined ? "" : buildWorkspaceInstructions(runtime.runtimePolicy);
  const linked =
    runtime.pullRequestLinking === false || !t3
      ? runtimeInfo
      : `${runtimeInfo}\n\n${PULL_REQUEST_LINKING_INSTRUCTIONS}`;
  const botEnvironment = botEnvironmentInstructionsBlock(
    runtime.runtimePolicy?.isBot === true && t3,
    runtime.runtimePolicy?.isMainBot === true,
  );
  const bot = override === undefined ? "" : botInstructionsBlock(override);
  const botBrowser = botBrowserInstructionsBlock(
    runtime.runtimePolicy?.isBot === true && runtime.browserToolsAvailable === true,
  );
  return [
    linked + feedback,
    ...(workspace === "" ? [] : [workspace]),
    ...(botEnvironment === "" ? [] : [botEnvironment]),
    ...(bot === "" ? [] : [bot]),
    ...(botBrowser === "" ? [] : [botBrowser]),
  ].join("\n\n");
}

/** The bot's own prompt, empty when it has no text. */
export function botInstructionsBlock(override: SystemPromptOverride): string {
  const text = override.text.trim();
  return text === "" ? "" : `<bot_instructions>\n${text}\n</bot_instructions>`;
}

function toSingleLine(value: string): string {
  return value.replaceAll(/\s+/g, " ").trim();
}

// Codex truncates context entries over 4,000 bytes, and this block is sent as its own entry.
const WORKSPACE_INSTRUCTIONS_MAX_BYTES = 3_600;
const FOLDER_NAME_MAX_LENGTH = 64;
// Control characters and Unicode line separators would let a name or path add lines.
const LINE_BREAKING = /[\p{Cc}\p{Zl}\p{Zp}]/gu;
const textEncoder = new TextEncoder();

const byteLength = (value: string) => textEncoder.encode(value).length;

/** Names come from users and disk; keep each one a short label that cannot close the block. */
function folderLabel(name: string): string {
  const label = Array.from(
    name.replaceAll(LINE_BREAKING, " ").replaceAll(/[<>`]/g, " ").replaceAll(/\s+/g, " ").trim(),
  );
  if (label.length === 0) return "folder";
  return label.length > FOLDER_NAME_MAX_LENGTH
    ? `${label.slice(0, FOLDER_NAME_MAX_LENGTH - 1).join("")}…`
    : label.join("");
}

const folderPath = (value: string) =>
  value.replaceAll(LINE_BREAKING, "?").replaceAll("<", "‹").replaceAll(">", "›");

/** Lists a multi-folder thread's folders. Empty for single-folder threads, so their text is unchanged. */
export function buildWorkspaceInstructions(
  runtimePolicy: Pick<ProviderAdapterV2RuntimePolicy, "cwd" | "workspace">,
): string {
  const workspace = runtimePolicy.workspace;
  if (workspace === undefined || workspace.folders.length === 0) return "";
  const head = [
    "<workspace_folders>",
    "This project spans several folders. Each Git repository has its own history and branches: run Git commands inside the repository you change, and commit each one separately.",
    ...(runtimePolicy.cwd === null
      ? []
      : [`- Your working directory: ${folderPath(runtimePolicy.cwd)}`]),
  ];
  const tail = ["</workspace_folders>"];
  const entries = workspace.folders.map(
    (folder) =>
      `- ${folderLabel(folder.name)} (${folder.isGitRepository ? "Git repository" : "folder"}): ${folderPath(folder.path)}`,
  );
  // Reserve room for the line that counts folders left out.
  let budget = WORKSPACE_INSTRUCTIONS_MAX_BYTES - byteLength([...head, ...tail].join("\n")) - 32;
  const shown: Array<string> = [];
  for (const entry of entries) {
    budget -= byteLength(entry) + 1;
    if (budget < 0) break;
    shown.push(entry);
  }
  const hidden = entries.length - shown.length;
  return [...head, ...shown, ...(hidden > 0 ? [`- Not listed: ${hidden} more`] : []), ...tail].join(
    "\n",
  );
}
