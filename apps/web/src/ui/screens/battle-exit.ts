/**
 * The way out of a campaign battle (issue 1175): the game-over screen and "Leave game" both go back to the story with the
 * battle's result. Leaving a battle before its end counts as a loss, so an ordinary battle cannot be started again that way.
 */
import { estimatedCost } from '../../game/claude/session';
import { useClaudeSession } from '../claude-context';
import { useActions, useApp } from '../store-context';
import { battleResultOf } from './game-over-model';

/** In a campaign battle: a function that goes back to the story (`leaving` before the end: a loss). Otherwise null. */
export function useBattleExit(): ((leaving: boolean) => void) | null {
  const battle = useApp((s) => s.battle);
  const view = useApp((s) => s.snapshot?.view ?? null);
  const log = useApp((s) => s.log);
  const claude = useApp((s) => s.options?.ai === 'claude');
  const usage = useClaudeSession().usage;
  const { finishBattle } = useActions();
  if (battle === null || view === null) return null;
  return (leaving) => {
    const result = battleResultOf(view, log, claude, leaving);
    if (result !== null) finishBattle(result, claude ? estimatedCost(usage) : 0);
  };
}
