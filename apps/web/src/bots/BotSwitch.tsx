import { Switch as SwitchPrimitive } from "@base-ui/react/switch";

import { cn } from "~/lib/utils";

/** Bot-scoped iOS-style switch tinted by the active bot's accent color. */
export function BotSwitch({ className, ...props }: SwitchPrimitive.Root.Props) {
  return (
    <SwitchPrimitive.Root
      data-slot="bot-switch"
      className={cn(
        "inline-flex h-7.5 w-13.5 shrink-0 cursor-pointer items-center rounded-full p-0.5 outline-none focus-visible:ring-2 focus-visible:ring-inset focus-visible:ring-bot-accent data-checked:bg-bot-accent data-unchecked:bg-bots-switch-off data-disabled:cursor-not-allowed data-disabled:opacity-50",
        className,
      )}
      {...props}
    >
      <SwitchPrimitive.Thumb className="bots-switch-thumb pointer-events-none block h-6.5 w-7 shrink-0 rounded-full bg-white shadow-xs data-checked:translate-x-5.5" />
    </SwitchPrimitive.Root>
  );
}
