/**
 * Noun rules of group B of the Eldrazi Unbound deck: "target spell or ability that targets a permanent you control" (Not of This World) and "target spell with mana value X" (Kozilek, the
 * Great Distortion).
 */
import { literal, map, pattern } from '../../combinators';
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

const MV_ID = 'noun.target-spell-mana-value-of-discarded';

/**
 * `noun.target-spell-mana-value-of-discarded`: "target spell with mana value X" (Kozilek, the Great Distortion; CR 405.1, 115.1, 202.3, 602.2b). The X is the mana value of the card the cost
 * of the same ability discards (`cost.discard-mana-value-x`), so the spell is any spell whose mana value a card of the hand has; the engine's stack filter of a spell, with the discard
 * cost carrying the mana value (`manaValueOfTarget`). The lowering of the counter reads it only in an ability with that cost. Not read: a plural, "target spell" alone, a number, "or less",
 * another letter, a kind of spell, another controller.
 */
export const NOUN_TARGET_SPELL_MANA_VALUE_OF_DISCARDED = defineRule<IrNoun>({
  id: MV_ID,
  family: 'noun',
  leading: ['target'],
  cites: [
    'CR 405.1 (Stack)',
    'CR 115.1 (Targets)',
    'CR 202.3 (Mana Value)',
    'CR 602.2b (Activating Activated Abilities)',
  ],
  examples: ['target spell with mana value X'],
  rejects: [
    'target spells with mana value X',
    'target spell',
    'target spell with mana value 3',
    'target spell with mana value X or less',
    'target spell with mana value Y',
    'target creature spell with mana value X',
    'target spell you control with mana value X',
    'spell with mana value X',
  ],
  parse: node<Bare, IrNoun>(
    MV_ID,
    map(
      pattern(/target spell with mana value X(?![\p{L}\p{N}])(?! or )/iu),
      (m): Bare => ({
        kind: 'noun',
        det: 'target',
        filter: { zone: 'stack', stackKind: 'spell', raw: m[0], manaValueOfDiscarded: true },
        upTo: false,
        plural: false,
        other: false,
      }),
    ),
    (b) => b,
  ),
});

export const UNBOUND_B_NOUN_RULES = [
  NOUN_TARGET_SPELL_OR_ABILITY_TARGETING_YOUR_PERMANENT,
  NOUN_TARGET_SPELL_MANA_VALUE_OF_DISCARDED,
];
