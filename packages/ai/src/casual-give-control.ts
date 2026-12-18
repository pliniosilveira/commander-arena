/**
 * "You may have that opponent gain control of ~ until end of combat. If you do, choose a player or planeswalker that opponent is attacking. ~ is attacking that player or
 * planeswalker." (Tahngarth, First Mate; CR 508.4, 613.1b): a "you may" whose effect hands the agent's own permanent to another player, who attacks with it. The text alone
 * says yes to it (nothing in it is a price: `COSTLY_OPTION` in casual-permanents.ts), and so the agent would give its creature to an opponent that attacks the agent, to hit the
 * agent with it. The ability on the stack says what is meant; the answer is read from the combat:
 *
 * - a permanent the agent does not control is not its to give (null, answered as before);
 * - a hand-over with no attack after it, or one the agent would only suffer, is declined;
 * - the hand-over that sends the permanent at a player or planeswalker the new controller already attacks is accepted only when one of those is not the agent's: the agent
 *   chooses what the permanent attacks (`chooseAttackTargetAnswer`, which keeps it away from the agent's own), so at three or more seats it hits a third player, and with one
 *   opponent, who attacks the agent alone, it never helps.
 */
import type {
  Action,
  ConfirmOptionalDecision,
  Effect,
  GameView,
  SeatId,
} from '@commander-arena/engine';
import { findObject } from './casual-view';

/** The steps of an ability's effect: the effects of its sequence, or its one effect. */
const stepsOf = (effect: Effect): readonly Effect[] =>
  effect.kind === 'sequence' ? effect.effects : [effect];

/** True when the step hands the permanent with the ability to a player other than its controller, as a "you may" or an optional trigger's whole effect. */
function isGift(step: Effect): boolean {
  const gift = step.kind === 'may' ? step.effect : step;
  return (
    gift.kind === 'gainControl' &&
    gift.objects.kind === 'this' &&
    gift.player !== undefined &&
    gift.player.kind !== 'you'
  );
}

/** True when a creature of `taker` attacks a player, or a planeswalker of a player, who is not the agent. */
function attackedElsewhere(view: GameView, taker: SeatId): boolean {
  for (const attacker of view.combat?.attackers ?? []) {
    if (view.battlefield.find((o) => o.id === attacker.object)?.controller !== taker) continue;
    const target = attacker.target;
    const seat =
      target.kind === 'player'
        ? target.seat
        : view.battlefield.find((o) => o.id === target.object)?.controller;
    if (seat !== undefined && seat !== view.viewer) return true;
  }
  return false;
}

/** The answer to the hand-over of the agent's own permanent; null for any other question. */
export function answerGiveControl(view: GameView, d: ConfirmOptionalDecision): Action | null {
  const stacked = findObject(view, d.source);
  const ability = stacked?.ability;
  if (stacked === undefined || ability === undefined) return null;
  const steps = stepsOf(ability.effect);
  if (!steps.some(isGift)) return null;
  const permanent =
    stacked.abilitySource === undefined ? undefined : findObject(view, stacked.abilitySource);
  if (permanent === undefined || permanent.controller !== view.viewer) return null;
  const attacks = steps.some(
    (s) =>
      s.kind === 'conditional' &&
      s.effect.kind === 'enterAttacking' &&
      s.effect.amongAttacked === true,
  );
  return attacks && attackedElsewhere(view, view.activeSeat)
    ? { kind: 'acceptOptional' }
    : { kind: 'declineOptional' };
}
