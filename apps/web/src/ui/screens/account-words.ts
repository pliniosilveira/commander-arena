/** The words of the account card (`AccountCard.tsx`). Pure, so the tests read them without rendering. */
import type { Provider } from '../../account/api';
import type { AccountNotice, SyncStatus } from '../../account/sync';

export const PROVIDER_LABELS: Readonly<Record<Provider, string>> = {
  google: 'Google',
  discord: 'Discord',
  github: 'GitHub',
};

export const ACCOUNT_PITCH =
  'Optional. Sign in to keep your saved decks and their records on all your devices. Everything works the same without an account.';

export const DELETE_WARNING =
  'This deletes your account and the copy of your decks and their records on our server, for good. The ones on this device stay here.';

export const NOTICE_WORDS: Readonly<Record<AccountNotice, string>> = {
  'signed-in': 'You are signed in. Your decks will sync across your devices.',
  cancelled: 'Sign-in was cancelled.',
  failed: 'Sign-in did not work. Please try again.',
  'signed-out': 'You are signed out. Your decks stay on this device.',
  deleted: 'Your account and its decks on our server are deleted. Your decks stay on this device.',
};

/** "Synced 5 minutes ago": how long ago, in plain words. */
export function agoText(ms: number): string {
  const minutes = Math.floor(ms / 60_000);
  if (minutes < 1) return 'just now';
  if (minutes === 1) return '1 minute ago';
  if (minutes < 60) return `${minutes} minutes ago`;
  const hours = Math.floor(minutes / 60);
  return hours === 1 ? '1 hour ago' : `${hours} hours ago`;
}

/** The one line of sync status under the player's name. */
export function syncText(sync: SyncStatus, now: number): string {
  switch (sync.kind) {
    case 'idle':
      return 'Your decks sync when you save or delete one.';
    case 'syncing':
      return 'Syncing your decks…';
    case 'synced': {
      const skipped =
        sync.skipped === 0
          ? ''
          : sync.skipped === 1
            ? ' One deck is too large to sync and stays on this device.'
            : ` ${sync.skipped} decks are too large to sync and stay on this device.`;
      const record =
        sync.recordProblem === undefined
          ? ''
          : ` The record of your games could not be synced: ${sync.recordProblem}. It will try again.`;
      return `Decks synced ${agoText(now - sync.at)}.${skipped}${record}`;
    }
    case 'failed':
      return `Could not sync your decks: ${sync.message}. It will try again when you change a deck.`;
  }
}
