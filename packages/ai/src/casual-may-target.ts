/**
 * "You may exile another target creature", "you may have target player lose 3 life": a plain "you may" whose whole effect falls on the target of the ability (issue 1073).
 * The words "exile", "lose", "discard" and "sacrifice" are there what happens to the target, not a price the agent pays, so the text alone (`COSTLY_OPTION` in
 * casual-permanents.ts) says no to a free removal. The target was chosen as the ability went on the stack (CR 603.3d) and the question comes as it resolves
 * (CR 603.5), so the answer is read from the ability on the stack: accepted when the effect falls on the opponents more than on the agent, declined otherwise
 * (a mandatory target can leave the agent only its own creature to aim at).
 */
import type {
  Action,
  ConfirmOptionalDecision,
  GameView,
  ObjectView,
} from '@commander-arena/engine';
import { findObject } from './casual-view';

type StackAbility = NonNullable<ObjectView['ability']>;
type AbilityEffect = StackAbility['effect'];

/** The effect the "you may" is about: the whole effect of an optional trigger, or the single `may` of its sequence. Null when it is neither. */
function optionalEffect(ability: StackAbility): AbilityEffect | null {
  if (ability.kind === 'triggered' && ability.optional === true) return ability.effect;
  const steps = ability.effect.kind === 'sequence' ? ability.effect.effects : [ability.effect];
  const asked = steps.filter((e) => e.kind === 'may');
  const only = asked[0];
  return asked.length === 1 && only?.kind === 'may' ? only.effect : null;
}

/** The target slot that the effect harms, when harming it is all the effect does. */
function harmedSlot(effect: AbilityEffect): string | null {
  if (effect.kind === 'exile') return effect.objects.kind === 'target' ? effect.objects.id : null;
  if (effect.kind === 'loseLife' || effect.kind === 'discard' || effect.kind === 'sacrifice')
    return effect.player?.kind === 'target' ? effect.player.id : null;
  return null;
}

/** The answer to a "you may" that only harms the target of its ability; null for any other question. */
export function answerHarmTarget(view: GameView, d: ConfirmOptionalDecision): Action | null {
  const source = findObject(view, d.source);
  if (source?.ability === undefined) return null;
  const effect = optionalEffect(source.ability);
  const slot = effect === null ? null : harmedSlot(effect);
  if (slot === null) return null;
  let balance = 0;
  for (const t of source.targets) {
    if (t.specId !== slot) continue;
    const object = t.kind === 'object' ? findObject(view, t.id) : undefined;
    // A card outside the battlefield has no controller (CR 109.4): its owner is who loses it.
    const seat =
      t.kind === 'player'
        ? t.seat
        : object?.zone === 'battlefield'
          ? object.controller
          : object?.owner;
    if (seat !== undefined) balance += seat === view.viewer ? -1 : 1;
  }
  return balance > 0 ? { kind: 'acceptOptional' } : { kind: 'declineOptional' };
}
