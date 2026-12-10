/**
 * The host's lobby of a multiplayer table (SPEC 4.5, issue 753 steps 2 and 3): a signed-in player makes a table and shares the invite
 * link; the lobby shows every seat in turn order with its player, deck, connection (joining, connected directly or through the
 * relay, reconnecting, left) and readiness. The host picks their own deck and the AI players' (the offline game's deck dialog),
 * sets the turn order or shuffles it, removes a friend, and starts once every friend is ready. After a game the host comes back here
 * with the same friends connected, for the next one.
 */
import { useEffect, useState, useSyncExternalStore } from 'react';
import { seatKeys } from '../../net/lobby';
import type { HostMultiplayer, HostView } from '../../net/multiplayer';
import { seatLabelOf, type TableSeat } from '../../net/wire';
import { multiplayerOptions, type OtherSeat } from '../../precons/multiplayer';
import { useAccountName } from '../account-context';
import { useMultiplayer } from '../multiplayer-context';
import { usePrecons } from '../precons-context';
import { useActions } from '../store-context';
import { useDeckChoices } from '../use-deck-choices';
import { OpponentChoice, useClaudeChoice } from './ClaudeEntry';
import { DeckDialog } from './DeckDialog';
import { InviteShare } from './InviteShare';
import { seatName } from './join-model';
import { MAX_SEATS, seatCount } from './lobby-model';
import { randomSeed } from './menu-model';
import { SeatList } from './SeatList';
import './lobby.css';

export function LobbyScreen() {
  const { host } = useMultiplayer();
  const actions = useActions();
  if (host === null) {
    return (
      <main className="scr-menu">
        <p className="scr-note">Inviting friends needs an account on this site.</p>
        <button type="button" className="scr-btn" onClick={() => actions.backToMenu()}>
          Back
        </button>
      </main>
    );
  }
  return <Lobby host={host} />;
}

/** Why the game cannot start yet, in a few words, or null when it can. */
export function startBlocker(view: HostView): string | null {
  const seats = view.lobby.seats;
  const guests = seats.filter((s) => s.kind === 'guest');
  if (guests.length === 0) return 'Waiting for friends to join…';
  const waiting = guests.filter((g) => !g.ready);
  if (waiting.length > 0) {
    return `Waiting for ${waiting.map((g) => g.name).join(', ')} to be ready…`;
  }
  if (seats.length > MAX_SEATS) {
    return `A game has at most ${MAX_SEATS} players: remove an AI player to make room.`;
  }
  if (view.hostDeck === null) return 'Choose your deck, then start.';
  return null;
}

