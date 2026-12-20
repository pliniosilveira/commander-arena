/**
 * Noun rule of Verdant Command (issue 1158): "target loyalty ability of a planeswalker".
 */
import { map, pattern } from '../../combinators';
import type { IrNoun } from '../../ir/types';
import { defineRule, node } from '../registry';

type Bare = Omit<IrNoun, 'span' | 'rule'>;

const ID = 'noun.target-loyalty-ability';

/**
 * `noun.target-loyalty-ability`: "target loyalty ability of a planeswalker" (Verdant Command; CR 606.2: an activated ability with a loyalty symbol in its cost is a loyalty ability;
 * CR 113.3b, 405.1, 701.6a: an activated ability is an object on the stack and may be countered). The engine's stack filter `stackKind: 'loyaltyAbility'` with `abilitySource` a planeswalker
 * (CR 113.7a: the source as it is, or as it last was). Countering it leaves the loyalty cost paid (CR 701.6a, 602.2b). Not read: a plural, a controller, "of a creature", "target loyalty
 * ability" with no source.
 */
export const NOUN_TARGET_LOYALTY_ABILITY = defineRule<IrNoun>({
  id: ID,
  family: 'noun',
  leading: ['target'],
  cites: [
    'CR 606.2 (Loyalty Abilities)',
    'CR 113.3b (Abilities)',
    'CR 113.7a (Abilities)',
    'CR 701.6a (Counter)',
    'CR 115.1 (Targets)',
  ],
  examples: ['target loyalty ability of a planeswalker'],
  rejects: [
    'target loyalty abilities of planeswalkers',
    'target loyalty ability',
    'target loyalty ability of a creature',
    'target loyalty ability of a planeswalker you control',
    'loyalty ability of a planeswalker',
  ],
  parse: node<Bare, IrNoun>(
    ID,
    map(
      pattern(/target loyalty ability of a planeswalker(?![\p{L}\p{N}'’]| you | an opponent )/iu),
      (m): Bare => ({
        kind: 'noun',
        det: 'target',
        filter: {
          zone: 'stack',
          stackKind: 'loyaltyAbility',
          abilitySource: { types: ['planeswalker'], raw: 'planeswalker' },
          raw: m[0],
        },
        upTo: false,
        plural: false,
        other: false,
      }),
    ),
    (b) => b,
  ),
});

export const LOYALTY_ABILITY_NOUN_RULES = [NOUN_TARGET_LOYALTY_ABILITY];
