import { createContext, type ReactNode, useContext } from 'react';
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
