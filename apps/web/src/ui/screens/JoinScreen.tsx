/**
 * A guest's page from an invite link (SPEC 4.5, issue 753 step 2; the full join page is step 3): a name, a deck, "Join", then the
 * connection's state until the host starts the game.
 */
import { useState, useSyncExternalStore } from 'react';
import type { GuestMultiplayer, GuestView } from '../../net/multiplayer';
import { useMultiplayer } from '../multiplayer-context';
import { usePrecons } from '../precons-context';
import { useDeckChoices } from '../use-deck-choices';
import { DeckDialog } from './DeckDialog';

export function JoinScreen() {
  const { guest } = useMultiplayer();
  if (guest === null) return <p className="loading">This invite link is not valid.</p>;
  return <Join guest={guest} />;
}

function statusText(view: GuestView): string {
  const status = view.status;
  switch (status.kind) {
    case 'idle':
      return '';
    case 'connecting':
      return view.hostOnline ? 'Connecting to the host…' : 'Waiting for the host to be online…';
    case 'lobby':
      if (status.deck !== 'ok')
        return `Joined ${status.hostName}'s table. The host is checking your deck…`;
      return status.ready
        ? `You are ready. Waiting for ${status.hostName} to start the game…`
        : `Joined ${status.hostName}'s table. Press Ready when you are set.`;
    case 'deck-refused':
      return `The host cannot use this deck: ${status.reason}`;
    case 'playing':
      return 'The game is starting…';
    case 'reconnecting':
      return 'Reconnecting…';
    case 'refused':
      return status.reason;
    case 'closed':
      return `The table is closed: ${status.reason}`;
  }
}

function Join({ guest }: { guest: GuestMultiplayer }) {
  const precons = usePrecons();
  const { choices } = useDeckChoices();
  const view = useSyncExternalStore(guest.subscribe, guest.snapshot, guest.snapshot);
  const [name, setName] = useState('');
  const [deck, setDeck] = useState<string | null>(null);
  const [picking, setPicking] = useState(false);
  const [problem, setProblem] = useState<string | null>(null);
  const [joining, setJoining] = useState(false);
  const deckName = choices.find((c) => c.id === deck)?.name ?? null;

  async function join() {
    if (deck === null) return;
    setProblem(null);
    setJoining(true);
    const prepared = await precons.prepare(deck);
    if (!prepared.ok) {
      setProblem(prepared.reason);
      setJoining(false);
      return;
    }
    guest.join(name, prepared.replay);
  }

  return (
    <main className="scr-menu" data-testid="join">
      <header className="scr-menu-head">
        <h1>Join a game</h1>
        <p className="scr-tagline">
          A friend invited you to a Commander game. Pick a deck and join.
        </p>
      </header>
      <section className="scr-card">
        <div className="scr-card-row">
          <label>
            Your name{' '}
            <input
              className="scr-input"
              value={name}
              maxLength={24}
              disabled={joining}
              aria-label="Your name"
              onChange={(e) => setName(e.currentTarget.value)}
            />
          </label>
          <span>
            Your deck: {deckName ?? 'none yet'}{' '}
            <button
              type="button"
              className="scr-link"
              disabled={joining}
              onClick={() => setPicking(true)}
            >
              {deck === null ? 'Choose your deck' : 'Change'}
            </button>
          </span>
          <button
            type="button"
            className="scr-btn scr-btn-primary"
            disabled={joining || deck === null}
            onClick={() => void join()}
          >
            Join
          </button>
          {view.status.kind === 'lobby' && view.status.deck === 'ok' && (
            <button
              type="button"
              className={view.status.ready ? 'scr-btn' : 'scr-btn scr-btn-primary'}
              aria-pressed={view.status.ready}
              data-testid="ready-button"
              onClick={() => guest.ready(!(view.status.kind === 'lobby' && view.status.ready))}
            >
              {view.status.ready ? 'Not ready' : 'Ready'}
            </button>
          )}
        </div>
        {problem !== null && (
          <p className="scr-note" role="alert">
            {problem}
          </p>
        )}
        <p className="scr-help" role="status" data-testid="join-status">
          {statusText(view)}
        </p>
      </section>
      {picking && (
        <DeckDialog
          title="Choose your deck"
          prompt="Select the deck you'll play in this game."
          decks={choices}
          error={null}
          busy={false}
          onChoose={(id) => {
            setDeck(id);
            setPicking(false);
          }}
          onCancel={() => setPicking(false)}
        />
      )}
    </main>
  );
}
