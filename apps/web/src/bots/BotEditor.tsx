import {
  BOT_SYSTEM_PROMPT_MAX_LENGTH,
  includesT3Instructions,
  type BotAccentColor,
  type BotAvatarShape,
  type EnvironmentId,
  type ModelSelection,
  type ProjectBot,
  type ServerProvider,
} from "@t3tools/contracts";
import { T, useGT } from "gt-react";
import { useState } from "react";

import { cn } from "~/lib/utils";
import {
  Select,
  SelectItem,
  SelectPopup,
  SelectTrigger,
  SelectValue,
} from "../components/ui/select";
import { useEnvironmentProviders } from "../state/environments";

import { BotAvatar } from "./BotAvatar";
import { BotSwitch } from "./BotSwitch";
import {
  accentFor,
  botAccentColor,
  botAvatarShape,
  driverSupportsBotPrompt,
  NEW_BOT_COLORS,
  NEW_BOT_SHAPES,
} from "./botModel";

export interface BotDraft {
  readonly name: string;
  readonly bot: ProjectBot;
  readonly modelSelection: ModelSelection | null;
}

function Section({
  title,
  children,
}: {
  readonly title: string;
  readonly children: React.ReactNode;
}) {
  return (
    <section className="flex flex-col gap-2">
      <h3 className="px-1 text-sm text-bots-muted">{title}</h3>
      {children}
    </section>
  );
}

function ModelPicker({
  providers,
  value,
  onChange,
}: {
  readonly providers: ReadonlyArray<ServerProvider>;
  readonly value: ModelSelection | null;
  readonly onChange: (value: ModelSelection) => void;
}) {
  const gt = useGT();
  const enabled = providers.filter((provider) => provider.enabled);
  const provider = enabled.find((candidate) => candidate.instanceId === value?.instanceId) ?? null;
  const label = (candidate: ServerProvider) => candidate.displayName ?? candidate.instanceId;
  const model = provider?.models.find((candidate) => candidate.slug === value?.model) ?? null;
  return (
    <div className="flex flex-col gap-2">
      <Select
        value={provider?.instanceId ?? null}
        onValueChange={(instanceId) => {
          const next = enabled.find((candidate) => candidate.instanceId === instanceId);
          const first = next?.models.find((candidate) => candidate.isDefault) ?? next?.models[0];
          if (next !== undefined && first !== undefined) {
            onChange({ instanceId: next.instanceId, model: first.slug });
          }
        }}
      >
        <SelectTrigger aria-label={gt`Provider`}>
          <SelectValue>{provider === null ? gt`Choose a provider` : label(provider)}</SelectValue>
        </SelectTrigger>
        <SelectPopup alignItemWithTrigger={false}>
          {enabled.map((candidate) => (
            <SelectItem key={candidate.instanceId} value={candidate.instanceId}>
              {label(candidate)}
            </SelectItem>
          ))}
        </SelectPopup>
      </Select>
      {provider !== null ? (
        <Select
          value={value?.model ?? null}
          onValueChange={(slug) => {
            if (typeof slug === "string")
              onChange({ instanceId: provider.instanceId, model: slug });
          }}
        >
          <SelectTrigger aria-label={gt`Model`}>
            <SelectValue>{model?.name ?? value?.model ?? gt`Choose a model`}</SelectValue>
          </SelectTrigger>
          <SelectPopup alignItemWithTrigger={false}>
            {provider.models.map((candidate) => (
              <SelectItem key={candidate.slug} value={candidate.slug}>
                {candidate.name}
              </SelectItem>
            ))}
          </SelectPopup>
        </Select>
      ) : null}
      {provider !== null && !driverSupportsBotPrompt(provider.driver) ? (
        <p className="px-1 text-xs text-bots-muted">
          <T>This provider can't take a bot's own prompt yet, so the bot will answer without it.</T>
        </p>
      ) : null}
    </div>
  );
}

