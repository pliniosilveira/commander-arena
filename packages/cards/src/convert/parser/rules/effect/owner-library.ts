/**
 * Effect rule of the Multiverse Reforged deck (issue 81, Plan for All Outcomes): the owner of a permanent puts it on the top or the bottom of their library.
 */
import { choice, literal, map, pattern, sequence } from '../../combinators';
import type { IrAmount, IrNoun } from '../../ir/types';
import { defineRule, family } from '../registry';
import { type Clauses, single } from './operands';

const ID = 'effect.owner-puts-on-library';

/**
 * `effect.owner-puts-on-library`: "the owner of up to one other target nonland permanent puts it on their choice of the top or bottom of their library" (CR 108.3, 401.4: the owner of
 * the permanent, not its controller, chooses between the top and the bottom; CR 111.7: a token ceases to exist). The engine's `ownerPutsOnLibrary`. Not read: the controller, "you put it",
 * another place, "shuffles it into", a group.
 */
export const EFFECT_OWNER_PUTS_ON_LIBRARY = defineRule<Clauses>({
  id: ID,
  family: 'effect',
  leading: ['the'],
  cites: ['CR 108.3 (Objects)', 'CR 401.4 (Library)', 'CR 111.7 (Tokens)'],
  examples: [
    'the owner of target nonland permanent puts it into their library second from the top or on the bottom',
    'the owner of up to one other target nonland permanent puts it on their choice of the top or bottom of their library',
    'the owner of target creature puts it on their choice of the top or bottom of their library',
    'the owner of target spell, nonland permanent, or card in a graveyard puts it on their choice of the top or bottom of their library',
  ],
  rejects: [
    'the owner of target creature puts it on top of their library',
    'the owner of target creature puts it on the bottom of their library',
    'the controller of target creature puts it on their choice of the top or bottom of their library',
    'you put target creature on your choice of the top or bottom of your library',
    'the owner of target creature shuffles it into their library',
    'the owner of target creature puts it on their choice of the top or bottom of their library and draws a card',
    'the owner of each creature puts it on their choice of the top or bottom of their library',
    'the owner of target creature puts it into their library third from the top or on the bottom',
    'the owner of target creature puts it into their library second from the top',
  ],
  parse: single(
    ID,
    sequence(
      literal('the owner of '),
      // Endless Detour: "target spell, nonland permanent, or card in a graveyard".
      family<IrNoun>('noun', {
        only: ['noun.target-permanent', 'noun.target-spell-permanent-or-graveyard-card'],
      }),
      choice<number | null>(
        map(literal(' puts it on their choice of the top or bottom of their library'), () => null),
        // Temporal Cleansing (CR 401.7): the owner chooses second from the top or the bottom.
        map(literal(' puts it into their library second from the top or on the bottom'), () => 2),
      ),
    ),
    ([, objects, nth]) => ({
      verb: 'ownerPutsOnLibrary',
      args:
        nth === null
          ? { objects }
          : { objects, nth: { kind: 'number', value: nth, span: objects.span } },
    }),
  ),
});

const SHUFFLE_DRAW_ID = 'effect.owner-shuffles-draws';

/**
 * `effect.owner-shuffles-draws`: "the owner of target nonland permanent shuffles it into their library, then draws two cards" (Oblation; CR 108.3, 701.24, 121.1, 111.7: the owner of the
 * permanent, not its controller, shuffles it into their own library, which is shuffled even when it was a token and nothing went in, and then draws). The engine's `moveToZone` to the
 * library, `shuffle` and `draw` of the owner of the target. Not read: the controller, another place, no "then draws", a count that is not a number of cards, a group, text after it.
 */
export const EFFECT_OWNER_SHUFFLES_DRAWS = defineRule<Clauses>({
  id: SHUFFLE_DRAW_ID,
  family: 'effect',
  leading: ['the'],
  cites: [
    'CR 108.3 (Objects)',
    'CR 701.24 (Shuffle)',
    'CR 121.1 (Drawing a Card)',
    'CR 111.7 (Tokens)',
  ],
  examples: [
    'the owner of target nonland permanent shuffles it into their library, then draws two cards',
    'the owner of target creature shuffles it into their library, then draws a card',
  ],
  rejects: [
    'the owner of target creature shuffles it into their library',
    'the owner of target creature shuffles it into their library, then draws',
    'the owner of target creature puts it on their choice of the top or bottom of their library',
    'the controller of target creature shuffles it into their library, then draws two cards',
    'the owner of each creature shuffles it into their library, then draws two cards',
    'the owner of target creature shuffles it into their library, then draws two cards and loses 2 life',
    'the owner of target creature shuffles it into your library, then draws two cards',
  ],
  parse: single(
    SHUFFLE_DRAW_ID,
    sequence(
      literal('the owner of '),
      family<IrNoun>('noun', { only: ['noun.target-permanent'] }),
      literal(' shuffles it into their library, then draws '),
      family<IrAmount>('amount', { only: ['amount.number', 'amount.article'] }),
      pattern(/ cards?(?![\p{L}\p{N}])/iu),
    ),
    ([, objects, , amount]) => ({ verb: 'ownerShufflesDraws', args: { objects, amount } }),
  ),
});

const FOR_EACH_ID = 'effect.for-each-owner-puts-on-library';

