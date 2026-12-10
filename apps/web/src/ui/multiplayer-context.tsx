import { createContext, type ReactNode, useContext } from 'react';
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
