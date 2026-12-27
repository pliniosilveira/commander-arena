/**
 * Noun rule of the Sublime Epiphany group (issue 100): "target activated or triggered ability".
 */
import { literal, map, optional, pattern, sequence } from '../../combinators';
import type { IrFilter, IrNoun } from '../../ir/types';
import { defineRule, node } from '../registry';

type Bare = Omit<IrNoun, 'span' | 'rule'>;

const ID = 'noun.target-activated-or-triggered-ability';

/**
 * `noun.target-activated-or-triggered-ability`: "target activated or triggered ability" (CR 113.3b, 113.3c, 405.1, 701.6a: an activated or triggered ability is an object on the stack
 * and may be countered). The engine's stack filter `stackKind: 'ability'`, which an activated ability and a triggered ability both are (a mana ability never uses the stack, CR 605.3b).
 * Not read: a plural, "target ability", "target triggered ability" alone, the other order, a spell as well.
 */
export const NOUN_TARGET_ACTIVATED_OR_TRIGGERED_ABILITY = defineRule<IrNoun>({
  id: ID,
  family: 'noun',
  leading: ['target', 'up'],
  cites: [
    'CR 113.3b (Abilities)',
    'CR 113.3c (Abilities)',
    'CR 405.1 (Stack)',
    'CR 701.6a (Counter)',
    'CR 115.1 (Targets)',
  ],
  examples: [
    'target activated or triggered ability',
    // Nimble Obstructionist (CR 109.4, 113.3b): an ability on the stack is controlled by the player who put it there.
    "target activated or triggered ability you don't control",
    'target activated or triggered ability an opponent controls',
    // Tishana's Tidebinder (CR 115.6): no target is a legal choice.
    'up to one target activated or triggered ability',
  ],
  rejects: [
    'target activated or triggered ability you control',
    'target activated or triggered abilities',
    'target ability',
    'target triggered ability',
    'target activated ability',
    'target triggered or activated ability',
    'target spell or ability',
    'target activated or triggered',
    'activated or triggered ability',
  ],
  parse: node<Bare, IrNoun>(
    ID,
    map(
      sequence(
        optional(literal('up to one '), null),
        literal('target activated or triggered ability'),
        optional(
          pattern(/ (?:you don['’]t control|an opponent controls)(?![\p{L}\p{N}'’])/iu),
          null,
        ),
      ),
      ([upTo, head, tail]): Bare => ({
        kind: 'noun',
        det: 'target',
        filter: {
          zone: 'stack',
          stackKind: 'ability',
          ...(tail === null ? {} : { controller: 'opponent' as const }),
          raw: tail === null ? head : head + tail[0],
        },
        upTo: upTo !== null,
        plural: false,
        other: false,
      }),
    ),
    (b) => b,
  ),
});

const ACTIVATED_ID = 'noun.target-activated-ability';

/**
 * `noun.target-activated-ability`: "target activated ability" (Voidmage Husher; CR 113.3b, 602.1, 405.1, 701.6a: an activated ability is an object on the stack and may be countered; a mana
 * ability never uses the stack, CR 605.3b, so it is never a target). The engine's stack filter `stackKind: 'activatedAbility'`: not a triggered ability, not a spell. Not read: a plural,
 * a controller, "target ability", "or triggered ability" (`noun.target-activated-or-triggered-ability`).
 */
