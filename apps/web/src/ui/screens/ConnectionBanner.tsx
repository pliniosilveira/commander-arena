/**
 * A guest's connection on their game screen (SPEC 4.5, issue 753 step 4): "The host is reconnecting…" while the host's page is away
 * (a reload, a crash), "Reconnecting…" while this page's own connection is down, and a clear end once it is gone for good (the
 * table ended, the AI took the seat, or no connection for too long), with what the player can do. Nothing on the host's page or in
 * a game of one's own.
 */
import { useSyncExternalStore } from 'react';
import type { GuestMultiplayer } from '../../net/multiplayer';
import { useMultiplayer } from '../multiplayer-context';
import { useActions } from '../store-context';
import { connectionNotice } from './join-model';
import './screens.css';

export function ConnectionBanner() {
  const { guest } = useMultiplayer();
  if (guest === null) return null;
  return <GuestConnection guest={guest} />;
}

function GuestConnection({ guest }: { guest: GuestMultiplayer }) {
  const actions = useActions();
  const view = useSyncExternalStore(guest.subscribe, guest.snapshot, guest.snapshot);
  const notice = connectionNotice(view);
  if (notice === null) return null;
  if (notice.kind === 'notice') {
    return (
      <div className="scr-connection" role="status" data-testid="connection-banner">
        <span className="scr-connection-dot" aria-hidden="true" />
        {notice.text}
      </div>
    );
  }
  const { problem } = notice;
  return (
    <div className="scr-over-backdrop">
      <div
        className="scr-over"
        role="alertdialog"
        aria-labelledby="scr-connection-h"
        data-testid="connection-ended"
      >
        <h2 className="scr-connection-title" id="scr-connection-h">
          {problem.title}
        </h2>
        <p className="scr-over-reason">{problem.body}</p>
        <div className="scr-over-actions">
          {problem.action === 'retry' && (
            <button type="button" className="scr-btn scr-btn-primary" onClick={() => guest.retry()}>
              Try again
            </button>
          )}
          {problem.action === 'reload' && (
            <button
              type="button"
              className="scr-btn scr-btn-primary"
              onClick={() => window.location.reload()}
            >
              Reload the page
            </button>
          )}
          <button type="button" className="scr-btn" onClick={() => actions.backToMenu()}>
            Leave the game
          </button>
        </div>
      </div>
    </div>
  );
}