function Lobby({ host }: { host: HostMultiplayer }) {
  const actions = useActions();
  const precons = usePrecons();
  const { choices } = useDeckChoices();
  const name = useAccountName() ?? 'Host';
  const view = useSyncExternalStore(host.subscribe, host.snapshot, host.snapshot);
  // The Claude opponent (issue 624), when the host has a key: it plays every AI seat, through the host's own key.
  const claude = useClaudeChoice();
  /** What the deck dialog is for: the host's deck, a new AI (`key` null) or the AI of `key`. */
  const [picking, setPicking] = useState<
    { readonly who: 'me' } | { readonly who: 'ai'; readonly key: string | null } | null
  >(null);
  const [problem, setProblem] = useState<string | null>(null);
  const [starting, setStarting] = useState(false);

  useEffect(() => {
    void host.open(name);
  }, [host, name]);

  const deckName = (id: string) => choices.find((c) => c.id === id)?.name ?? id;
  const connected = view.guests.filter((g) => g.state === 'connected');
  const seats = seatCount(connected.length, view.ais.length);
  const blocker = startBlocker(view);

  async function start() {
    const hostDeckId = view.hostDeck?.id;
    if (hostDeckId === undefined) return;
    setProblem(null);
    setStarting(true);
    try {
      const hostDeck = await precons.prepare(hostDeckId);
      if (!hostDeck.ok) throw new Error(hostDeck.reason);
      // The lobby as it is now: the order on screen is the order of the seats.
      const now = host.snapshot();
      const late = startBlocker(now);
      if (late !== null) throw new Error(late);
      const ready = new Map(host.ready().map((g) => [g.key, g]));
      const others: OtherSeat[] = [];
      const seatOf = new Map<string, number>();
      for (const key of seatKeys(now.lobby)) {
        const guest = ready.get(key);
        if (guest !== undefined) {
          seatOf.set(guest.peer, others.length + 1);
          others.push({ kind: 'guest', name: guest.name, replay: guest.replay, deck: guest.deck });
          continue;
        }
        const ai = now.ais.find((a) => a.key === key);
        if (ai === undefined) throw new Error('A friend is not ready any more.');
        const prepared = await precons.prepare(ai.id);
        if (!prepared.ok) throw new Error(prepared.reason);
        others.push({ kind: 'ai', deck: prepared });
      }
      const tableSeats: TableSeat[] = [
        { name, deck: hostDeck.info.name, human: true },
        ...others.map((o) =>
          o.kind === 'guest'
            ? { name: o.name, deck: o.replay.name, human: true }
            : { name: 'AI', deck: o.deck.info.name, human: false },
        ),
      ];
      const options = multiplayerOptions({
        seed: randomSeed(),
        hostName: name,
        host: hostDeck,
        others,
        kind: claude.on ? 'claude' : 'normal',
        seatLabels: tableSeats.map(seatLabelOf),
      });
      await host.start({ seatOf, seats: tableSeats }, () => actions.startGame(options));
    } catch (error) {
      setProblem(error instanceof Error ? error.message : String(error));
    } finally {
      setStarting(false);
    }
  }

  const aiKeys = view.ais.map((a) => a.id);
  return (
    <main className="scr-menu lobby" data-testid="lobby">
      <header className="scr-menu-head">
        <h1>Play with friends</h1>
        <p className="scr-tagline">
          Send this link to the friends you want to play with. They need no account. The link lets
          their browser connect to yours, so send it only to them.
        </p>
      </header>
      <section className="scr-card lobby-card" aria-labelledby="lobby-link-h">
        <h2 id="lobby-link-h">Invite link</h2>
        {view.status === 'creating' && <p className="scr-help">Making the table…</p>}
        {view.status === 'failed' && (
          <p className="scr-note" role="alert">
            The table could not be made: {view.problem}
          </p>
        )}
        {view.invite !== null && <InviteShare link={view.invite} hostName={name} />}
        {view.status === 'reconnecting' && (
          <p className="scr-help" role="status">
            Your page lost the table’s server for a moment; it is reconnecting. Friends already
            connected stay connected.
          </p>
        )}
        {view.status === 'closed' && view.problem !== null && (
          <p className="scr-note" role="alert">
            The table is closed: {view.problem}
          </p>
        )}
      </section>
      <section className="scr-card lobby-card" aria-labelledby="lobby-players-h">
        <div className="lobby-card-head">
          <h2 id="lobby-players-h">Seats and turn order</h2>
          {view.lobby.seats.length > 2 && (
            <button
              type="button"
              className="scr-btn lobby-small-btn"
              onClick={() => host.shuffle()}
            >
              Shuffle the order
            </button>
          )}
        </div>
        <p className="scr-help lobby-order-help">
          Play goes down this list, then back to the top. Who takes the first turn is picked at
          random when the game starts.
        </p>
        <SeatList
          lobby={view.lobby}
          controls={{
            onMove: (key, delta) => host.move(key, delta),
            onRemove: (seat) => {
              if (seat.kind === 'ai') host.removeAi(seat.key);
              else if (window.confirm(`Remove ${seatName(seat)} from the table?`)) {
                host.removeGuest(seat.key);
              }
            },
            onChangeDeck: (seat) =>
              setPicking(seat.kind === 'host' ? { who: 'me' } : { who: 'ai', key: seat.key }),
          }}
        />
        {view.guests.length === 0 && (
          <p className="scr-help">
            No friends yet: they show up here as soon as they open the link.
          </p>
        )}
        {seats.empty > 0 && (
          <p className="lobby-add">
            <button
              type="button"
              className="scr-link"
              onClick={() => setPicking({ who: 'ai', key: null })}
            >
              Add an AI player
            </button>{' '}
            <span className="scr-help">
              ({seats.empty} empty {seats.empty === 1 ? 'seat' : 'seats'})
            </span>
          </p>
        )}
        {view.ais.length > 0 && (
          <div className="scr-card-row">
            <OpponentChoice choice={claude} />
          </div>
        )}
      </section>
      <section className="scr-card lobby-card lobby-start" aria-label="Start">
        {problem !== null && (
          <p className="scr-note" role="alert">
            {problem}
          </p>
        )}
        {blocker !== null && (
          <p className="scr-help" role="status" data-testid="lobby-waiting">
            {blocker}
          </p>
        )}
        <div className="lobby-actions">
          <button
            type="button"
            className="scr-btn scr-btn-primary"
            disabled={starting || blocker !== null}
            onClick={() => void start()}
          >
            {starting ? 'Starting…' : 'Start game'}
          </button>
          <button
            type="button"
            className="scr-btn"
            onClick={() => {
              if (view.guests.length > 0 && !window.confirm('Close the table for everyone?'))
                return;
              host.close();
              actions.backToMenu();
            }}
          >
            Close the table
          </button>
        </div>
      </section>
      {picking !== null && (
        <DeckDialog
          key={picking.who === 'me' ? 'me' : `ai-${picking.key}`}
          title={picking.who === 'me' ? 'Choose your deck' : 'Choose the AI player’s deck'}
          prompt={
            picking.who === 'me'
              ? "Select the deck you'll play in this game."
              : 'Select the deck this AI player will play.'
          }
          decks={choices}
          error={null}
          busy={false}
          {...(picking.who === 'ai' ? { initialTab: 'precon' as const } : {})}
          excludeIds={[view.hostDeck?.id ?? null, ...aiKeys].filter(
            (id): id is string => id !== null,
          )}
          onChoose={(id) => {
            if (picking.who === 'me') host.setHostDeck(id, deckName(id));
            else if (picking.key === null) host.addAi(id, deckName(id));
            else host.changeAi(picking.key, id, deckName(id));
            setPicking(null);
          }}
          onCancel={() => setPicking(null)}
        />
      )}
    </main>
  );
}
