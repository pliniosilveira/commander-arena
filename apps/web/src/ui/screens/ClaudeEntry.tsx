/**
 * The Claude opponent on the start screen (issue 624), kept discreet: the built-in AI is the main way to play.
 * One small link under the "Play a game" card opens the Claude page; when the player has turned Claude on there
 * (with a saved key), the link becomes a quiet note, "Opponent: Claude · change", so they know the next game
 * uses Claude. The opponent itself is chosen on the Claude page.
 */
import { readOpponent } from '../../game/claude/settings';
import { useActions } from '../store-context';
import '../board/claude.css';

/** Whether the menu's games are against Claude: turned on on the Claude page, with a saved key. */
export function useClaudeOpponent(): boolean {
  // Read on each render of the menu: the menu is mounted again when the player comes back from the Claude page.
  return readOpponent();
}

export function ClaudeEntry({ on }: { on: boolean }) {
  const actions = useActions();
  return (
    <p className="scr-claude-entry" data-claude-on={on}>
      {on ? (
        <>
          Opponent: Claude ·{' '}
          <button type="button" className="scr-link" onClick={() => actions.openClaude()}>
            change
          </button>
        </>
      ) : (
        <button type="button" className="scr-link" onClick={() => actions.openClaude()}>
          Play against Claude (your API key)
        </button>
      )}
    </p>
  );
}
