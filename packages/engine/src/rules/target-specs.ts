/**
 * The face of a spell and the target slots of a spell or ability on the stack (CR 601.2c, 113.7a), apart from `rules/legality.ts` (which re-exports them) so that the code that
 * reads "a permanent that spell could target" (`rules/copy-candidates.ts`, read by conditions) does not import the legality of casting, which reads conditions itself.
 */

import type { TargetSpec } from '../ast/types';
import type { CardFace } from '../cards/definition';
import { definitionOf, printedCard } from '../state/ops';
import type { GameObject, GameState } from '../state/types';
import { auraTargetSpec, BESTOW_TARGET_SPEC } from './attach';
import { AWAKEN_TARGET_SPEC } from './awaken';
import { castInOwnMainPhase } from './cast-phase';
import { isFaceDown } from './face-down';
import { printedFaceOf } from './layouts';
import { chosenModeSpecs, modalOfAbility, modalOfSpellText } from './modes';
import { MUTATE_TARGET_SPEC } from './mutate-target';

export function faceOf(
  state: GameState,
  obj: GameObject,
  /** CR 702.148a (Cleave): the spell is cast for its cleave cost: its text is the one without the words in square brackets. */
  cleaved = obj.stack?.alt === 'cleave' && obj.stack.ability == null,
): CardFace | null {
  // A copy of a spell has the face it copies (CR 707.10, D-129).
  const card = printedCard(obj);
  if (card === null) return null;
  const face = printedFaceOf(definitionOf(state, card), obj);
  if (!cleaved || face === null) return face;
  const cleave = face.alternativeCosts?.find((alt) => alt.kind === 'cleave');
  return cleave?.kind === 'cleave' ? { ...face, spell: cleave.spell } : face;
}

/**
 * The target slots of a spell, or of an ability on the stack (which keeps its own text, CR 113.7a).
 * An Aura spell has one more, first: the object its enchant ability names (CR 303.4a).
 */
export function targetSpecsOf(
  state: GameState,
  obj: GameObject,
  /** The spell is cast for its overload cost (D-121): it has no targets, whatever its text said. */
  overloaded = obj.stack?.alt === 'overload',
  /** D-181: whether the spell is kicked, for the slots that exist only if it was (or was not): the spell on the stack says so; a card not cast yet is asked both ways. */
  kicked = obj.stack?.kicked === true,
  /** Whether Gift was promised. Before casting, callers can ask either branch. */
  giftPromised = obj.stack?.giftTo !== undefined,
  /** CR 702.103b: the spell is cast for its bestow cost: an Aura spell with "enchant creature", whatever its card is. */
  bestowed = obj.stack?.alt === 'bestow',
  /** CR 702.140a: the spell is cast for its mutate cost: a mutating creature spell, which has a target of its own first. */
  mutating = obj.stack?.alt === 'mutate',
  /** CR 702.113b: the spell is cast for its awaken cost: it has the target of the awaken spell ability, a land its caster controls, after the others. */
  awakened = obj.stack?.alt === 'awaken',
  /** CR 702.148a: the spell is cast for its cleave cost: the slots of the text without the bracketed words. */
  cleaved = obj.stack?.alt === 'cleave',
): readonly TargetSpec[] {
  // CR 702.96b: a spell cast for its overload cost won't require any targets.
  if (overloaded && obj.stack?.ability == null) return [];
  const ability = obj.stack?.ability;
  const chosenModes = obj.stack?.chosenModes ?? [];
  if (ability) {
    // A modal ability has the targets of the modes chosen for it, and no others (CR 700.2c, D-114).
    const modal = modalOfAbility(ability);
    return modal ? chosenModeSpecs(modal, chosenModes).map((e) => e.spec) : (ability.targets ?? []);
  }
  const face = faceOf(state, obj, cleaved);
  const modal = modalOfSpellText(face?.spell);
  // D-135: a slot with a gift condition is chosen only in the matching promised or unpromised branch.
  const promised = giftPromised;
  const declared = (
    modal ? chosenModeSpecs(modal, chosenModes).map((e) => e.spec) : (face?.spell?.targets ?? [])
  )
    .filter((spec) => spec.ifGiftPromised === undefined || spec.ifGiftPromised === promised)
    // CR 702.33g, 601.2c (D-181): a slot of the kicked spell's text, or of the unkicked spell's, is chosen only in that case.
    .filter((spec) => (spec.ifKicked !== true || kicked) && (spec.unlessKicked !== true || !kicked))
    // Issue 244, CR 601.2c: a slot of the text that applies only to a spell cast during its controller's main phase.
    .filter((spec) => spec.ifCastInOwnMain !== true || castInOwnMainPhase(state, obj));
  // Only a card that is not on the battlefield is being cast (an Aura permanent has no spell text).
  // CR 708.4, 702.37c: a card cast face down is a creature spell with no abilities: an Aura cast so has no enchant ability and no target (Gift of Doom).
  const aura =
    obj.zone === 'battlefield' || isFaceDown(obj)
      ? null
      : bestowed && obj.stack?.ability == null
        ? BESTOW_TARGET_SPEC
        : auraTargetSpec(face);
  const own = aura ?? (mutating && obj.zone !== 'battlefield' ? MUTATE_TARGET_SPEC : null);
  const first = own === null ? declared : [own, ...declared];
  return awakened && obj.zone !== 'battlefield' ? [...first, AWAKEN_TARGET_SPEC] : first;
}
