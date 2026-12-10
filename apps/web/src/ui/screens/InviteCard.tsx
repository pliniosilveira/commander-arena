/**
 * "Play with friends" on the start screen (SPEC 4.5, issue 753): shown only to a signed-in player on a page that can host a table,
 * since only a signed-in host creates one. Opens the invite page (`LobbyScreen`).
 */
import { useAccountName } from '../account-context';
import { useMultiplayer } from '../multiplayer-context';
import { useActions } from '../store-context';

export function InviteCard() {
  const actions = useActions();
  const { host } = useMultiplayer();
  const name = useAccountName();
  if (host === null || name === null) return null;
  return (
    <section className="scr-card" aria-labelledby="scr-invite-h">
      <h2 id="scr-invite-h">Play with friends</h2>
      <p className="scr-help">
        Make a table, send the link to friends, and play together, with or without an AI. Test
        version.
      </p>
      <div className="scr-modal-group">
        <button
          type="button"
          className="scr-btn scr-btn-primary"
          onClick={() => actions.openLobby()}
        >
          Invite friends
        </button>
      </div>
    </section>
  );
}
