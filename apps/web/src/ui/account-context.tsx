import { createContext, type ReactNode, useContext, useSyncExternalStore } from 'react';
import type { AccountSync } from '../account/sync';

/** Without a provider there are no accounts: the menu shows no account card (the unit tests of the menu). */
const AccountContext = createContext<AccountSync | null>(null);

/** Provides the page's account and deck sync (`account/sync.ts`) to the menu. */
export function AccountProvider({
  account,
  children,
}: {
  account: AccountSync;
  children: ReactNode;
}) {
  return <AccountContext.Provider value={account}>{children}</AccountContext.Provider>;
}

export function useAccount(): AccountSync | null {
  return useContext(AccountContext);
}

const NO_SUBSCRIPTION = () => () => undefined;
const NO_NAME = () => null;

/** The signed-in player's name (SPEC 4.4), or null when signed out or without accounts. */
export function useAccountName(): string | null {
  const account = useAccount();
  return useSyncExternalStore(
    account?.subscribe ?? NO_SUBSCRIPTION,
    account === null ? NO_NAME : () => account.view().status.user?.name ?? null,
    account === null ? NO_NAME : () => account.view().status.user?.name ?? null,
  );
}
