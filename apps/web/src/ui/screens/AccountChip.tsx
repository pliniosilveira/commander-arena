/**
 * The account chip at the right of the start screen's title: the player's initial once signed in, "Sign in" when
 * not; either opens the Settings screen, where the account is managed. Nothing where accounts do not work.
 */
import { useSyncExternalStore } from 'react';
import type { AccountSync, AccountView } from '../../account/sync';
import { useAccount } from '../account-context';
import { useActions } from '../store-context';

export function AccountChip() {
  const account = useAccount();
  if (account === null) return null;
  return <Chip account={account} />;
}

function Chip({ account }: { account: AccountSync }) {
  const actions = useActions();
  const view: AccountView = useSyncExternalStore(account.subscribe, account.view, account.view);
  if (view.loading || !view.status.available) return null;
  const user = view.status.user;
  if (user === null) {
    return (
      <button type="button" className="scr-btn" onClick={() => actions.openSettings()}>
        Sign in
      </button>
    );
  }
  const initial = [...user.name][0]?.toUpperCase() ?? '?';
  return (
    <button
      type="button"
      className="scr-avatar"
      aria-label={`Signed in as ${user.name}. Open Settings.`}
      onClick={() => actions.openSettings()}
    >
      {initial}
    </button>
  );
}
