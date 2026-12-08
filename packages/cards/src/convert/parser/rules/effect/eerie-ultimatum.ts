/**
 * Effect rule of Eerie Ultimatum (issue 140, deck 20 Ways to Win): "Return any number of permanent cards with different names from your graveyard to the battlefield." The lowering is
 * in `lower/eerie-ultimatum.ts`.
 */
import { pattern } from '../../combinators';
import { defineRule, quietly } from '../registry';
import { type Clauses, single } from './operands';

const RULE = 'effect.return-any-number-different-names';

/**
 * `effect.return-any-number-different-names`: "return any number of permanent cards with different names from your graveyard to the battlefield" (Eerie Ultimatum; CR 608.2d: the
 * controller chooses as the instruction resolves, not a target; CR 201.2b: no two of the cards chosen have the same name; CR 110.4a: a permanent card; CR 110.2a: the cards enter
 * under the controller's control). The engine's `moveToZone` onto the battlefield of a `choose` selector over the controller's graveyard with `anyNumber`, `optional` and
 * `differentNames`. Not read: another kind of card, a number, "target", another zone or owner, another destination, "under ... control", "tapped", no "different names".
 */
export const EFFECT_RETURN_ANY_NUMBER_DIFFERENT_NAMES = defineRule<Clauses>({
  id: RULE,
  family: 'effect',
  leading: ['return'],
  cites: [
    'CR 608.2d (Resolving Spells and Abilities)',
    'CR 201.2b (Name)',
    'CR 110.4a (Permanents)',
    'CR 404.1 (Graveyard)',
  ],
  examples: [
    'return any number of permanent cards with different names from your graveyard to the battlefield',
    'Return any number of permanent cards with different names from your graveyard to the battlefield',
  ],
  rejects: [
    'return any number of permanent cards from your graveyard to the battlefield',
    'return any number of creature cards with different names from your graveyard to the battlefield',
    'return up to two permanent cards with different names from your graveyard to the battlefield',
    'return any number of target permanent cards with different names from your graveyard to the battlefield',
    'return any number of permanent cards with different names from an opponent’s graveyard to the battlefield',
    'return any number of permanent cards with different names from your graveyard to your hand',
    'return any number of permanent cards with different names from your graveyard to the battlefield under your control',
    'return any number of permanent cards with different names from your graveyard to the battlefield tapped',
    'return any number of permanent cards with different names from your graveyard to the battlefield and draw a card',
  ],
  parse: single(
    RULE,
    pattern(
      /return any number of permanent cards with different names from your graveyard to the battlefield(?![\p{L}\p{N}])(?!\s+(?:and|then|under|tapped)(?![\p{L}\p{N}]))/iu,
    ),
    () => ({ verb: 'returnAnyNumberDifferentNames', args: {} }),
  ),
});

/** Quiet: a line this rule does not read ("Return target creature card from your graveyard to the battlefield") must stop where it always did. */
export const EERIE_ULTIMATUM_EFFECT_RULES = [quietly(EFFECT_RETURN_ANY_NUMBER_DIFFERENT_NAMES)];
