/**
 * The Settings screen, opened from the start screen: the game (free first mulligan), the opponent (built-in AI or
 * Claude), the account, the theme, the seed of the next game, and Labs: features still being tried, kept off the start
 * screen until they are ready (the story campaign, issue 1175). The start screen reads the mulligan and the seed
 * when it opens again (`play-settings.ts`).
 */
import { useState } from 'react';
import { ThemeToggle } from '../panels/ThemeToggle';
import { useActions } from '../store-context';
import { AccountCard } from './AccountCard';
import { ClaudeEntry, OpponentChoice, useClaudeChoice } from './ClaudeEntry';
import { parseSeed, randomSeed } from './menu-model';
import { readFreeMulligan, readSeedText, storeFreeMulligan, storeSeedText } from './play-settings';
import './screens.css';

export function SettingsScreen() {
  const actions = useActions();
  const claude = useClaudeChoice();
  const [mulligan, setMulligan] = useState(() => readFreeMulligan());
  const [seed, setSeedState] = useState(() => readSeedText());
  const setSeed = (text: string) => {
    setSeedState(text);
    storeSeedText(text);
  };
  const seedValid = parseSeed(seed).ok;

  return (
    <main className="scr-menu scr-settings-page">
      <header className="scr-claude-head">
        <button type="button" className="scr-btn" onClick={() => actions.backToMenu()}>
          Back to menu
        </button>
        <h1>Settings</h1>
      </header>

      <section className="scr-card" aria-labelledby="scr-set-game-h">
        <h2 id="scr-set-game-h">Game</h2>
        <label className="scr-check">
          <input
            type="checkbox"
            checked={mulligan}
            onChange={(e) => {
              setMulligan(e.target.checked);
              storeFreeMulligan(e.target.checked);
            }}
          />
          Free first mulligan
        </label>
        <p className="scr-help">Your first mulligan costs no card.</p>
      </section>

      <section className="scr-card" aria-labelledby="scr-set-opp-h">
        <h2 id="scr-set-opp-h">Opponents</h2>
        {claude.ready ? (
          <OpponentChoice choice={claude} />
        ) : (
          <p className="scr-help">
            The built-in AI is your opponent. Add an API key to play against Claude instead.
          </p>
        )}
        <ClaudeEntry />
      </section>

      <AccountCard />

      <section className="scr-card" aria-labelledby="scr-set-theme-h">
        <h2 id="scr-set-theme-h">Appearance</h2>
        <ThemeToggle />
      </section>

      <section className="scr-card" aria-labelledby="scr-set-seed-h">
        <h2 id="scr-set-seed-h">Seed game</h2>
        <div className="scr-seed">
          <label htmlFor="scr-seed-input">Seed</label>
          <input
            id="scr-seed-input"
            className="scr-input"
            inputMode="numeric"
            placeholder="random"
            value={seed}
            aria-invalid={!seedValid}
            aria-describedby="scr-seed-help"
            onChange={(e) => setSeed(e.target.value)}
          />
          <button type="button" className="scr-btn" onClick={() => setSeed(String(randomSeed()))}>
            Roll seed
          </button>
          <span id="scr-seed-help" className={seedValid ? 'scr-help' : 'scr-help scr-error'}>
            {seedValid
              ? 'The same seed and decks replay the same shuffle.'
              : 'Use a whole number from 0 to 4294967295.'}
          </span>
        </div>
      </section>

      <section className="scr-card" aria-labelledby="scr-set-labs-h">
        <h2 id="scr-set-labs-h">Labs</h2>
        <p className="scr-help">Features still being tried. They may change or break.</p>
        <h3 className="scr-labs-item">Story campaign</h3>
        <p className="scr-help">
          A story told by Claude as your Dungeon Master, with real games for its battles. Needs an
          account and your Anthropic API key.
        </p>
        <button type="button" className="scr-btn" onClick={() => actions.openCampaigns()}>
          Open story campaigns
        </button>
      </section>
    </main>
  );
}
