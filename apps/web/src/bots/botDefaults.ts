import {
  DEFAULT_RUNTIME_MODE,
  type ModelSelection,
  type ProjectId,
  type RuntimeMode,
} from "@t3tools/contracts";
import type { ServerSettings } from "@t3tools/contracts/settings";
import { resolveProjectSettings } from "@t3tools/shared/projectSettings";

/** What a bot's new conversation starts with: its own model, else the environment's default. */
export function resolveBotDefaults(
  settings: ServerSettings | null,
  projectId: ProjectId,
): { readonly modelSelection: ModelSelection | null; readonly runtimeMode: RuntimeMode } {
  if (settings === null) return { modelSelection: null, runtimeMode: DEFAULT_RUNTIME_MODE };
  const resolved = resolveProjectSettings(settings, projectId).settings;
  return {
    modelSelection: resolved.defaultModelSelection ?? settings.defaultModelSelection,
    runtimeMode: resolved.defaultRuntimeMode,
  };
}
