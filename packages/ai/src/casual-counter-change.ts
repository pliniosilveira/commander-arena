/**
 * CasualAgent's answer to Clockspinning (`purpose` 'resolvingCounterChange', CR 122.1, 608.2d): a counter of the target is removed or another put. On the agent's own suspended card a time
 * counter comes off (the spell is cast sooner); on an opponent's one goes on. On a permanent, the agent's own gets another of a counter that helps (loses one that harms), and an
 * opponent's the other way round; the first option when nothing says which is better.
 */
import type { Action, ChooseOptionDecision, GameView } from '@commander-arena/engine';

const HARMFUL = new Set(['-1/-1', 'stun', 'finality', 'wither', 'doom']);
const PUT = 'Put another ';

export function chooseCounterChangeOption(view: GameView, d: ChooseOptionDecision): Action {
  const entry = view.stack.find((o) => o.id === d.source);
  const target = entry?.targets.find((t) => t.kind === 'object');
  const id = target?.kind === 'object' ? target.id : undefined;
  const permanent = view.battlefield.find((p) => p.id === id);
  const card = view.exile.find((c) => c.id === id);
  const mine = (permanent?.controller ?? card?.owner) === d.seat;
  const wanted = d.options.find((option) => {
    const put = option.startsWith(PUT);
    const kind = option.slice((put ? PUT : 'Remove a ').length, -' counter'.length);
    // A suspended card is not a permanent: taking time off the agent's own is good, adding to an opponent's is good.
    const good = permanent === undefined ? !put : put !== HARMFUL.has(kind);
    return mine ? good : !good;
  });
  return { kind: 'chooseOption', option: wanted ?? d.options[0] ?? '' };
}
