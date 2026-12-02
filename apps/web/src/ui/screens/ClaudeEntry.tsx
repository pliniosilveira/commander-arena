/**
 * The Claude opponent on the start screen (issue 624): a compact choice of opponent, "Built-in AI" or "Claude
 * (your API key)", and a button to the Claude page with its status ("ready" with a saved key, "set up" without).
 * Choosing Claude without a key opens that page.
 */
import { useState } from 'react';
import { readKey, readOpponent, storeOpponent } from '../../game/claude/settings';
import { useActions } from '../store-context';
import '../board/claude.css';

/** Whether the menu's games are against Claude: read once, then kept by the menu. */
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

export function ClaudeEntry({
  opponent,
  onOpponent,
}: {
  opponent: boolean;
  onOpponent: (on: boolean) => void;
}) {
  const actions = useActions();
  const [ready] = useState(() => readKey() !== null);
  const claude = opponent && ready;
  return (
    <div className="scr-claude-entry">
      <div className="scr-seg-group">
        <span id="scr-ai-label" className="scr-seg-label">
          Opponent
        </span>
        <fieldset className="scr-seg" aria-labelledby="scr-ai-label">
          <label className="scr-seg-opt">
            <input
              type="radio"
              name="scr-ai"
              checked={!claude}
              onChange={() => onOpponent(false)}
            />
            <span>Built-in AI</span>
          </label>
          <label className="scr-seg-opt">
            <input
              type="radio"
              name="scr-ai"
              checked={claude}
              onChange={() => (ready ? onOpponent(true) : actions.openClaude())}
            />
            <span>Claude (your API key)</span>
          </label>
        </fieldset>
      </div>
      <button
        type="button"
        className="scr-btn"
        data-claude-ready={ready}
        onClick={() => actions.openClaude()}
      >
        Claude opponent: {ready ? 'ready' : 'set up'}
      </button>
    </div>
  );
}
