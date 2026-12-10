/**
 * The host's invite page (SPEC 4.5, issue 753 step 2; the full lobby is step 3): a signed-in player makes a table, copies the invite
 * link to friends, sees who joined and with which deck, picks their own deck and whether an AI sits in too (with the deck dialog of
 * the offline game), and starts the game.
 */
import { useEffect, useState, useSyncExternalStore } from 'react';
import type { HostMultiplayer } from '../../net/multiplayer';
import { seatLabelOf, type TableSeat } from '../../net/wire';
import { multiplayerOptions } from '../../precons/multiplayer';
import { useAccountName } from '../account-context';
import { useMultiplayer } from '../multiplayer-context';
import { usePrecons } from '../precons-context';
import { useActions } from '../store-context';
import { useDeckChoices } from '../use-deck-choices';
import { OpponentChoice, useClaudeChoice } from './ClaudeEntry';
import { DeckDialog } from './DeckDialog';
import { MAX_SEATS, seatCount } from './lobby-model';
import { randomSeed } from './menu-model';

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

function guestLine(g: {
  connected: boolean;
  deck: string | null;
  deckProblem: string | null;
  ready: boolean;
}): string {
  if (!g.connected) return 'connecting…';
  if (g.deck !== null) return g.ready ? `ready with ${g.deck}` : `${g.deck}, not ready yet`;
  if (g.deckProblem !== null) return `deck refused (${g.deckProblem})`;
  return 'choosing a deck…';
}

