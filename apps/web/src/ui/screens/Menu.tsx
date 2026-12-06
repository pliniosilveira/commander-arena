/**
 * The start screen (SPEC 10 "Screens", issue 53): two cards, "Play a game" and "My decks", the
 * seed and mulligan settings and a short how-to. Start game opens two dialogs in turn, your deck and
 * the opponent's deck; choosing the second starts the game. My Decks opens the page that lists
 * and imports decks.
 */
import { useMemo, useState } from 'react';
import { type ChallengeLevel, deckChoices, emblemsFor, startChallengeOptions } from '../../precons';
import { ThemeToggle } from '../panels/ThemeToggle';
import { useChallenges, usePrecons } from '../precons-context';
import { useActions } from '../store-context';
import { useDeckChoices } from '../use-deck-choices';
import { ChallengeDialog } from './ChallengeDialog';
import { ClaudeEntry, OpponentChoice, useClaudeChoice } from './ClaudeEntry';
import { DeckDialog } from './DeckDialog';
import { GameHistoryCard } from './GameHistoryCard';
import {
  defaultDecks,
  type MenuForm,
  OPPONENT_ORDINALS,
  opponentDeckTitle,
  parseSeed,
  randomSeed,
  startFromForm,
  startTableFromForm,
} from './menu-model';
import {
  OPPONENT_COUNTS,
  type OpponentCount,
  readStoredOpponentCount,
  storeOpponentCount,
} from './opponent-count';
import './screens.css';

export const HOW_TO_PLAY: readonly string[] = [
  'Click a card in your hand to play a land or cast a spell. The game pays for it automatically unless you turn on manual mana payment.',
  'Hover a card to read it in the panel on the left. A click on the panel or any action closes it.',
  'Space passes priority or resolves what is on the stack. The game passes for you when you have nothing to do, except at the stops in Settings.',
  'Click the current step in the panel at the right to add or remove a stop there. Full Control stops at every priority.',
  'Pass Turn (P) skips the rest of your turn: combat, the later steps and your second main phase. It stops for a question, or for an opponent spell aimed at you or that you can answer; Esc cancels it. Full Control still stops at every step.',
  'Attack and block by clicking creatures and then confirming. Only legal choices can be clicked.',
  'Arrows on the screen point from a spell on the stack to its targets.',
];

/** The owner's GitHub Sponsors page. Sponsoring unlocks nothing: the game is free for everyone (Fan Content Policy). */
export const SPONSOR_URL = 'https://github.com/sponsors/pliniosilveira';

