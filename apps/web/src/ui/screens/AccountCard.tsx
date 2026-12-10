/**
 * The account card of the start screen (SPEC 4.4): optional sign-in (Google, Discord, GitHub, Reddit), then the player's name, the
 * deck sync's status, "Sign out" and "Delete my account". Shown only where accounts work (`GET /api/me` says `available`): a player who never
 * signs in, a preview version and the dev server see the menu as before, without it.
 */
import { useState, useSyncExternalStore } from 'react';
import type { AccountSync, AccountView } from '../../account/sync';
import { useAccount } from '../account-context';
import {
  ACCOUNT_PITCH,
  DELETE_WARNING,
  NOTICE_WORDS,
  PROVIDER_LABELS,
  syncText,
} from './account-words';

/** The plain-language privacy page (`public/privacy.html`), relative like every address of the build. */
export const PRIVACY_URL = 'privacy.html';

export function AccountCard() {
  const account = useAccount();
  if (account === null) return null;
  return <Card account={account} />;
}

function Card({ account }: { account: AccountSync }) {
  const view: AccountView = useSyncExternalStore(account.subscribe, account.view, account.view);
  const [confirming, setConfirming] = useState(false);
  if (view.loading || !view.status.available) return null;
  const user = view.status.user;
  const notice = view.notice === null ? null : NOTICE_WORDS[view.notice];

  return (
    <section className="scr-card scr-account" aria-labelledby="scr-account-h">
      <h2 id="scr-account-h">Account</h2>
      {notice !== null && (
        <p className="scr-note" role="status">
          {notice}{' '}
          <button type="button" className="scr-link" onClick={() => account.dismissNotice()}>
            OK
          </button>
        </p>
      )}
      {user === null ? (
        <>
          <p className="scr-help">{ACCOUNT_PITCH}</p>
          <div className="scr-modal-group">
            {view.status.providers.map((provider) => (
              <button
                key={provider}
                type="button"
                className="scr-btn"
                onClick={() => account.signIn(provider)}
              >
                Sign in with {PROVIDER_LABELS[provider]}
              </button>
            ))}
          </div>
          {view.status.providers.length === 0 && (
            <p className="scr-help">Sign-in is not set up on this server yet.</p>
          )}
        </>
      ) : (
        <>
          <p>
            Signed in as <strong>{user.name}</strong> with {PROVIDER_LABELS[user.provider]}.
          </p>
          <p
            className={view.sync.kind === 'failed' ? 'scr-help scr-error' : 'scr-help'}
            role="status"
            aria-live="polite"
          >
            {syncText(view.sync, account.now())}
          </p>
          {confirming ? (
            <div className="scr-account-confirm" role="alertdialog" aria-labelledby="scr-del-h">
              <p id="scr-del-h">{DELETE_WARNING}</p>
              <div className="scr-modal-group">
                <button
                  type="button"
                  className="scr-btn scr-btn-danger"
                  disabled={view.busy}
                  onClick={() => void account.deleteAccount().then(() => setConfirming(false))}
                >
                  Delete my account
                </button>
                <button
                  type="button"
                  className="scr-btn"
                  disabled={view.busy}
                  onClick={() => setConfirming(false)}
                >
                  Cancel
                </button>
              </div>
            </div>
          ) : (
            <div className="scr-modal-group">
              <button
                type="button"
                className="scr-btn"
                disabled={view.sync.kind === 'syncing'}
                onClick={() => void account.syncNow()}
              >
                Sync now
              </button>
              <button
                type="button"
                className="scr-btn"
                disabled={view.busy}
                onClick={() => void account.signOut()}
              >
                Sign out
              </button>
              <button
                type="button"
                className="scr-btn"
                disabled={view.busy}
                onClick={() => setConfirming(true)}
              >
                Delete my account…
              </button>
            </div>
          )}
          {view.error !== null && (
            <p className="scr-help scr-error" role="alert">
              That did not work: {view.error}.
            </p>
          )}
        </>
      )}
      <a className="scr-help" href={PRIVACY_URL} target="_blank" rel="noopener">
        What we store and how to delete it
      </a>
    </section>
  );
}
