/**
 * The Claude opponent on the start screen (issue 624): the player's Anthropic API key (kept in this browser only),
 * the models, and the choice to play against Claude. Without a key the choice is unavailable.
 */
import { useState } from 'react';
import {
  CLAUDE_MODELS,
  type ClaudeModel,
  forgetKey,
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
import '../board/claude.css';

export const KEY_NOTE =
  'Your key is kept in this browser only and is sent only to Anthropic’s API, directly from this browser.';

/** Whether the next game is against Claude: read once, then kept by the menu. */
export function useClaudeChoice(): [boolean, (on: boolean) => void] {
  const [on, setOn] = useState(() => readOpponent());
  return [
    on,
    (next) => {
      setOn(next);
      storeOpponent(next);
    },
  ];
}

export function ClaudeCard({
  opponent,
  onOpponent,
}: {
  opponent: boolean;
  onOpponent: (on: boolean) => void;
}) {
  const [key, setKey] = useState<string | null>(() => readKey());
  const [draft, setDraft] = useState('');
  const [mode, setModeState] = useState<ModelMode>(() => readMode());
  const setMode = (next: ModelMode) => {
    setModeState(next);
    storeMode(next);
  };
  const single: ClaudeModel = mode.kind === 'single' ? mode.model : 'claude-sonnet-5-5';

  return (
    <section className="scr-card" aria-labelledby="scr-claude-h">
      <h2 id="scr-claude-h">Claude opponent (your API key)</h2>
      <p className="scr-help">
        Claude plans the opponent’s turns and the built-in AI carries them out. Each game makes a
        few calls a turn, billed to your Anthropic account.
      </p>
      {key === null ? (
        <form
          className="scr-claude-key"
          onSubmit={(e) => {
            e.preventDefault();
            if (draft.trim() === '') return;
            storeKey(draft);
            setKey(readKey() ?? draft.trim());
            setDraft('');
          }}
        >
          <label htmlFor="scr-claude-key-input">Anthropic API key</label>
          <input
            id="scr-claude-key-input"
            className="scr-input"
            type="password"
            autoComplete="off"
            spellCheck={false}
            placeholder="sk-ant-…"
            value={draft}
            onChange={(e) => setDraft(e.target.value)}
          />
          <button type="submit" className="scr-btn" disabled={draft.trim() === ''}>
            Save key
          </button>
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
              onOpponent(false);
            }}
          >
            Forget key
          </button>
        </div>
      )}
      <p className="scr-help">{KEY_NOTE}</p>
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
      <label className="scr-check">
        <input
          type="checkbox"
          checked={opponent && key !== null}
          disabled={key === null}
          onChange={(e) => onOpponent(e.target.checked)}
        />
        Opponent: Claude (your API key)
        {key === null ? ' — save a key first' : ''}
      </label>
    </section>
  );
}