/** Name, look, model and prompt. Creating a bot and editing one share it. */
export function BotEditor({
  environmentId,
  initial,
  submitLabel,
  busy,
  onSubmit,
  onCancel,
}: {
  readonly environmentId: EnvironmentId;
  readonly initial: BotDraft;
  readonly submitLabel: string;
  readonly busy: boolean;
  readonly onSubmit: (draft: BotDraft) => void;
  readonly onCancel: () => void;
}) {
  const gt = useGT();
  const providers = useEnvironmentProviders().get(environmentId) ?? [];
  const [name, setName] = useState(initial.name);
  const [shape, setShape] = useState<BotAvatarShape>(botAvatarShape(initial.bot));
  const [color, setColor] = useState<BotAccentColor>(botAccentColor(initial.bot));
  const [isMain, setIsMain] = useState(initial.bot.isMain === true);
  const [mode, setMode] = useState(initial.bot.systemPrompt.mode);
  const [includeT3, setIncludeT3] = useState(includesT3Instructions(initial.bot.systemPrompt));
  const [prompt, setPrompt] = useState(initial.bot.systemPrompt.text);
  const [modelSelection, setModelSelection] = useState(initial.modelSelection);
  const preview = { avatar: { shape, color } };
  const canSubmit = name.trim().length > 0 && !busy;

  const submit = () => {
    if (!canSubmit) return;
    onSubmit({
      name: name.trim(),
      modelSelection,
      bot: {
        ...initial.bot,
        avatar: { shape, color },
        ...(isMain ? { isMain: true } : { isMain: false }),
        systemPrompt: {
          mode,
          text: prompt,
          // Stored only when it differs from the mode's default, so the default can follow the mode.
          ...(includeT3 === (mode === "append") ? {} : { includeT3Instructions: includeT3 }),
        },
      },
    });
  };

  return (
    <form
      className="flex flex-col gap-6"
      onSubmit={(event) => {
        event.preventDefault();
        submit();
      }}
    >
      <div className="flex flex-col items-center gap-3 pt-2">
        <BotAvatar bot={preview} size={96} interactive />
        <input
          value={name}
          onChange={(event) => setName(event.target.value)}
          placeholder={gt`Bot name`}
          aria-label={gt`Bot name`}
          maxLength={200}
          dir="auto"
          className="bots-input w-full text-center text-2xl font-semibold"
        />
      </div>

      <Section title={gt`Mascot`}>
        <div className="bots-group flex flex-wrap justify-center gap-2 p-3">
          {NEW_BOT_SHAPES.map((candidate) => (
            <button
              key={candidate}
              type="button"
              onClick={() => setShape(candidate)}
              aria-pressed={shape === candidate}
              aria-label={candidate}
              className={cn(
                "rounded-2xl p-2 transition-colors",
                shape === candidate ? "bg-bots-surface-hover" : "hover:bg-bots-surface-hover",
              )}
            >
              <BotAvatar bot={{ avatar: { shape: candidate, color } }} size={40} />
            </button>
          ))}
        </div>
        <div className="bots-group flex flex-wrap justify-center gap-2.5 p-3">
          {NEW_BOT_COLORS.map((candidate) => (
            <button
              key={candidate}
              type="button"
              onClick={() => setColor(candidate)}
              aria-pressed={color === candidate}
              aria-label={candidate}
              className={cn(
                "size-8 rounded-full ring-offset-2 ring-offset-bots-surface transition-shadow",
                color === candidate && "ring-2 ring-bots-text",
              )}
              style={{ background: accentFor(candidate).fill }}
            />
          ))}
        </div>
      </Section>

      <Section title={gt`Model`}>
        <ModelPicker providers={providers} value={modelSelection} onChange={setModelSelection} />
      </Section>

      <Section title={gt`Instructions`}>
        <div className="bots-group flex flex-col gap-3 p-3">
          <div className="flex rounded-full bg-bots-bg p-1" role="radiogroup">
            {(["append", "replace"] as const).map((candidate) => (
              <button
                key={candidate}
                type="button"
                role="radio"
                aria-checked={mode === candidate}
                onClick={() => {
                  setMode(candidate);
                  setIncludeT3(candidate === "append");
                }}
                className={cn(
                  "flex-1 rounded-full px-3 py-1.5 text-sm font-medium transition-colors",
                  mode === candidate ? "bg-bots-surface-hover text-bots-text" : "text-bots-muted",
                )}
              >
                {candidate === "append"
                  ? gt({
                      context: "bot prompt mode: add to the agent's own prompt",
                    })`Add to agent prompt`
                  : gt({ context: "bot prompt mode: use only this prompt" })`Replace agent prompt`}
              </button>
            ))}
          </div>
          <textarea
            value={prompt}
            onChange={(event) => setPrompt(event.target.value)}
            maxLength={BOT_SYSTEM_PROMPT_MAX_LENGTH}
            rows={8}
            dir="auto"
            placeholder={gt`Who is this bot? What should it always do, and how should it talk?`}
            aria-label={gt`Bot instructions`}
            className="bots-field min-h-40 resize-y text-base leading-relaxed"
          />
          <label className="flex items-center gap-3 px-1">
            <span className="flex min-w-0 flex-1 flex-col">
              <span className="text-sm font-medium">
                <T>Include T3 Code's instructions</T>
              </span>
              <span className="text-xs text-bots-muted">
                <T>Delegation, pull request and tool guidance for coding agents.</T>
              </span>
            </span>
            <BotSwitch checked={includeT3} onCheckedChange={setIncludeT3} />
          </label>
        </div>
      </Section>

      <Section title={gt`Placement`}>
        <label className="bots-group flex items-center gap-3 px-4 py-3">
          <span className="flex min-w-0 flex-1 flex-col">
            <span className="text-sm font-medium">
              <T>Main bot</T>
            </span>
            <span className="text-xs text-bots-muted">
              <T>Pinned above the others. Only one bot can be the main bot.</T>
            </span>
          </span>
          <BotSwitch checked={isMain} onCheckedChange={setIsMain} />
        </label>
      </Section>

      <div className="flex gap-2">
        <button
          type="button"
          onClick={onCancel}
          className="bots-pill h-11 flex-1 bg-bots-surface text-sm font-medium"
        >
          <T>Cancel</T>
        </button>
        <button
          type="submit"
          disabled={!canSubmit}
          className="bg-bot-fill text-bot-on-fill disabled:opacity-35 h-11 flex-1 rounded-full text-sm font-semibold disabled:opacity-40"
        >
          {submitLabel}
        </button>
      </div>
    </form>
  );
}
