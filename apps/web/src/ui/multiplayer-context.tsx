import { createContext, type ReactNode, useContext, useSyncExternalStore } from 'react';
import type { GuestMultiplayer, HostMultiplayer } from '../net/multiplayer';

/**
 * The multiplayer table of this page (SPEC 4.5, issue 753): the host's lobby, or the guest's join when the page was opened from an
 * invite link. Without a provider (the unit tests of the menu) there is neither.
 */
export interface Multiplayer {
  readonly host: HostMultiplayer | null;
  readonly guest: GuestMultiplayer | null;
}

const NONE: Multiplayer = { host: null, guest: null };
const MultiplayerContext = createContext<Multiplayer>(NONE);

export function MultiplayerProvider({
  value,
  children,
}: {
  value: Multiplayer;
  children: ReactNode;
}) {
  return <MultiplayerContext.Provider value={value}>{children}</MultiplayerContext.Provider>;
}

export function useMultiplayer(): Multiplayer {
  return useContext(MultiplayerContext);
}

const NO_SUBSCRIBE = () => () => undefined;

/**
 * Whether this page plays a game of a multiplayer table, and as whom (issue 753 step 3): leaving such a game leads back to the
 * table's lobby, not to the menu. Null for a game of one's own.
 */
export function useTableRole(): 'host' | 'guest' | null {
  const { host, guest } = useMultiplayer();
  const inGame = () => host?.snapshot().inGame ?? false;
  const hostInGame = useSyncExternalStore(host?.subscribe ?? NO_SUBSCRIBE, inGame, inGame);
  if (guest !== null) return 'guest';
  return hostInGame ? 'host' : null;
}
