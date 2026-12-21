/**
 * "Story campaign" on the start screen (issue 1175): a story told by Claude as the player's Dungeon Master, with real games for
 * its battles. Campaigns are saved on the account, so like "Play with friends" a player who is not signed in sees the card with
 * the button off and a way to Settings, where the account is. The API key is explained on the campaigns screen itself.
 */
import { useSyncExternalStore } from 'react';
import { useAccount, useAccountName } from '../account-context';
import { useActions } from '../store-context';

const NO_SUBSCRIBE = () => () => undefined;

export function CampaignCard() {
  const actions = useActions();
  const name = useAccountName();
  const account = useAccount();
  // Sign-in works only where `GET /api/me` says so (not on a preview host or the dev server).
  const canSignIn = useSyncExternalStore(
    account?.subscribe ?? NO_SUBSCRIBE,
    () => account?.view().status.available ?? false,
    () => account?.view().status.available ?? false,
  );
  const signedIn = name !== null;
  return (
    <section className="scr-card" aria-labelledby="scr-campaign-h">
      <h2 id="scr-campaign-h">Story campaign</h2>
      <p className="scr-help">
        A story told by Claude as your Dungeon Master, with real games for its battles. Uses your
        Anthropic API key.
      </p>
      <div className="scr-modal-group">
        <button
          type="button"
          className="scr-btn scr-btn-primary"
          disabled={!signedIn}
          onClick={() => actions.openCampaigns()}
        >
          Campaigns
        </button>
      </div>
      {!signedIn && (
        <p className="scr-note" role="note">
          {canSignIn ? (
            <>
              Sign in to save campaigns.{' '}
              <button type="button" className="scr-link" onClick={() => actions.openSettings()}>
                Open Settings
              </button>
            </>
          ) : (
            'Campaigns need an account, and sign-in is not available on this site.'
          )}
        </p>
      )}
    </section>
  );
}