function Lobby({ host }: { host: HostMultiplayer }) {
  const actions = useActions();
  const precons = usePrecons();
  const { choices } = useDeckChoices();
  const name = useAccountName() ?? 'Host';
  const view = useSyncExternalStore(host.subscribe, host.snapshot, host.snapshot);
  const [myDeck, setMyDeck] = useState<string | null>(null);
  // The Claude opponent (issue 624), when the host has a key: it plays every AI seat, through the host's own key.
  const claude = useClaudeChoice();
  const [aiDecks, setAiDecks] = useState<readonly string[]>([]);
  /** What the deck dialog is for: the host's deck, a new AI (`index` null) or the AI at `index`. */
  const [picking, setPicking] = useState<
    { readonly who: 'me' } | { readonly who: 'ai'; readonly index: number | null } | null
  >(null);
  const [copied, setCopied] = useState(false);
  const [problem, setProblem] = useState<string | null>(null);
  const [starting, setStarting] = useState(false);

  useEffect(() => {
    void host.open(name);
  }, [host, name]);

  const deckName = (id: string | null) => choices.find((c) => c.id === id)?.name ?? null;
  // The game starts when every connected friend pressed Ready (a friend whose page dropped does not hold it up).
  const connected = view.guests.filter((g) => g.connected);
  const waiting = connected.filter((g) => !g.ready);
  // Seats: the host, each friend whose page is connected (even while choosing a deck), and each AI.
  const seats = seatCount(view.guests.filter((g) => g.connected).length, aiDecks.length);
  const over = seats.over;

  async function start() {
    if (myDeck === null) return;
    setProblem(null);
    setStarting(true);
    try {
      const hostDeck = await precons.prepare(myDeck);
      if (!hostDeck.ok) throw new Error(hostDeck.reason);
      const ais = [];
      for (const id of aiDecks) {
        const ai = await precons.prepare(id);
        if (!ai.ok) throw new Error(ai.reason);
        ais.push(ai);
      }
      const notReady = host.snapshot().guests.filter((g) => g.connected && !g.ready);
      if (notReady.length > 0) {
        throw new Error(`Waiting for ${notReady.map((g) => g.name).join(', ')} to be ready.`);
      }
      const guests = host.ready();
      if (guests.length === 0) throw new Error('Nobody has joined and pressed Ready yet.');
      if (seatCount(guests.length, ais.length).over) {
        throw new Error(`A game has at most ${MAX_SEATS} players: remove an AI player.`);
      }
      const seats: TableSeat[] = [
        { name, deck: hostDeck.info.name, human: true },
        ...guests.map((g) => ({ name: g.name, deck: g.replay.name, human: true })),
        ...ais.map((ai) => ({ name: 'AI', deck: ai.info.name, human: false })),
      ];
      const options = multiplayerOptions({
        seed: randomSeed(),
        hostName: name,
        host: hostDeck,
        guests,
        ais,
        kind: claude.on ? 'claude' : 'normal',
        seatLabels: seats.map(seatLabelOf),
      });
      await host.start(guests, seats, () => actions.startGame(options));
    } catch (error) {
      setProblem(error instanceof Error ? error.message : String(error));
      setStarting(false);
    }
  }

  return (
    <main className="scr-menu" data-testid="lobby">
      <header className="scr-menu-head">
        <h1>Invite friends</h1>
        <p className="scr-tagline">
          Send this link to the friends you want to play with. They need no account. The link shares
          your network address with them, so send it only to them.
        </p>
      </header>
      <section className="scr-card" aria-labelledby="lobby-link-h">
        <h2 id="lobby-link-h">Invite link</h2>
        {view.status === 'creating' && <p className="scr-help">Making the table…</p>}
        {view.status === 'failed' && (
          <p className="scr-note" role="alert">
            The table could not be made: {view.problem}
          </p>
        )}
        {view.invite !== null && (
          <div className="scr-card-row">
            <input
              className="scr-input"
              readOnly
              value={view.invite}
              aria-label="Invite link"
              data-testid="invite-link"
              onFocus={(e) => e.currentTarget.select()}
              style={{ flex: 1, minWidth: 0 }}
            />
            <button
              type="button"
              className="scr-btn"
              onClick={() => {
                const link = view.invite;
                if (link === null) return;
                void navigator.clipboard?.writeText(link).then(
                  () => setCopied(true),
                  () => undefined,
                );
              }}
            >
              {copied ? 'Copied' : 'Copy'}
            </button>
          </div>
        )}
        {view.status === 'reconnecting' && <p className="scr-help">Reconnecting to the table…</p>}
        {view.status === 'closed' && view.problem !== null && (
          <p className="scr-note">The table is closed: {view.problem}</p>
        )}
      </section>
      <section className="scr-card" aria-labelledby="lobby-players-h">
        <h2 id="lobby-players-h">Players</h2>
        <ul className="lobby-players" data-testid="lobby-players">
          <li>
            {name} (you): {deckName(myDeck) ?? 'no deck yet'}{' '}
            <button type="button" className="scr-link" onClick={() => setPicking({ who: 'me' })}>
              {myDeck === null ? 'Choose your deck' : 'Change'}
            </button>
          </li>
          {view.guests.length === 0 && <li className="scr-help">Waiting for friends to join…</li>}
          {view.guests.map((g) => (
            <li key={g.peer} data-testid="lobby-guest">
              {g.name}: {guestLine(g)}
            </li>
          ))}
          {aiDecks.map((id, index) => (
            // biome-ignore lint/suspicious/noArrayIndexKey: two AIs may play the same deck, so the seat is the key
            <li key={index} data-testid="lobby-ai">
              {deckName(id)} (AI){' '}
              <button
                type="button"
                className="scr-link"
                onClick={() => setPicking({ who: 'ai', index })}
              >
                Change
              </button>{' '}
              <button
                type="button"
                className="scr-link"
                onClick={() => setAiDecks(aiDecks.filter((_, i) => i !== index))}
              >
                Remove
              </button>
            </li>
          ))}
          {seats.empty > 0 && (
            <li>
              <button
                type="button"
                className="scr-link"
                onClick={() => setPicking({ who: 'ai', index: null })}
              >
                Add an AI player
              </button>{' '}
              <span className="scr-help">
                ({seats.empty} empty {seats.empty === 1 ? 'seat' : 'seats'})
              </span>
            </li>
          )}
        </ul>
        {over && (
          <p className="scr-note" role="alert">
            A game has at most {MAX_SEATS} players: remove an AI player to make room.
          </p>
        )}
        {aiDecks.length > 0 && (
          <div className="scr-card-row">
            <OpponentChoice choice={claude} />
          </div>
        )}
        {problem !== null && (
          <p className="scr-note" role="alert">
            {problem}
          </p>
        )}
        {waiting.length > 0 && (
          <p className="scr-help" role="status" data-testid="lobby-waiting">
            Waiting for {waiting.map((g) => g.name).join(', ')} to be ready…
          </p>
        )}
        <div className="scr-card-row">
          <button
            type="button"
            className="scr-btn scr-btn-primary"
            disabled={
              starting || over || connected.length === 0 || waiting.length > 0 || myDeck === null
            }
            onClick={() => void start()}
          >
            Start game
          </button>
          <button
            type="button"
            className="scr-btn"
            onClick={() => {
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
          key={picking.who === 'me' ? 'me' : `ai-${picking.index}`}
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
          excludeIds={[myDeck, ...aiDecks].filter((id): id is string => id !== null)}
          onChoose={(id) => {
            if (picking.who === 'me') setMyDeck(id);
            else if (picking.index === null) setAiDecks([...aiDecks, id]);
            else {
              const at = picking.index;
              setAiDecks(aiDecks.map((old, i) => (i === at ? id : old)));
            }
            setPicking(null);
          }}
          onCancel={() => setPicking(null)}
        />
      )}
    </main>
  );
}