/**
 * `effect.for-each-owner-puts-on-library`: "for each attacking creature, its owner puts it on their choice of the top or bottom of their library" (Aetherspouts; CR 108.3, 401.4, 111.7):
 * the owner of each creature of the group, not the controller of the spell, chooses top or bottom of their own library. The engine's `ownerPutsOnLibrary` over the group, which asks
 * the owners one creature after the other. Not read: the controller, "you put it", a target, one fixed place, "shuffles it into", text before or after it.
 */
export const EFFECT_FOR_EACH_OWNER_PUTS_ON_LIBRARY = defineRule<Clauses>({
  id: FOR_EACH_ID,
  family: 'effect',
  leading: ['for'],
  cites: ['CR 108.3 (Objects)', 'CR 401.4 (Library)', 'CR 111.7 (Tokens)'],
  examples: [
    'for each attacking creature, its owner puts it on their choice of the top or bottom of their library',
    'for each creature, its owner puts it on their choice of the top or bottom of their library',
  ],
  rejects: [
    'for each attacking creature, its controller puts it on their choice of the top or bottom of their library',
    'for each attacking creature, you put it on your choice of the top or bottom of your library',
    'for each attacking creature, its owner puts it on top of their library',
    'for each attacking creature, its owner shuffles it into their library',
    'for each attacking creature its owner puts it on their choice of the top or bottom of their library',
    'for each attacking creature, its owner puts it on their choice of the top or bottom of their library and draws a card',
    'for each target creature, its owner puts it on their choice of the top or bottom of their library',
  ],
  parse: single(
    FOR_EACH_ID,
    sequence(
      literal('for '),
      family<IrNoun>('noun', { only: ['noun.each-permanent'] }),
      literal(', its owner puts it on their choice of the top or bottom of their library'),
    ),
    ([, objects]) => ({ verb: 'ownerPutsOnLibrary', args: { objects } }),
  ),
});

const POSSESSIVE_ID = 'effect.targets-owner-puts-on-library';

/**
 * `effect.targets-owner-puts-on-library`: "target creature's owner puts it on their choice of the top or bottom of their library" (Run Behind, Trip Up, Lost in Space; CR 108.3, 401.4,
 * 111.7): the same instruction as "the owner of target creature puts it ...", said of the target first. The engine's `ownerPutsOnLibrary`. Not read: the controller, another place,
 * "shuffles it into", a group, text after it in the same sentence.
 */
export const EFFECT_TARGETS_OWNER_PUTS_ON_LIBRARY = defineRule<Clauses>({
  id: POSSESSIVE_ID,
  family: 'effect',
  leading: ['target'],
  cites: ['CR 108.3 (Objects)', 'CR 401.4 (Library)', 'CR 111.7 (Tokens)'],
  examples: [
    "target creature's owner puts it on their choice of the top or bottom of their library",
    'target creature’s owner puts it on their choice of the top or bottom of their library',
    "target nonland permanent's owner puts it on their choice of the top or bottom of their library",
    "target artifact or creature's owner puts it on their choice of the top or bottom of their library",
  ],
  rejects: [
    "target creature's controller puts it on their choice of the top or bottom of their library",
    "target creature's owner puts it on top of their library",
    "target creature's owner puts it on the bottom of their library",
    "target creature's owner shuffles it into their library",
    "target creature's owner puts it on their choice of the top or bottom of their library and draws a card",
    "each creature's owner puts it on their choice of the top or bottom of their library",
    "target creature's owner puts it on your choice of the top or bottom of their library",
  ],
  parse: single(
    POSSESSIVE_ID,
    sequence(
      family<IrNoun>('noun', { only: ['noun.target-permanent'] }),
      pattern(/['’]s owner puts it on their choice of the top or bottom of their library/iu),
    ),
    ([objects]) => ({ verb: 'ownerPutsOnLibrary', args: { objects } }),
  ),
});

/**
 * `effect.owners-put-linked-exile-on-bottom`: "the owner of each card exiled with ~ puts that card on the bottom of their library" (Trial of a Time Lord; CR 607.2a, 401.4, 108.3). The cards the
 * permanent exiled with its linked ability that are still in exile, each to the bottom of its owner's library. Not read: the top, a choice, another zone, a description of the cards.
 */
export const EFFECT_OWNERS_PUT_LINKED_EXILE_ON_BOTTOM = defineRule<Clauses>({
  id: 'effect.owners-put-linked-exile-on-bottom',
  family: 'effect',
  leading: ['the'],
  cites: ['CR 607.2a (Linked Abilities)', 'CR 401.4 (Library)', 'CR 108.3 (Owner)'],
  examples: ['the owner of each card exiled with ~ puts that card on the bottom of their library'],
  rejects: [
    'the owner of each card exiled with ~ puts that card on top of their library',
    'the owner of each card exiled with ~ puts that card into their hand',
    'the owner of each card exiled this way puts that card on the bottom of their library',
    'the controller of each card exiled with ~ puts that card on the bottom of their library',
  ],
  parse: single(
    'effect.owners-put-linked-exile-on-bottom',
    literal('the owner of each card exiled with ~ puts that card on the bottom of their library'),
    () => ({ verb: 'ownersPutLinkedExileOnBottom', args: {} }),
  ),
});

export const OWNER_LIBRARY_EFFECT_RULES = [
  EFFECT_OWNER_PUTS_ON_LIBRARY,
  EFFECT_OWNERS_PUT_LINKED_EXILE_ON_BOTTOM,
  EFFECT_TARGETS_OWNER_PUTS_ON_LIBRARY,
  EFFECT_FOR_EACH_OWNER_PUTS_ON_LIBRARY,
  EFFECT_OWNER_SHUFFLES_DRAWS,
];
