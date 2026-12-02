/**
 * The Claude session (`game/claude/session.ts`) for the page: whether a call to Claude is in flight, and the game's
 * tokens. Without a provider the session is an empty one (no key is read until a game against Claude starts).
 */
import { createContext, type ReactNode, useContext, useSyncExternalStore } from 'react';
import { ClaudeSession, type SessionState } from '../game/claude/session';

const ClaudeContext = createContext<ClaudeSession>(new ClaudeSession());

export function ClaudeProvider({
  session,
  children,
}: {
  session: ClaudeSession;
  children: ReactNode;
}) {
  return <ClaudeContext.Provider value={session}>{children}</ClaudeContext.Provider>;
}

export function useClaudeSession(): SessionState {
  const session = useContext(ClaudeContext);
  return useSyncExternalStore(session.subscribe, session.getState, session.getState);
}

/** True while a call to Claude is in flight ("Claude is planning…"). */
export function useClaudePlanning(): boolean {
  return useClaudeSession().inFlight > 0;
}
