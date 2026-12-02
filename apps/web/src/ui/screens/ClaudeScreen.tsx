/**
 * The Claude opponent's page (issue 624), opened from the menu: the player's Anthropic API key (kept in this
 * browser only, with a format check), how to get one, the models, a rough cost and this game's tokens. The links
 * and the Console's names (Billing, API keys, Create key) follow Anthropic's "Get your Claude API key" and "API
 * credits" documentation.
 */
import { useState } from 'react';
import { gameCostEstimate } from '../../game/claude/session';
import {
  CLAUDE_MODELS,
  type ClaudeModel,
  forgetKey,
  KEY_PREFIX,
  keyProblem,
  MODEL_NAMES,
  type ModelMode,
  maskedKey,
  readKey,
  readMode,
  readOpponent,
  storeKey,
  storeMode,
  storeOpponent,
} from '../../game/claude/settings';
import { ClaudeUsage } from '../panels/ClaudeUsage';
import { useActions } from '../store-context';
import '../board/claude.css';
import './screens.css';

export const KEY_NOTE =
  'Your key stays in this browser and is sent only to Anthropic’s API, directly from this browser.';

export const CONSOLE_URL = 'https://platform.claude.com/';
export const KEYS_URL = 'https://platform.claude.com/settings/keys';
export const GUIDE_URL = 'https://platform.claude.com/docs/en/get-api-key';
export const CREDITS_URL =
  'https://platform.claude.com/docs/en/about-claude/api-credits-for-subscribers';

const dollars = (n: number) => `$${n.toFixed(2)}`;

/** The rough cost line: the default tiers, then each model alone. */
export function costLine(): string {
  const single = (model: ClaudeModel) => gameCostEstimate({ kind: 'single', model });
  return `Rough cost of one game: about ${dollars(gameCostEstimate({ kind: 'tiers' }))} with the default models; ${dollars(single('claude-haiku-5-5'))} with Haiku only, ${dollars(single('claude-sonnet-5-5'))} with Sonnet only, ${dollars(single('claude-opus-5-5'))} with Opus only. An estimate from Anthropic’s list prices; long games and big boards cost more.`;
}

const external = { target: '_blank', rel: 'noopener noreferrer' } as const;

