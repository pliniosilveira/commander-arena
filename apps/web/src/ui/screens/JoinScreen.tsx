/**
 * A guest's page from an invite link (SPEC 4.5, issue 753 steps 2 and 3): a name, a deck, "Join"; then the table as the host sees it
 * (every seat in turn order, with its player, deck, connection and readiness), Ready, another deck, and Leave. When something goes
 * wrong (the table is closed or full, the versions differ, the connection failed even through the relay, the host removed this
 * player) the page says what happened and what to do, in plain words (`join-model.ts`).
 */
import { useState, useSyncExternalStore } from 'react';
import type { GuestMultiplayer, GuestView } from '../../net/multiplayer';
import { useMultiplayer } from '../multiplayer-context';
import { usePrecons } from '../precons-context';
import { useDeckChoices } from '../use-deck-choices';
import { DeckDialog } from './DeckDialog';
import { problemText, statusText } from './join-model';
import { SeatList } from './SeatList';
import './lobby.css';

export function JoinScreen() {
  const { guest } = useMultiplayer();
  if (guest === null) return <p className="loading">This invite link is not valid.</p>;
  return <Join guest={guest} />;
}

/** The start page of the site, without the invite. */
function goHome(): void {
  window.location.assign(window.location.pathname);
}

function Problem({ view, guest }: { view: GuestView; guest: GuestMultiplayer }) {
  const problem = view.problem;
  if (problem === null) return null;
  const text = problemText(problem);
  return (
    <section className="scr-card lobby-card lobby-problem" role="alert" data-testid="join-problem">
      <h2>{text.title}</h2>
      <p>{text.body}</p>
      <div className="lobby-actions">
        {text.action === 'reload' && (
          <button
            type="button"
            className="scr-btn scr-btn-primary"
            onClick={() => window.location.reload()}
          >
            Reload this page
          </button>
        )}
        {text.action === 'retry' && (
          <button type="button" className="scr-btn scr-btn-primary" onClick={() => guest.retry()}>
            Try again
          </button>
        )}
        {text.action === 'wait' && (
          <p className="scr-help lobby-waiting-line">
            <span className="lobby-spinner" aria-hidden="true" /> Waiting for a free place…
          </p>
        )}
        <button type="button" className="scr-btn" onClick={goHome}>
          Go to the start page
        </button>
      </div>
    </section>
  );
}

