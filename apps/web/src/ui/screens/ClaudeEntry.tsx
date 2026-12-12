/**
 * The Claude opponent on the start screen (issue 624), kept discreet: the built-in AI is the main way to play.
 * Without a saved key the menu is as it always was, with one small link to the Claude page. With a key, the
 * "Play a game" card also offers a compact opponent choice, "Built-in AI" (the default) or "Claude", remembered in
 * this browser; the link stays, for the models or to forget the key.
 */
import { useState } from 'react';
import { readKey, readOpponent, storeOpponent } from '../../game/claude/settings';
import { useActions } from '../store-context';
import '../board/claude.css';

export interface ClaudeChoice {
  /** A key is saved: the menu offers the choice. */
  readonly ready: boolean;
  /** The menu's games are against Claude. */
  readonly on: boolean;
  readonly set: (on: boolean) => void;
}

/** The menu's opponent choice, read when the menu mounts (it mounts again on the way back from the Claude page). */
export function useClaudeChoice(): ClaudeChoice {
  const [ready] = useState(() => readKey() !== null);
  const [on, setOn] = useState(() => readOpponent());
  return {
    ready,
    on: ready && on,
    set: (next) => {
      setOn(next);
      storeOpponent(next);
    },
  };
}

/** The compact opponent choice of the "Play a game" card; nothing without a saved key. */
export function OpponentChoice({ choice }: { choice: ClaudeChoice }) {
  if (!choice.ready) return null;
  return (
    <div className="scr-seg-group">
      <span id="scr-ai-label" className="scr-seg-label">
        Opponent
      </span>
      <fieldset className="scr-seg" aria-labelledby="scr-ai-label">
        <label className="scr-seg-opt">
          <input
            type="radio"
            name="scr-ai"
            checked={!choice.on}
            onChange={() => choice.set(false)}
          />
          <span>Built-in AI</span>
        </label>
        <label className="scr-seg-opt">
          <input type="radio" name="scr-ai" checked={choice.on} onChange={() => choice.set(true)} />
          <span>Claude</span>
        </label>
      </fieldset>
    </div>
  );
}

/** The small link to the Claude page, at the foot of the "Play a game" card. */
export function ClaudeEntry() {
  const actions = useActions();
  return (
    <p className="scr-claude-entry">
      <button type="button" className="scr-link" onClick={() => actions.openClaude()}>
        Play against Claude (your API key)
      </button>
    </p>
  );
}