export function Menu() {
  const actions = useActions();
  const precons = usePrecons();
  const challenges = useChallenges();
  const { choices } = useDeckChoices();
  const [level, setLevel] = useState<ChallengeLevel>('easy');
  // With more than one opponent the deck dialog repeats, once per opponent, and the last deck starts
  // the game (`startTableFromForm`).
  const [opponents, setOpponentsState] = useState<OpponentCount>(
    () => readStoredOpponentCount() ?? 1,
  );
  const setOpponents = (n: OpponentCount) => {
    setOpponentsState(n);
    storeOpponentCount(n);
  };
  const [opponentIndex, setOpponentIndex] = useState(0);
  // The Claude opponent (issue 624): with a saved key the card offers it beside the built-in AI (the default).
  const claude = useClaudeChoice();
  const ai = claude.on ? ('claude' as const) : ('normal' as const);
  const [opponentDecks, setOpponentDecks] = useState<readonly string[]>([]);
  // Medium and Hard offer only the challenges that have emblems for them.
  const challengeChoices = useMemo(
    () =>
      deckChoices(challenges.list, [], []).filter(
        (choice) => level === 'easy' || emblemsFor(level, choice.id).length > 0,
      ),
    [challenges.list, level],
  );
  const [form, setForm] = useState<MenuForm>({
    ...defaultDecks(precons.list.map((p) => p.id)),
    seed: '',
    freeMulligan: true,
  });
  const [step, setStep] = useState<
    'home' | 'player' | 'opponent' | 'challenge-player' | 'challenge-pick'
  >('home');
  const [refused, setRefused] = useState<string | null>(null);
  const [starting, setStarting] = useState(false);
  const seedValid = parseSeed(form.seed).ok;
  const installed = precons.list.length > 0;

  // A precon that is not a valid, fully supported deck is refused with the reason (D-137).
  const choose = (id: string) => {
    if (step === 'player') {
      setForm({ ...form, humanDeck: id });
      setOpponentIndex(0);
      setOpponentDecks([]);
      setStep('opponent');
      return;
    }
    if (step === 'challenge-player') {
      setForm({ ...form, humanDeck: id });
      setStep('challenge-pick');
      return;
    }
    if (opponents > 1) {
      const decks = [...opponentDecks.slice(0, opponentIndex), id];
      setOpponentDecks(decks);
      if (decks.length < opponents) {
        setOpponentIndex(decks.length);
        return;
      }
      // The last opponent's deck ends the flow: the game starts with every deck chosen.
      setRefused(null);
      setStarting(true);
      void startTableFromForm(actions.startGame, { ...form, opponentDecks: decks, ai }, precons)
        .then((result) => {
          if (!result.started && result.kind === 'refused') setRefused(result.reason);
        })
        .finally(() => setStarting(false));
      return;
    }
    // The opponent's deck ends the flow: the game starts with the two decks chosen.
    const next = { ...form, aiDeck: id };
    setForm(next);
    setRefused(null);
    setStarting(true);
    void startFromForm(actions.startGame, { ...next, ai }, precons)
      .then((result) => {
        if (!result.started && result.kind === 'refused') setRefused(result.reason);
      })
      .finally(() => setStarting(false));
  };
  // The challenge ends the Challenges flow: the game starts against it.
  const chooseChallenge = (id: string) => {
    const parsed = parseSeed(form.seed);
    if (!parsed.ok) return;
    setRefused(null);
    setStarting(true);
    void startChallengeOptions(precons, challenges, {
      seed: parsed.seed ?? randomSeed(),
      humanDeck: form.humanDeck,
      challenge: id,
      level,
      freeMulligan: form.freeMulligan ?? true,
    })
      .then(async (result) => {
        if (result.ok) await actions.startGame({ ...result.options, intro: true });
        else setRefused(result.reason);
      })
      .finally(() => setStarting(false));
  };
  const closeFlow = () => {
    setRefused(null);
    setStep('home');
  };

  return (
    <main className="scr-menu">
      <header className="scr-menu-head">
        <h1>Commander Arena</h1>
        <p className="scr-tagline">
          An unofficial, free Magic: The Gathering Commander game: you against an AI, in your
          browser.
        </p>
      </header>

      <section className="scr-card" aria-labelledby="scr-play-h">
        <h2 id="scr-play-h">Play a game</h2>
        <p className="scr-help">Choose your deck and an opponent, then start a game.</p>
        <div className="scr-card-row">
          <button
            type="button"
            className="scr-btn scr-btn-primary"
            disabled={!seedValid || !installed}
            onClick={() => setStep('player')}
          >
            Start game
          </button>
          <OpponentChoice choice={claude} />
          <div className="scr-seg-group">
            <span id="scr-opponents-label" className="scr-seg-label">
              Number of opponents
            </span>
            <fieldset className="scr-seg" aria-labelledby="scr-opponents-label">
              {OPPONENT_COUNTS.map((n) => (
                <label key={n} className="scr-seg-opt">
                  <input
                    type="radio"
                    name="scr-opponents"
                    value={n}
                    checked={opponents === n}
                    onChange={() => setOpponents(n)}
                  />
                  <span>{n}</span>
                </label>
              ))}
            </fieldset>
          </div>
        </div>
        {!installed && (
          <p className="scr-note scr-no-precon" role="note">
            No precon is installed yet. You can still import your own deck.
          </p>
        )}
      </section>

      <ClaudeEntry />

      <section className="scr-card" aria-labelledby="scr-decks-h">
        <h2 id="scr-decks-h">My decks</h2>
        <p className="scr-help">Manage your saved decks and import a new decklist.</p>
        <div className="scr-modal-group">
          <button
            type="button"
            className="scr-btn scr-btn-primary"
            onClick={() => actions.openImport('import')}
          >
            Import deck
          </button>
          <button
            type="button"
            className="scr-btn scr-btn-primary"
            onClick={() => actions.openImport('decks')}
          >
            My Decks
          </button>
        </div>
      </section>

      <section className="scr-card" aria-labelledby="scr-challenges-h">
        <h2 id="scr-challenges-h">Challenges</h2>
        <p className="scr-help">Pick your deck and face a prepared opponent.</p>
        <div className="scr-modal-group">
          <button
            type="button"
            className="scr-btn scr-btn-primary"
            disabled={!seedValid || !installed}
            onClick={() => {
              setLevel('easy');
              setStep('challenge-player');
            }}
          >
            Easy
          </button>
          <button
            type="button"
            className="scr-btn scr-btn-primary"
            disabled={!seedValid || !installed}
            onClick={() => {
              setLevel('medium');
              setStep('challenge-player');
            }}
          >
            Medium
          </button>
          <button
            type="button"
            className="scr-btn scr-btn-primary"
            disabled={!seedValid || !installed}
            onClick={() => {
              setLevel('hard');
              setStep('challenge-player');
            }}
          >
            Hard
          </button>
        </div>
      </section>

      <div className="scr-start-row">
        <div className="scr-seed">
          <label htmlFor="scr-seed-input">Seed</label>
          <input
            id="scr-seed-input"
            className="scr-input"
            inputMode="numeric"
            placeholder="random"
            value={form.seed}
            aria-invalid={!seedValid}
            aria-describedby="scr-seed-help"
            onChange={(e) => setForm({ ...form, seed: e.target.value })}
          />
          <button
            type="button"
            className="scr-btn"
            onClick={() => setForm({ ...form, seed: String(randomSeed()) })}
          >
            Roll seed
          </button>
          <span id="scr-seed-help" className={seedValid ? 'scr-help' : 'scr-help scr-error'}>
            {seedValid
              ? 'The same seed and decks replay the same shuffle.'
              : 'Use a whole number from 0 to 4294967295.'}
          </span>
        </div>
        <label className="scr-check">
          <input
            type="checkbox"
            checked={form.freeMulligan ?? true}
            onChange={(e) => setForm({ ...form, freeMulligan: e.target.checked })}
          />
          Free first mulligan
        </label>
        <ThemeToggle />
      </div>

      <details className="scr-howto">
        <summary>How to play this build</summary>
        <ul>
          {HOW_TO_PLAY.map((line) => (
            <li key={line}>{line}</li>
          ))}
        </ul>
      </details>

      <GameHistoryCard />

      <p className="scr-help scr-support" data-testid="support-line">
        Enjoying Commander Arena? I build it in my spare time and it is free for everyone. If it has
        earned a spot in your playgroup, please{' '}
        <a href={SPONSOR_URL} target="_blank" rel="noopener noreferrer">
          tap for a little mana for the project
        </a>
        .
      </p>

      {step === 'challenge-pick' && (
        <ChallengeDialog
          challenges={challengeChoices}
          error={refused}
          busy={starting}
          onChoose={chooseChallenge}
          onBack={() => {
            setRefused(null);
            setStep('challenge-player');
          }}
          onCancel={closeFlow}
        />
      )}

      {step !== 'home' && step !== 'challenge-pick' && (
        <DeckDialog
          key={step === 'opponent' ? `opponent-${opponentIndex}` : step}
          title={
            step === 'opponent' ? opponentDeckTitle(opponentIndex, opponents) : 'Choose your deck'
          }
          prompt={
            step !== 'opponent'
              ? "Select the deck you'll play in this game."
              : opponents === 1
                ? 'Select the deck your opponent will play.'
                : `Select the deck the ${OPPONENT_ORDINALS[opponentIndex] ?? ''} opponent will play.`
          }
          decks={choices}
          error={step === 'opponent' ? refused : null}
          busy={starting}
          onChoose={choose}
          {...(step === 'opponent'
            ? {
                onBack: () =>
                  opponentIndex > 0 ? setOpponentIndex(opponentIndex - 1) : setStep('player'),
              }
            : {})}
          onCancel={closeFlow}
          excludeIds={
            step === 'opponent' ? [form.humanDeck, ...opponentDecks.slice(0, opponentIndex)] : []
          }
          onImport={() => actions.openImport('import')}
          {...(step === 'opponent' || !choices.some((deck) => deck.kind === 'saved')
            ? { initialTab: 'precon' as const }
            : {})}
        />
      )}
    </main>
  );
}