function Join({ guest }: { guest: GuestMultiplayer }) {
  const precons = usePrecons();
  const { choices } = useDeckChoices();
  const view = useSyncExternalStore(guest.subscribe, guest.snapshot, guest.snapshot);
  const [name, setName] = useState('');
  const [deck, setDeck] = useState<string | null>(null);
  const [picking, setPicking] = useState(false);
  const [problem, setProblem] = useState<string | null>(null);
  const [busy, setBusy] = useState(false);
  const deckName = choices.find((c) => c.id === deck)?.name ?? null;
  const status = view.status;
  const joined = status.kind !== 'idle' && status.kind !== 'left';
  // A problem that ends this page's part in the table: nothing else to show but what to do.
  const final =
    view.problem !== null && view.problem.kind !== 'full' && view.problem.kind !== 'failed';
  const hostName = status.kind === 'lobby' ? status.hostName : null;

  async function prepare(id: string) {
    setProblem(null);
    setBusy(true);
    try {
      const prepared = await precons.prepare(id);
      if (!prepared.ok) {
        setProblem(prepared.reason);
        return null;
      }
      return prepared.replay;
    } finally {
      setBusy(false);
    }
  }

  async function join() {
    if (deck === null) return;
    const replay = await prepare(deck);
    if (replay !== null) guest.join(name, replay, deck);
  }

  async function chose(id: string) {
    setDeck(id);
    setPicking(false);
    if (!joined) return;
    // Already at the table: the host checks the new deck.
    const replay = await prepare(id);
    if (replay !== null) guest.changeDeck(replay, id);
  }

  const ready = status.kind === 'lobby' && status.ready;
  return (
    <main className="scr-menu lobby" data-testid="join">
      <header className="scr-menu-head">
        <h1>{hostName === null ? 'Join a game' : `${hostName}’s table`}</h1>
        <p className="scr-tagline">
          A friend invited you to a game of Commander. Pick a name and a deck, then join.
        </p>
      </header>
      <Problem view={view} guest={guest} />
      {!final && !joined && status.kind !== 'left' && (
        <section className="scr-card lobby-card" aria-label="Your seat">
          {view.check?.kind === 'open' && view.check.full && (
            <p className="scr-note" data-testid="join-full">
              The table is full right now (4 players at most). Join anyway: you get in by yourself
              as soon as a place frees up.
            </p>
          )}
          {view.check?.kind === 'open' && !view.check.hostOnline && (
            <p className="scr-help" data-testid="join-host-away">
              The host is not at the table right now. You can get ready anyway: you connect as soon
              as they are back.
            </p>
          )}
          <label className="lobby-field">
            <span>Your name</span>
            <input
              className="scr-input"
              value={name}
              maxLength={24}
              disabled={busy}
              autoComplete="nickname"
              aria-label="Your name"
              placeholder="How the others see you"
              onChange={(e) => setName(e.currentTarget.value)}
            />
          </label>
          <div className="lobby-field">
            <span>Your deck</span>
            <span className="lobby-deck-line">
              <strong>{deckName ?? 'None yet'}</strong>{' '}
              <button
                type="button"
                className="scr-link"
                disabled={busy}
                onClick={() => setPicking(true)}
              >
                {deck === null ? 'Choose your deck' : 'Change'}
              </button>
            </span>
          </div>
          {problem !== null && (
            <p className="scr-note" role="alert">
              {problem}
            </p>
          )}
          <div className="lobby-actions">
            <button
              type="button"
              className="scr-btn scr-btn-primary"
              disabled={busy || deck === null || view.problem?.kind === 'gone'}
              onClick={() => void join()}
            >
              Join
            </button>
          </div>
        </section>
      )}
      {status.kind === 'left' && (
        <section className="scr-card lobby-card" aria-label="You left">
          <p data-testid="join-status">You left the table.</p>
          <div className="lobby-actions">
            <button
              type="button"
              className="scr-btn scr-btn-primary"
              onClick={() => guest.rejoin()}
            >
              Join again
            </button>
            <button type="button" className="scr-btn" onClick={goHome}>
              Go to the start page
            </button>
          </div>
        </section>
      )}
      {!final && joined && (
        <section className="scr-card lobby-card" aria-labelledby="join-table-h">
          <div className="lobby-card-head">
            <h2 id="join-table-h">Seats and turn order</h2>
            {view.ping !== null && (
              <span className="scr-help" data-testid="join-ping">
                Your ping: {view.ping} ms
              </span>
            )}
          </div>
          <p className="scr-help" role="status" data-testid="join-status">
            {status.kind !== 'connecting' && status.kind !== 'reconnecting' ? null : (
              <span className="lobby-spinner" aria-hidden="true" />
            )}{' '}
            {statusText(view)}
          </p>
          {view.lobby !== null && status.kind !== 'connecting' && (
            <>
              <SeatList
                lobby={view.lobby}
                onChangeOwnDeck={status.kind === 'playing' ? null : () => setPicking(true)}
              />
              <p className="scr-help lobby-order-help">
                Play goes down this list, then back to the top. The host sets the order; who takes
                the first turn is picked at random when the game starts.
              </p>
            </>
          )}
          {problem !== null && (
            <p className="scr-note" role="alert">
              {problem}
            </p>
          )}
          <div className="lobby-actions">
            {(status.kind === 'lobby' || status.kind === 'deck-refused') && (
              <button
                type="button"
                className={ready ? 'scr-btn' : 'scr-btn scr-btn-primary'}
                aria-pressed={ready}
                disabled={status.kind !== 'lobby' || status.deck !== 'ok' || busy}
                data-testid="ready-button"
                onClick={() => guest.ready(!ready)}
              >
                {ready ? 'Not ready' : 'Ready'}
              </button>
            )}
            {status.kind === 'deck-refused' && (
              <button type="button" className="scr-btn" onClick={() => setPicking(true)}>
                Choose another deck
              </button>
            )}
            <button
              type="button"
              className="scr-btn"
              onClick={() => {
                if (status.kind === 'lobby' && !window.confirm('Leave the table?')) return;
                guest.leave();
              }}
            >
              Leave the table
            </button>
          </div>
        </section>
      )}
      {picking && (
        <DeckDialog
          title="Choose your deck"
          prompt="Select the deck you'll play in this game."
          decks={choices}
          error={null}
          busy={false}
          onChoose={(id) => void chose(id)}
          onCancel={() => setPicking(false)}
        />
      )}
    </main>
  );
}
