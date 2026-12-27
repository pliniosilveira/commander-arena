/**
 * `effect.return-that-many-sacrificed`: "Return that many creature cards from your graveyard to the battlefield." after a sacrifice (Lich-Knights' Conquest; CR 608.2c, 608.2d,
 * 701.21a, 400.7): as many cards as were sacrificed, chosen as the spell resolves (nothing is targeted), all of them if there are fewer. The engine's `moveToZone` of a `choose` of
 * that many graveyard cards (`lower/return-that-many.ts`, which requires the sacrifice just before). Not read: another card kind, zone or destination, "up to".
 */
import { literal, map, pattern, sequence } from '../../combinators';
import { defineRule, spanned } from '../registry';
import { type Clauses, single } from './operands';

const ID = 'effect.return-that-many-sacrificed';

export const EFFECT_RETURN_THAT_MANY_SACRIFICED = defineRule<Clauses>({
  id: ID,
  family: 'effect',
  leading: ['return'],
  cites: [
    'CR 608.2c (Resolving Spells and Abilities)',
    'CR 608.2d (Resolving Spells and Abilities)',
    'CR 701.21a (Sacrifice)',
    'CR 400.7 (General)',
  ],
  examples: ['return that many creature cards from your graveyard to the battlefield'],
  rejects: [
    'return up to that many creature cards from your graveyard to the battlefield',
    'return that many creature cards from your graveyard to your hand',
    'return that many cards from your graveyard to the battlefield',
    "return that many creature cards from target opponent's graveyard to the battlefield",
    'return that many creature cards from your graveyard to the battlefield tapped',
    'return that many creature cards to the battlefield',
  ],
  parse: single(
    ID,
    map(
      spanned(
        sequence(
          literal('return that many creature cards from your graveyard to the battlefield'),
          pattern(/(?![\p{L}\p{N}])(?! tapped| under)/u),
        ),
      ),
      () => null,
    ),
    () => ({ verb: 'returnThatManySacrificed', args: {} }),
  ),
});
