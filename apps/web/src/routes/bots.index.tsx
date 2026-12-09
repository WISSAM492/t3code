import { createFileRoute } from "@tanstack/react-router";

import { BotsHome } from "../bots/BotsHome";

export const Route = createFileRoute("/bots/")({
  component: BotsHome,
});
