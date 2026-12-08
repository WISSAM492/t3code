import { createFileRoute, redirect } from "@tanstack/react-router";

import { BotsShell } from "../bots/BotsShell";

export const Route = createFileRoute("/bots")({
  beforeLoad: ({ context }) => {
    if (
      context.authGateState.status !== "authenticated" &&
      context.authGateState.status !== "hosted-static"
    ) {
      throw redirect({ to: "/pair", replace: true });
    }
  },
  component: BotsShell,
});