export const NOUN_TARGET_ACTIVATED_ABILITY = defineRule<IrNoun>({
  id: ACTIVATED_ID,
  family: 'noun',
  leading: ['target'],
  cites: [
    'CR 113.3b (Abilities)',
    'CR 602.1 (Activating Activated Abilities)',
    'CR 605.3b (Mana Abilities)',
    'CR 701.6a (Counter)',
    'CR 115.1 (Targets)',
  ],
  examples: ['target activated ability'],
  rejects: [
    'target activated abilities',
    'target activated or triggered ability',
    'target activated ability you control',
    'target ability',
    'activated ability',
  ],
  parse: node<Bare, IrNoun>(
    ACTIVATED_ID,
    map(
      pattern(/target activated ability(?![\p{L}\p{N}'’]| or | you | an opponent )/iu),
      (m): Bare => ({
        kind: 'noun',
        det: 'target',
        filter: { zone: 'stack', stackKind: 'activatedAbility', raw: m[0] },
        upTo: false,
        plural: false,
        other: false,
      }),
    ),
    (b) => b,
  ),
});

const SPELL_OR_ABILITY_ID = 'noun.target-spell-activated-or-triggered-ability';

/**
 * `noun.target-spell-activated-or-triggered-ability`: "target spell, activated ability, or triggered ability" (issue 105, Disallow; CR 113.3b, 113.3c, 405.1, 701.6a: a spell and an activated
 * or triggered ability are the objects on the stack, and each may be countered). The engine's stack filter with no kind: any spell or ability on the stack (a mana ability never uses it, CR 605.3b).
 * Not read: a plural, the other order, "target spell or ability", a list that leaves one of the three out or adds a fourth.
 */
export const NOUN_TARGET_SPELL_ACTIVATED_OR_TRIGGERED_ABILITY = defineRule<IrNoun>({
  id: SPELL_OR_ABILITY_ID,
  family: 'noun',
  leading: ['target'],
  cites: [
    'CR 113.3b (Abilities)',
    'CR 113.3c (Abilities)',
    'CR 405.1 (Stack)',
    'CR 701.6a (Counter)',
    'CR 115.1 (Targets)',
  ],
  examples: ['target spell, activated ability, or triggered ability'],
  rejects: [
    'target spells, activated abilities, or triggered abilities',
    'target spell or ability',
    'target spell, triggered ability, or activated ability',
    'target spell, activated ability, or triggered',
    'target spell, activated ability and triggered ability',
    'target spell, activated ability, or triggered ability on the stack',
    'spell, activated ability, or triggered ability',
    'target spell, activated ability, triggered ability, or loyalty ability',
  ],
  parse: node<Bare, IrNoun>(
    SPELL_OR_ABILITY_ID,
    map(
      pattern(/target spell, activated ability, or triggered ability(?![\p{L}\p{N}])/u),
      (m): Bare => ({
        kind: 'noun',
        det: 'target',
        filter: { zone: 'stack', raw: m[0] },
        upTo: false,
        plural: false,
        other: false,
      }),
    ),
    (b) => b,
  ),
});

const INSTANT_SORCERY_OR_ABILITY_ID = 'noun.target-instant-sorcery-spell-or-ability';

/**
 * `noun.target-instant-sorcery-spell-or-ability`: "target instant spell, sorcery spell, activated ability, or triggered ability" (Sister of Silence; CR 113.3b, 113.3c, 405.1, 701.6a:
 * an instant spell, a sorcery spell and an activated or triggered ability are objects on the stack, and each may be countered). One target on the stack, a choice (`anyOf`) of an instant
 * spell, a sorcery spell and an ability (a mana ability never uses the stack, CR 605.3b). Not read: a plural, another order, one of the four left out, "or" for "and", another spell type.
 */
export const NOUN_TARGET_INSTANT_SORCERY_SPELL_OR_ABILITY = defineRule<IrNoun>({
  id: INSTANT_SORCERY_OR_ABILITY_ID,
  family: 'noun',
  leading: ['target'],
  cites: [
    'CR 113.3b (Abilities)',
    'CR 113.3c (Abilities)',
    'CR 405.1 (Stack)',
    'CR 701.6a (Counter)',
    'CR 115.1 (Targets)',
  ],
  examples: [
    'target instant spell, sorcery spell, activated ability, or triggered ability',
    'target instant spell, sorcery spell, or triggered ability',
  ],
  rejects: [
    'target instant spells, sorcery spells, activated abilities, or triggered abilities',
    'target instant or sorcery spell, activated ability, or triggered ability',
    'target sorcery spell, instant spell, activated ability, or triggered ability',
    'target instant spell, sorcery spell, or activated ability',
    'target instant spell, sorcery spell, activated ability, or triggered',
    'target instant spell, sorcery spell, activated ability and triggered ability',
    'target creature spell, sorcery spell, activated ability, or triggered ability',
    'instant spell, sorcery spell, activated ability, or triggered ability',
  ],
  parse: node<Bare, IrNoun>(
    INSTANT_SORCERY_OR_ABILITY_ID,
    map(
      pattern(
        /target instant spell, sorcery spell, (?:activated ability, )?or triggered ability(?![\p{L}\p{N}])/u,
      ),
      (m): Bare => ({
        kind: 'noun',
        det: 'target',
        filter: {
          zone: 'stack',
          raw: m[0],
          anyOf: [
            { stackKind: 'spell', types: ['instant'], raw: 'instant spell' },
            { stackKind: 'spell', types: ['sorcery'], raw: 'sorcery spell' },
            // Spider-Sense names triggered abilities only; Sister of Silence, both kinds.
            m[0].includes('activated')
              ? { stackKind: 'ability', raw: 'activated ability, or triggered ability' }
              : { stackKind: 'triggeredAbility', raw: 'triggered ability' },
          ],
        },
        upTo: false,
        plural: false,
        other: false,
      }),
    ),
    (b) => b,
  ),
});

const FROM_SOURCE_ID = 'noun.target-ability-from-source';

/**
 * `noun.target-ability-from-source`: "target activated or triggered ability from an artifact or enchantment source" (Green Slime; CR 113.7a, 113.3b, 109.1, 701.6a): an ability on the stack
 * whose source is a permanent of one of the card types named. The engine's `abilitySource` of the stack filter of `noun.target-activated-or-triggered-ability`. One or two types joined with
 * "or". Not read: a plural, another order, "controlled by", a source that is not a card type, three types, "and".
 */
export const NOUN_TARGET_ABILITY_FROM_SOURCE = defineRule<IrNoun>({
  id: FROM_SOURCE_ID,
  family: 'noun',
  leading: ['target'],
  cites: [
    'CR 113.7a (Abilities)',
    'CR 113.3b (Abilities)',
    'CR 113.3c (Abilities)',
    'CR 701.6a (Counter)',
    'CR 115.1 (Targets)',
  ],
  examples: [
    'target activated or triggered ability from an artifact or enchantment source',
    'target activated or triggered ability from a creature source',
  ],
  rejects: [
    'target activated or triggered abilities from an artifact source',
    'target activated or triggered ability from an artifact',
    'target activated or triggered ability from an artifact, creature, or land source',
    'target activated or triggered ability from an artifact and enchantment source',
    'target activated or triggered ability from a Goblin source',
    'target activated or triggered ability from an instant source',
    'target activated or triggered ability from source',
    'target activated or triggered ability you control',
  ],
  parse: node<Bare, IrNoun>(
    FROM_SOURCE_ID,
    map(
      pattern(
        /target activated or triggered ability from an? (artifact|creature|enchantment|land|planeswalker)(?: or (artifact|creature|enchantment|land|planeswalker))? source(?![\p{L}\p{N}])/iu,
      ),
      (m): Bare => {
        const types = [m[1], m[2]]
          .filter((t): t is string => t !== undefined)
          .map((t) => t.toLowerCase());
        const source: IrFilter = {
          raw: types.join(' or '),
          ...(types.length === 1
            ? { types }
            : { anyOf: types.map((t): IrFilter => ({ types: [t], raw: t })) }),
        };
        return {
          kind: 'noun',
          det: 'target',
          filter: { zone: 'stack', stackKind: 'ability', abilitySource: source, raw: m[0] },
          upTo: false,
          plural: false,
          other: false,
        };
      },
    ),
    (b) => b,
  ),
});

const ALL_OTHER_SPELLS_ID = 'noun.all-other-spells';

/**
 * `noun.all-other-spells`: "all other spells" (Summary Dismissal; CR 405.1, 608.2b: every spell on the stack but the one that is resolving, whoever controls it). The engine's `each` selector of the
 * stack filter `stackKind: 'spell'`, with `other` (not the source). Not read: "all spells" (it would include the spell itself), "all other spell", a controller, a spell type.
 */
export const NOUN_ALL_OTHER_SPELLS = defineRule<IrNoun>({
  id: ALL_OTHER_SPELLS_ID,
  family: 'noun',
  leading: ['all'],
  cites: ['CR 405.1 (Stack)', 'CR 608.2b (Resolving Spells and Abilities)'],
  examples: ['all other spells'],
  rejects: [
    'all spells',
    'all other spell',
    'all other spells you control',
    'all other creature spells',
    'each other spell',
    'all other',
  ],
  parse: node<Bare, IrNoun>(
    ALL_OTHER_SPELLS_ID,
    map(
      pattern(/all other spells(?![\p{L}\p{N}])/iu),
      (m): Bare => ({
        kind: 'noun',
        det: 'each',
        filter: { zone: 'stack', stackKind: 'spell', raw: m[0] },
        upTo: false,
        plural: true,
        other: true,
      }),
    ),
    (b) => b,
  ),
});

const ALL_ABILITIES_ID = 'noun.all-abilities';

/**
 * `noun.all-abilities`: "all abilities" said of the stack (Summary Dismissal; CR 113.3b, 113.3c, 405.1, 701.6a: the activated and triggered abilities on the stack are the objects that may be
 * countered; static abilities are not on the stack). The engine's `each` selector of the stack filter `stackKind: 'ability'`. Read only as the object of a "counter". Issue 202 (Kadena's Silencer):
 * "all abilities your opponents control" adds the filter's `controller: 'opponent'`: every player but the controller of the effect, not one fixed seat. Mana abilities never use the stack
 * (CR 605.3b), so none is ever counted. Not read: "all other abilities", "all triggered abilities", "all spells", "all abilities you control".
 */
export const NOUN_ALL_ABILITIES = defineRule<IrNoun>({
  id: ALL_ABILITIES_ID,
  family: 'noun',
  leading: ['all'],
  cites: [
    'CR 113.3b (Abilities)',
    'CR 113.3c (Abilities)',
    'CR 405.1 (Stack)',
    'CR 701.6a (Counter)',
  ],
  examples: ['all abilities', 'all abilities your opponents control'],
  rejects: [
    'all ability',
    'all other abilities',
    'all triggered abilities',
    'all spells',
    'all',
    'all abilities you control',
    'all abilities your opponent controls',
    'all abilities your opponents',
  ],
  parse: node<Bare, IrNoun>(
    ALL_ABILITIES_ID,
    map(
      pattern(/all abilities(?: (your opponents control))?(?![\p{L}\p{N}])/iu),
      (m): Bare => ({
        kind: 'noun',
        det: 'each',
        filter: {
          zone: 'stack',
          stackKind: 'ability',
          ...(m[1] === undefined ? {} : { controller: 'opponent' as const }),
          raw: m[0],
        },
        upTo: false,
        plural: true,
        other: false,
      }),
    ),
    (b) => b,
  ),
});

export const STACK_ABILITY_NOUN_RULES = [
  NOUN_ALL_OTHER_SPELLS,
  NOUN_ALL_ABILITIES,
  NOUN_TARGET_ABILITY_FROM_SOURCE,
  NOUN_TARGET_ACTIVATED_OR_TRIGGERED_ABILITY,
  NOUN_TARGET_ACTIVATED_ABILITY,
];

/** Before `noun.target-spell`, which would read the prefix "target spell" of the list and leave the rest. */
export const STACK_ABILITY_EARLY_NOUN_RULES = [
  NOUN_TARGET_SPELL_ACTIVATED_OR_TRIGGERED_ABILITY,
  NOUN_TARGET_INSTANT_SORCERY_SPELL_OR_ABILITY,
];
