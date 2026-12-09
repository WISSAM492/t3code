import { Link } from "@tanstack/react-router";
import { T } from "gt-react";

import { BotAvatar } from "./BotAvatar";
import { useBotList } from "./useBots";

/** The desktop canvas before a bot is chosen; phones show the list instead. */
export function BotsHome() {
  const entries = useBotList();
  const main = entries.find((entry) => entry.project.bot.isMain === true) ?? entries[0];
  return (
    <div className="m-auto flex max-w-sm flex-col items-center gap-4 p-6 text-center">
      <BotAvatar
        bot={main?.project.bot ?? { avatar: { shape: "blob", color: "white" } }}
        size={96}
        interactive
      />
      {entries.length === 0 ? (
        <>
          <h1 className="text-2xl font-semibold">
            <T>Bots</T>
          </h1>
          <p className="text-sm text-bots-muted">
            <T>
              Assistants with their own instructions, folder, skills and routines, on any provider
              you use in T3 Code.
            </T>
          </p>
          <Link
            to="/bots/new"
            className="bg-bot-fill text-bot-on-fill disabled:opacity-35 rounded-full px-6 py-2.5 text-sm font-semibold"
          >
            <T>Create your main bot</T>
          </Link>
        </>
      ) : (
        <p className="text-sm text-bots-muted">
          <T>Pick a bot to start chatting.</T>
        </p>
      )}
    </div>
  );
}
