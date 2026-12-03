/**
 * Noun rule of group B of the Eldrazi Unbound deck: "target spell or ability that targets a permanent you control" (Not of This World).
 */
import { literal, map } from '../../combinators';
import type { IrNoun } from '../../ir/types';
import { defineRule, node } from '../registry';

type Bare = Omit<IrNoun, 'span' | 'rule'>;

const ID = 'noun.target-spell-or-ability-targeting-your-permanent';

/**
 * `noun.target-spell-or-ability-targeting-your-permanent`: "target spell or ability that targets a permanent you control" (CR 405.1, 113.3b, 113.3c: a spell and an activated or triggered
 * ability are objects on the stack and may be countered; CR 115.1, 601.2c: the targets a spell or ability has were chosen as it was put on the stack). One target, any spell or ability on the
 * stack with a chosen target that is a permanent the player the ability belongs to controls: the engine's stack filter with `targetsObject` of a battlefield permanent that player controls. Not
 * read: a plural, "target spell", a player, another kind of permanent, another controller, a second kind of target ("or you").
 */
export const NOUN_TARGET_SPELL_OR_ABILITY_TARGETING_YOUR_PERMANENT = defineRule<IrNoun>({
  id: ID,
  family: 'noun',
  leading: ['target'],
  cites: [
    'CR 405.1 (Stack)',
    'CR 113.3b (Abilities)',
    'CR 113.3c (Abilities)',
    'CR 115.1 (Targets)',
    'CR 601.2c (Casting Spells)',
    'CR 701.6a (Counter)',
  ],
  examples: ['target spell or ability that targets a permanent you control'],
  rejects: [
    'target spells or abilities that target a permanent you control',
    'target spell that targets a permanent you control',
    'target spell or ability that targets a creature you control',
    'target spell or ability that targets a permanent',
    'target spell or ability that targets a permanent an opponent controls',
    'target spell or ability that targets you or a permanent you control',
    'target spell or ability that targets permanents you control',
    'target spell or ability',
    'spell or ability that targets a permanent you control',
  ],
  parse: node<Bare, IrNoun>(
    ID,
    map(
      literal('target spell or ability that targets a permanent you control'),
      (raw): Bare => ({
        kind: 'noun',
        det: 'target',
        filter: { zone: 'stack', raw, targets: { controller: 'you', raw } },
        upTo: false,
        plural: false,
        other: false,
      }),
    ),
    (b) => b,
  ),
});

export const UNBOUND_B_NOUN_RULES = [NOUN_TARGET_SPELL_OR_ABILITY_TARGETING_YOUR_PERMANENT];