export function ClaudeScreen() {
  const actions = useActions();
  const [key, setKey] = useState<string | null>(() => readKey());
  const [draft, setDraft] = useState('');
  const [problem, setProblem] = useState<string | null>(null);
  const [opponent, setOpponentState] = useState(() => readOpponent());
  const [mode, setModeState] = useState<ModelMode>(() => readMode());
  const setOpponent = (on: boolean) => {
    setOpponentState(on);
    storeOpponent(on);
  };
  const setMode = (next: ModelMode) => {
    setModeState(next);
    storeMode(next);
  };
  const single: ClaudeModel = mode.kind === 'single' ? mode.model : 'claude-sonnet-5-5';

  return (
    <main className="scr-menu scr-claude-page">
      <header className="scr-claude-head">
        <button type="button" className="scr-btn" onClick={() => actions.backToMenu()}>
          Back to menu
        </button>
        <h1>Claude opponent</h1>
      </header>
      <p className="scr-tagline">
        Claude plans the opponent’s turns and the built-in AI carries them out. Each game makes a
        few calls to Claude a turn, billed to your own Anthropic account.
      </p>

      <section className="scr-card" aria-labelledby="scr-claude-key-h">
        <h2 id="scr-claude-key-h">Your API key</h2>
        {key === null ? (
          <form
            className="scr-claude-key"
            noValidate
            onSubmit={(e) => {
              e.preventDefault();
              const wrong = keyProblem(draft);
              setProblem(wrong);
              if (wrong !== null) return;
              storeKey(draft);
              setKey(readKey() ?? draft.trim());
              setDraft('');
              // A key set up from here is for playing: the next games are against Claude.
              setOpponent(true);
            }}
          >
            <label htmlFor="scr-claude-key-input">Anthropic API key</label>
            <input
              id="scr-claude-key-input"
              className="scr-input"
              type="password"
              autoComplete="off"
              spellCheck={false}
              placeholder={`${KEY_PREFIX}…`}
              value={draft}
              aria-invalid={problem !== null}
              aria-describedby="scr-claude-key-problem"
              onChange={(e) => {
                setDraft(e.target.value);
                setProblem(null);
              }}
            />
            <button type="submit" className="scr-btn scr-btn-primary">
              Save key
            </button>
            <span id="scr-claude-key-problem" className="scr-help scr-error" role="alert">
              {problem ?? ''}
            </span>
          </form>
        ) : (
          <div className="scr-claude-key">
            <span>
              Key saved: <code data-testid="claude-key-masked">{maskedKey(key)}</code>
            </span>
            <button
              type="button"
              className="scr-btn"
              onClick={() => {
                forgetKey();
                setKey(null);
                setOpponentState(false);
              }}
            >
              Forget key
            </button>
          </div>
        )}
        <p className="scr-help">{KEY_NOTE}</p>
        <label className="scr-check">
          <input
            type="checkbox"
            checked={opponent && key !== null}
            disabled={key === null}
            onChange={(e) => setOpponent(e.target.checked)}
          />
          Play against Claude in my next games
        </label>
      </section>

      <section className="scr-card" aria-labelledby="scr-claude-how-h">
        <h2 id="scr-claude-how-h">How to get a key</h2>
        <ol className="scr-claude-steps">
          <li>
            Sign in to the{' '}
            <a href={CONSOLE_URL} {...external}>
              Claude Console
            </a>
            , Anthropic’s developer console, or create an account there. If asked how you’ll use the
            API, choose <strong>Individual</strong>: your own keys and your own billing.
          </li>
          <li>
            Add credits under <strong>Billing</strong> in the Console. The API is billed separately
            from a Claude.ai subscription: a Pro plan includes no API credit, and the monthly API
            credits of Max, Ultra and Team plans must be{' '}
            <a href={CREDITS_URL} {...external}>
              claimed
            </a>{' '}
            first.
          </li>
          <li>
            Open the{' '}
            <a href={KEYS_URL} {...external}>
              API keys
            </a>{' '}
            page and click <strong>Create key</strong>. If the dialog first offers other ways to
            connect, choose <strong>Somewhere else</strong> or{' '}
            <strong>Continue with an API key</strong>. Name the key and keep the default workspace
            scope. If <strong>Create key</strong> is missing or disabled, your role may not allow
            it, or an admin turned off key creation.
          </li>
          <li>
            Copy the key (the Console shows the full key only once) and paste it above. It starts
            with <code>{KEY_PREFIX}</code>.
          </li>
        </ol>
        <p className="scr-help">
          Details in{' '}
          <a href={GUIDE_URL} {...external}>
            Anthropic’s guide
          </a>
          .
        </p>
        <p className="scr-help" data-testid="claude-cost-estimate">
          {costLine()}
        </p>
        <p className="scr-help">
          An organization with zero data retention or a customer-managed encryption key refuses
          calls from a browser; use a key from another organization.
        </p>
      </section>

      <section className="scr-card" aria-labelledby="scr-claude-models-h">
        <h2 id="scr-claude-models-h">Models</h2>
        <fieldset className="scr-claude-models" aria-label="Claude models">
          <label className="scr-check">
            <input
              type="radio"
              name="scr-claude-mode"
              checked={mode.kind === 'tiers'}
              onChange={() => setMode({ kind: 'tiers' })}
            />
            Haiku checks the plan, Sonnet plans, Opus for decisive turns (recommended)
          </label>
          <label className="scr-check">
            <input
              type="radio"
              name="scr-claude-mode"
              checked={mode.kind === 'single'}
              onChange={() => setMode({ kind: 'single', model: single })}
            />
            Use one model for everything
          </label>
          {mode.kind === 'single' && (
            <select
              aria-label="Model"
              value={single}
              onChange={(e) => {
                const model = CLAUDE_MODELS.find((m) => m === e.target.value);
                if (model !== undefined) setMode({ kind: 'single', model });
              }}
            >
              {CLAUDE_MODELS.map((m) => (
                <option key={m} value={m}>
                  {MODEL_NAMES[m]}
                </option>
              ))}
            </select>
          )}
        </fieldset>
        <ClaudeUsage />
      </section>
    </main>
  );
}
