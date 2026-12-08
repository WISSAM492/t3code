import { createContext, useContext } from "react";

interface BotBrowserContextValue {
  readonly browserOpen: boolean;
  readonly openBrowser: () => void;
}

const BotBrowserContext = createContext<BotBrowserContextValue>({
  browserOpen: false,
  openBrowser: () => undefined,
});

export const BotBrowserProvider = BotBrowserContext.Provider;

export function useBotBrowser(): BotBrowserContextValue {
  return useContext(BotBrowserContext);
}
