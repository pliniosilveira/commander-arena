/**
 * The agent decides for another player whose turn it controls (CR 723.1, Cruel Entertainment): the decision carries `control: 'turn'` and `onBehalfOf`, and the view holds that
 * player's hand (CR 723.4). The agent wastes the turn: it passes priority (nothing is cast, activated or played) and declares as few attackers and blockers as the engine lists as
 * legal. Every other question (a discard, a target of their trigger, an order) is answered as that player would, by the agent's usual logic on the view seen as theirs.
 */
import {
  type Action,
  type GameView,
  legalActionsForDecision,
  type PendingDecision,
} from '@commander-arena/engine';

export interface ControlledTurn {
  /** The answer, or null when the agent's usual logic answers `view` and `decision`. */
  readonly action: Action | null;
  readonly view: GameView;
  readonly decision: PendingDecision;
}

const size = (a: Action): number =>
  a.kind === 'declareAttackers'
    ? a.attacks.length
    : a.kind === 'declareBlockers'
      ? a.blocks.length
      : 0;

/** Null when `decision` is the agent's own. */
export function controlledTurn(view: GameView, decision: PendingDecision): ControlledTurn | null {
  const { onBehalfOf, control, ...own } = decision;
  if (control !== 'turn' || onBehalfOf === undefined) return null;
  const theirs = { ...own, seat: onBehalfOf } as PendingDecision;
  const seen: GameView = { ...view, viewer: onBehalfOf, pending: theirs };
  let action: Action | null = null;
  if (decision.kind === 'priority') {
    action = { kind: 'pass' };
  } else if (decision.kind === 'declareAttackers' || decision.kind === 'declareBlockers') {
    const listed = legalActionsForDecision(decision).filter((a) => a.kind === decision.kind);
    action = listed.sort((a, b) => size(a) - size(b))[0] ?? null;
  }
  return { action, view: seen, decision: theirs };
}
