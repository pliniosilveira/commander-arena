/**
 * The foretell cost an effect gave a card as it became foretold (CR 702.143d: "That effect may give the card a foretell cost"): "Its foretell cost is its mana cost reduced by {2}"
 * (the effect `becomeForetold`, Ethereal Valkyrie). The card remembers the reduction (`GameObject.foretellGrant`), and the spell cast for it keeps it (`StackData.foretellGrant`, the card
 * is a new object on the stack, CR 400.7); the cost is read from the card's mana cost each time, so it is the cost of the card that is really there.
 */
import type { Cost } from '../ast/types';
import type { CardFace } from '../cards/definition';
import type { GameObject } from '../state/types';
import { manaSymbolsOf, namedAlternativeCostOf } from './alt-costs';
import { reduceGeneric, xSymbolCount } from './x-value';

/**
 * The foretell cost the card is cast for from exile (CR 702.143a, 702.143d): the cost its face lists, or the cost an effect gave it, and the cheaper of the two (fewer mana
 * symbols; the printed one when equal) when it has both, which the card's player would choose among. Null when it has neither. A mana cost with an {X} gives no cost: the effect's
 * words ("reduced by {2}") say nothing of the X, so the card is cast only for a foretell cost of its own.
 */
export function foretellCostFor(
  face: CardFace | null,
  object: Pick<GameObject, 'foretellGrant' | 'stack'>,
): readonly Cost[] | null {
  const printed = namedAlternativeCostOf(face, 'foretell');
  const grant = object.foretellGrant ?? object.stack?.foretellGrant;
  const mana = face?.manaCost;
  if (grant === undefined || mana === undefined || mana === null || xSymbolCount(mana) > 0) {
    return printed;
  }
  const given: readonly Cost[] = [{ kind: 'mana', symbols: reduceGeneric(mana, grant.reduce) }];
  if (printed === null) return given;
  return manaSymbolsOf(given).length < manaSymbolsOf(printed).length ? given : printed;
}
