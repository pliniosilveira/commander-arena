/**
 * "Play with friends" on the start screen (SPEC 4.5, issue 753): shown on a page that can host a table. Only a signed-in host
 * creates one, so a player who is not signed in sees the card with the button off and a way to Settings, where the account is.
 * Opens the invite page (`LobbyScreen`).
 */
import { useSyncExternalStore } from 'react';
import { useAccount, useAccountName } from '../account-context';
import { useMultiplayer } from '../multiplayer-context';
import { useActions } from '../store-context';

const NO_SUBSCRIBE = () => () => undefined;

export function InviteCard() {
  const actions = useActions();
  const { host } = useMultiplayer();
  const name = useAccountName();
  const account = useAccount();
  // Sign-in works only where `GET /api/me` says so (not on a preview host or the dev server).
  const canSignIn = useSyncExternalStore(
    account?.subscribe ?? NO_SUBSCRIBE,
    () => account?.view().status.available ?? false,
    () => account?.view().status.available ?? false,
  );
  if (host === null) return null;
  const signedIn = name !== null;
  return (
    <section className="scr-card" aria-labelledby="scr-invite-h">
      <h2 id="scr-invite-h">Play with friends</h2>
      <p className="scr-help">
        Make a table, send the link to friends, and play together, with or without an AI.
      </p>
      <div className="scr-modal-group">
        <button
          type="button"
          className="scr-btn scr-btn-primary"
          disabled={!signedIn}
          onClick={() => actions.openLobby()}
        >
          Create room
        </button>
      </div>
      {!signedIn && (
        <p className="scr-note" role="note">
          {canSignIn ? (
            <>
              Sign in to create a room.{' '}
              <button type="button" className="scr-link" onClick={() => actions.openSettings()}>
                Open Settings
              </button>
            </>
          ) : (
            'Rooms need an account, and sign-in is not available on this site.'
          )}
        </p>
      )}
    </section>
  );
}
