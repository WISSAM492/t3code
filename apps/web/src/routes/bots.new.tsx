import { createFileRoute } from "@tanstack/react-router";

import { NewBotScreen } from "../bots/NewBotScreen";

export const Route = createFileRoute("/bots/new")({
  component: NewBotScreen,
});
