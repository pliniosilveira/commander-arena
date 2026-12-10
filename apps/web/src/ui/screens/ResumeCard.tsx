/**
 * The saved game of a multiplayer table on the start screen (SPEC 4.5, issue 753 step 4): the host's page reloaded or crashed during
 * a game. While the table is still there (it waits 10 minutes for its host), the host can resume the game; the friends' pages
 * reconnect by themselves. Once the table is gone, the card says the game ended; its record is in the game history.
 */
import { useSyncExternalStore } from 'react';
import type { HostMultiplayer, SavedOffer } from '../../net/multiplayer';
import { useAccountName } from '../account-context';
import { useMultiplayer } from '../multiplayer-context';
import { useActions } from '../store-context';

/** The friends of a saved game, by name: "Ana", "Ana and Caio", "Ana, Caio and Dee". */
export function friendsText(names: readonly string[]): string {
  if (names.length === 0) return 'your friends';
  if (names.length === 1) return names[0] ?? '';
  return `${names.slice(0, -1).join(', ')} and ${names.at(-1)}`;
}

/** Why a saved game ended, in plain words. */
export function endedText(reason: 'gone' | 'version' | 'broken'): string {
  switch (reason) {
    case 'gone':
      return 'The table closed while your page was away: a table waits 10 minutes for its host.';
    case 'version':
      return 'Commander Arena was updated since, and the new version cannot go on with a game of the old one.';
    case 'broken':
      return 'The saved game could not be continued.';
  }
}

export function ResumeCard() {
  const { host } = useMultiplayer();
  if (host === null) return null;
  return <Saved host={host} />;
}

function Saved({ host }: { host: HostMultiplayer }) {
  const actions = useActions();
  const signedIn = useAccountName() !== null;
  const saved: SavedOffer | null = useSyncExternalStore(
    host.subscribe,
    () => host.snapshot().saved,
    () => host.snapshot().saved,
  );
  if (saved === null) return null;
  const friends = friendsText(saved.table.guests.map((g) => g.name));
  if (saved.kind === 'ended') {
    return (
      <section className="scr-card" aria-labelledby="scr-resume-h" data-testid="resume-card">
        <h2 id="scr-resume-h">Your game with {friends} ended</h2>
        <p className="scr-help">{endedText(saved.reason)} The game is kept in your game history.</p>
        <div className="scr-modal-group">
          <button type="button" className="scr-btn" onClick={() => void host.declineSaved()}>
            OK
          </button>
        </div>
      </section>
    );
  }
  const resuming = saved.kind === 'resuming';
  return (
    <section className="scr-card" aria-labelledby="scr-resume-h" data-testid="resume-card">
      <h2 id="scr-resume-h">Your game with {friends} is waiting</h2>
      <p className="scr-help">
        Your page closed during the game. The table waits 10 minutes for you; your friends’ pages
        reconnect by themselves when you come back.
      </p>
      {!signedIn && (
        <p className="scr-note">Sign in with the same account to open the table again.</p>
      )}
      <div className="scr-modal-group">
        <button
          type="button"
          className="scr-btn scr-btn-primary"
          disabled={resuming || !signedIn}
          onClick={() => void host.resume(() => actions.resumeGame())}
        >
          {resuming ? 'Resuming…' : 'Resume the game with your friends'}
        </button>
        <button
          type="button"
          className="scr-btn"
          disabled={resuming}
          onClick={() => {
            if (window.confirm('Leave this game for good? Your friends’ table will close.')) {
              void host.declineSaved();
            }
          }}
        >
          Leave it
        </button>
      </div>
    </section>
  );
}
