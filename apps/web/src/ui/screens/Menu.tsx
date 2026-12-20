/**
 * The start screen (SPEC 10 "Screens", issue 53): "Play solo", "Play with friends" and "Decks", a joke,
 * the request for support, and a Settings button at the foot (mulligan, opponent, account, theme and seed live
 * on the Settings screen, `SettingsScreen.tsx`). Start game opens two dialogs in turn, your deck and
 * the opponent's deck; choosing the second starts the game. My Decks opens the page that lists
 * and imports decks; Precons opens the page of the built-in decks.
 */
import { useState } from 'react';
import { usePrecons } from '../precons-context';
import { useActions } from '../store-context';
import { useDeckChoices } from '../use-deck-choices';
import { AccountChip } from './AccountChip';
import { useClaudeChoice } from './ClaudeEntry';
import { DeckDialog } from './DeckDialog';
import { InviteCard } from './InviteCard';
import { JokeBox } from './JokeBox';
import {
  defaultDecks,
  type MenuForm,
  OPPONENT_ORDINALS,
  opponentDeckTitle,
  parseSeed,
  startFromForm,
  startTableFromForm,
} from './menu-model';
import {
  OPPONENT_COUNTS,
  type OpponentCount,
  readStoredOpponentCount,
  storeOpponentCount,
} from './opponent-count';
import { readFreeMulligan, readSeedText } from './play-settings';
import { ResumeCard } from './ResumeCard';
import { SupportBox } from './SupportBox';
import './screens.css';

export function Menu() {
  const actions = useActions();
  const precons = usePrecons();
  const { choices } = useDeckChoices();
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
  // The Claude opponent (issue 624): chosen on the Settings screen, with a saved key; the built-in AI is the default.
  const claude = useClaudeChoice();
  const ai = claude.on ? ('claude' as const) : ('normal' as const);
  const [opponentDecks, setOpponentDecks] = useState<readonly string[]>([]);
  const [form, setForm] = useState<MenuForm>({
    ...defaultDecks(precons.list.map((p) => p.id)),
    // The mulligan and seed choices are made on the Settings screen.
    seed: readSeedText(),
    freeMulligan: readFreeMulligan(),
  });
  const [step, setStep] = useState<'home' | 'player' | 'opponent'>('home');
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
  const closeFlow = () => {
    setRefused(null);
    setStep('home');
  };

  return (
    <main className="scr-menu">
      <header className="scr-menu-head">
        <div className="scr-menu-title">
          <h1>Commander Arena</h1>
          <AccountChip />
        </div>
        <p className="scr-tagline">
          An unofficial, free Magic: The Gathering Commander game: you against an AI, in your
          browser.
        </p>
      </header>

      <ResumeCard />

      <div className="scr-menu-grid">
        <section className="scr-card" aria-labelledby="scr-play-h">
          <h2 id="scr-play-h">Play solo</h2>
          <p className="scr-help">Choose your deck, then start a game.</p>
          <div className="scr-card-row">
            <button
              type="button"
              className="scr-btn scr-btn-primary"
              disabled={!seedValid || !installed}
              onClick={() => setStep('player')}
            >
              Start game
            </button>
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
          {!seedValid && (
            <p className="scr-help scr-error" role="alert">
              The seed in Settings is not a whole number from 0 to 4294967295.
            </p>
          )}
          {!installed && (
            <p className="scr-note scr-no-precon" role="note">
              No precon is installed yet. You can still import your own deck.
            </p>
          )}
        </section>

        <InviteCard />
        <section className="scr-card" aria-labelledby="scr-campaign-h">
          <h2 id="scr-campaign-h">Story campaign</h2>
          <p className="scr-help">
            A story told by Claude as your Dungeon Master, with real games for its battles. Needs an
            account and your Anthropic API key.
          </p>
          <div className="scr-modal-group">
            <button
              type="button"
              className="scr-btn scr-btn-primary"
              onClick={() => actions.openCampaigns()}
            >
              Campaigns
            </button>
          </div>
        </section>
        <section className="scr-card" aria-labelledby="scr-decks-h">
          <h2 id="scr-decks-h">Decks</h2>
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
            <button
              type="button"
              className="scr-btn scr-btn-primary"
              onClick={() => actions.openImport('precons')}
            >
              Precons
            </button>
          </div>
        </section>
        <section className="scr-card" aria-labelledby="scr-settings-h">
          <h2 id="scr-settings-h">Settings</h2>
          <p className="scr-help">Mulligan, opponent, account, theme and seed.</p>
          <div className="scr-modal-group">
            <button
              type="button"
              className="scr-btn scr-btn-primary scr-settings-btn"
              onClick={() => actions.openSettings()}
            >
              <svg
                aria-hidden="true"
                width="18"
                height="18"
                viewBox="0 0 24 24"
                fill="none"
                stroke="currentColor"
                strokeWidth="2"
                strokeLinecap="round"
                strokeLinejoin="round"
              >
                <circle cx="12" cy="12" r="3" />
                <path d="M19.4 15a1.7 1.7 0 0 0 .3 1.8l.1.1a2 2 0 1 1-2.8 2.8l-.1-.1a1.7 1.7 0 0 0-1.8-.3 1.7 1.7 0 0 0-1 1.5V21a2 2 0 1 1-4 0v-.1a1.7 1.7 0 0 0-1.1-1.5 1.7 1.7 0 0 0-1.8.3l-.1.1a2 2 0 1 1-2.8-2.8l.1-.1a1.7 1.7 0 0 0 .3-1.8 1.7 1.7 0 0 0-1.5-1H3a2 2 0 1 1 0-4h.1a1.7 1.7 0 0 0 1.5-1.1 1.7 1.7 0 0 0-.3-1.8l-.1-.1a2 2 0 1 1 2.8-2.8l.1.1a1.7 1.7 0 0 0 1.8.3H9a1.7 1.7 0 0 0 1-1.5V3a2 2 0 1 1 4 0v.1a1.7 1.7 0 0 0 1 1.5 1.7 1.7 0 0 0 1.8-.3l.1-.1a2 2 0 1 1 2.8 2.8l-.1.1a1.7 1.7 0 0 0-.3 1.8V9a1.7 1.7 0 0 0 1.5 1H21a2 2 0 1 1 0 4h-.1a1.7 1.7 0 0 0-1.5 1z" />
              </svg>
              Settings
            </button>
          </div>
        </section>
      </div>

      <JokeBox />

      <SupportBox />

      {step !== 'home' && (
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
