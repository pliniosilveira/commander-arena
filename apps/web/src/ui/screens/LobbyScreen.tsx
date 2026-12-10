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
import { DeckDialog } from './DeckDialog';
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
}): string {
  if (!g.connected) return 'connecting…';
  if (g.deck !== null) return `ready with ${g.deck}`;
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
  const [aiDeck, setAiDeck] = useState<string | null>(null);
  const [picking, setPicking] = useState<'me' | 'ai' | null>(null);
  const [copied, setCopied] = useState(false);
  const [problem, setProblem] = useState<string | null>(null);
  const [starting, setStarting] = useState(false);

  useEffect(() => {
    void host.open(name);
  }, [host, name]);

  const deckName = (id: string | null) => choices.find((c) => c.id === id)?.name ?? null;
  const ready = view.guests.filter((g) => g.connected && g.deck !== null);

  async function start() {
    if (myDeck === null) return;
    setProblem(null);
    setStarting(true);
    try {
      const hostDeck = await precons.prepare(myDeck);
      if (!hostDeck.ok) throw new Error(hostDeck.reason);
      const ai = aiDeck === null ? null : await precons.prepare(aiDeck);
      if (ai !== null && !ai.ok) throw new Error(ai.reason);
      const guests = host.ready();
      if (guests.length === 0) throw new Error('Nobody has joined with a deck yet.');
      const seats: TableSeat[] = [
        { name, deck: hostDeck.info.name, human: true },
        ...guests.map((g) => ({ name: g.name, deck: g.replay.name, human: true })),
        ...(ai === null ? [] : [{ name: 'AI', deck: ai.info.name, human: false }]),
      ];
      const options = multiplayerOptions({
        seed: randomSeed(),
        hostName: name,
        host: hostDeck,
        guests,
        ai,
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
            <button type="button" className="scr-link" onClick={() => setPicking('me')}>
              {myDeck === null ? 'Choose your deck' : 'Change'}
            </button>
          </li>
          {view.guests.length === 0 && <li className="scr-help">Waiting for friends to join…</li>}
          {view.guests.map((g) => (
            <li key={g.peer} data-testid="lobby-guest">
              {g.name}: {guestLine(g)}
            </li>
          ))}
          <li>
            {aiDeck === null ? (
              <button type="button" className="scr-link" onClick={() => setPicking('ai')}>
                Add an AI player
              </button>
            ) : (
              <>
                {deckName(aiDeck)} (AI){' '}
                <button type="button" className="scr-link" onClick={() => setPicking('ai')}>
                  Change
                </button>{' '}
                <button type="button" className="scr-link" onClick={() => setAiDeck(null)}>
                  Remove
                </button>
              </>
            )}
          </li>
        </ul>
        {problem !== null && (
          <p className="scr-note" role="alert">
            {problem}
          </p>
        )}
        <div className="scr-card-row">
          <button
            type="button"
            className="scr-btn scr-btn-primary"
            disabled={starting || ready.length === 0 || myDeck === null}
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
          key={picking}
          title={picking === 'me' ? 'Choose your deck' : 'Choose the AI player’s deck'}
          prompt={
            picking === 'me'
              ? "Select the deck you'll play in this game."
              : 'Select the deck the AI player will play.'
          }
          decks={choices}
          error={null}
          busy={false}
          {...(picking === 'ai' ? { initialTab: 'precon' as const } : {})}
          excludeIds={[myDeck, aiDeck].filter((id): id is string => id !== null)}
          onChoose={(id) => {
            if (picking === 'me') setMyDeck(id);
            else setAiDeck(id);
            setPicking(null);
          }}
          onCancel={() => setPicking(null)}
        />
      )}
    </main>
  );
}
