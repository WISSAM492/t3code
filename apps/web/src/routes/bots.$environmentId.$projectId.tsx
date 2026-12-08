import { createFileRoute } from "@tanstack/react-router";

import { BotScreen } from "../bots/BotScreen";
import { validateBotsSearch } from "../bots/useBots";

export const Route = createFileRoute("/bots/$environmentId/$projectId")({
  validateSearch: validateBotsSearch,
  component: function BotRoute() {
    const params = Route.useParams();
    const search = Route.useSearch();
    return <BotScreen params={params} search={search} />;
  },
});
