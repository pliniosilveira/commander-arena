/**
 * Effect rule of the Eldrazi Unbound deck (Geode Golem): "you may cast your commander from the command zone without paying its mana cost" (CR 608.2g, 118.9, 903.8): the engine's `castFree` of
 * a `choose` over the command zone with the filter `commander: 'yours'`. The commander tax is an additional cost and is still paid (CR 903.8; a ruling of the card).
 */
import { pattern } from '../../combinators';
import type { IrNoun } from '../../ir/types';
import { defineRule, quietly, spanned } from '../registry';
import { flag } from './dragons';
import { type Clauses, single } from './operands';

const ID = 'effect.cast-commander-free';

/**
 * `effect.cast-commander-free`: "you may cast your commander from the command zone without paying its mana cost" (CR 608.2g: the controller may cast the card as this resolves without paying
 * its mana cost; CR 903.3: their commander; CR 903.8: the tax). In a triggered ability the "you may" is the ability's own, so "cast your commander ..." is read as well. Not read: "your
 * commanders", another zone, "target", "this turn", a tail after the cost, a commander of another player.
 */
export const EFFECT_CAST_COMMANDER_FREE = defineRule<Clauses>({
  id: ID,
  family: 'effect',
  leading: ['you', 'cast'],
  cites: [
    'CR 608.2g (Resolving Spells and Abilities)',
    'CR 118.9 (Alternative Costs)',
    'CR 903.3 (Commander)',
    'CR 903.8 (Commander)',
  ],
  examples: [
    'you may cast your commander from the command zone without paying its mana cost',
    'cast your commander from the command zone without paying its mana cost',
  ],
  rejects: [
    'you may cast your commander from the command zone',
    'you may cast your commanders from the command zone without paying their mana costs',
    'you may cast your commander from your hand without paying its mana cost',
    'you may cast target commander from the command zone without paying its mana cost',
    'you may cast your commander from the command zone without paying its mana cost this turn',
    'you cast your commander from the command zone without paying its mana cost',
  ],
  parse: single(
    ID,
    spanned(
      pattern(
        /(you may )?cast your commander from the command zone without paying its mana cost(?![\p{L}\p{N}])(?! this turn)/iu,
      ),
    ),
    ({ span, value }) => {
      const objects: IrNoun = {
        kind: 'noun',
        det: 'a',
        filter: { commander: 'yours', raw: 'your commander from the command zone' },
        upTo: false,
        plural: false,
        other: false,
        span,
        rule: ID,
      };
      return {
        verb: 'castFree',
        args: {
          objects,
          play: flag(ID, false, span),
          mayWritten: flag(ID, value[1] !== undefined, span),
          commandZone: flag(ID, true, span),
        },
      };
    },
  ),
});

export const CAST_COMMANDER_FREE_EFFECT_RULES = [EFFECT_CAST_COMMANDER_FREE].map(quietly);
