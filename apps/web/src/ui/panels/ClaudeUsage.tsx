/**
 * The tokens of this game's calls to Claude, by model, and an estimated cost (issue 624): one discreet line in
 * Settings, shown only once a call was made.
 */

import { estimatedCost } from '../../game/claude/session';
import { modelLabel } from '../../game/claude-host';
import { useClaudeSession } from '../claude-context';

function tokens(n: number): string {
  return n < 1000 ? String(n) : `${(n / 1000).toFixed(1)}k`;
}

export function ClaudeUsage() {
  const { usage } = useClaudeSession();
  const models = Object.entries(usage);
  if (models.length === 0) return null;
  const parts = models.map(
    ([model, u]) =>
      `${modelLabel(model)}: ${u.calls} ${u.calls === 1 ? 'call' : 'calls'}, ${tokens(u.input + u.cacheRead + u.cacheWrite)} in, ${tokens(u.output)} out`,
  );
  return (
    <p className="pnl-note" data-testid="claude-usage">
      Claude this game: {parts.join(' · ')} · about US${estimatedCost(usage).toFixed(3)} (estimate)
    </p>
  );
}
