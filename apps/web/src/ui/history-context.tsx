import { createContext, type ReactNode, useContext } from 'react';
import type { GameHistory } from '../game/game-history';

/** Without a provider there is no game history: the menu shows no "Help us improve the AI" section. */
const HistoryContext = createContext<GameHistory | null>(null);

/** Provides the player's local game history (`game/game-history.ts`) to the menu. */
export function HistoryProvider({
  history,
  children,
}: {
  history: GameHistory;
  children: ReactNode;
}) {
  return <HistoryContext.Provider value={history}>{children}</HistoryContext.Provider>;
}

export function useGameHistory(): GameHistory | null {
  return useContext(HistoryContext);
}
