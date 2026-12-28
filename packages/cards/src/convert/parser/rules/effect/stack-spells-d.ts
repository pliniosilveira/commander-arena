/**
 * Effect rules of the Explorers of the Deep deck, group D (issue 136): "copy ~ twice. You may choose new targets for the copies." of the spell's own "When you cast this spell"
 * ability (Bygone Marvels) and "each player shuffles their hand and graveyard into their library, then draws seven cards" (Memory). The lowerings are in `lower/stack-spells-d.ts`.
 */
import { literal, pattern, sequence } from '../../combinators';
import { quantity } from '../amount/index';
import { BOUNDARY } from '../noun/phrases';
import { defineRule, quietly, spanned } from '../registry';
import { type Clauses, single } from './operands';

const COPY_ID = 'effect.copy-this-spell-twice';

/**
 * `effect.copy-this-spell-twice`: "copy ~ twice. You may choose new targets for the copies" (CR 707.10, 707.10c: the copies of the spell are put onto the stack under the control of the
 * player who copies it, which may choose new targets for each). The engine's `copySpell` of the spell of the "When you cast this spell" ability with `count` 2 and `newTargets` `may`;
 * the lowering refuses it anywhere else, where "~" is a card or a permanent, not a spell. Not read: another number, no sentence about the new targets, the singular "copy", "it", a
 * second instruction after it.
 */
export const EFFECT_COPY_THIS_SPELL_TWICE = defineRule<Clauses>({
  id: COPY_ID,
  family: 'effect',
  leading: ['copy'],
  cites: [
    'CR 707.10 (Copying Objects)',
    'CR 707.10c (Copying Objects)',
    'CR 603.2 (Handling Triggered Abilities)',
  ],
  examples: ['copy ~ twice. You may choose new targets for the copies'],
  rejects: [
    'copy ~ twice',
    'copy ~ twice. You may choose a new target for the copy',
    'copy ~ twice. You may choose new targets for the copies and draw a card',
    'copy ~ twice and you may choose new targets for the copies',
    'copy ~ once. You may choose new targets for the copy',
    'copy ~. You may choose new targets for the copy',
    'copy it twice. You may choose new targets for the copies',
    'copy that spell twice. You may choose new targets for the copies',
    'copy ~ twice. You may choose new targets for the copies. Draw a card',
  ],
  parse: single(
    COPY_ID,
    pattern(
      new RegExp(
        `copy ~ twice\\. you may choose new targets for the copies${BOUNDARY}(?!,| and\\b| then\\b)(?=\\.|$)`,
        'iu',
      ),
    ),
    () => ({ verb: 'copyThisSpellTwice', args: {} }),
  ),
});

const SHUFFLE_ID = 'effect.each-player-shuffles-hand-graveyard-draws';

/**
 * `effect.each-player-shuffles-hand-graveyard-draws`: "each player shuffles their hand and graveyard into their library, then draws seven cards" (Memory, CR 701.24, 402.1, 404.1, 121.1,
 * 101.4): every player puts the cards of their hand and graveyard into their library and shuffles it; then every player draws that many cards. Not read: a player but "each player", a
 * different order of the zones, "you", one card, no draw, a second instruction after it.
 */
export const EFFECT_EACH_PLAYER_SHUFFLES_HAND_GRAVEYARD_DRAWS = defineRule<Clauses>({
  id: SHUFFLE_ID,
  family: 'effect',
  leading: ['each'],
  cites: [
    'CR 701.24 (Shuffle)',
    'CR 402.1 (Hand)',
    'CR 404.1 (Graveyard)',
    'CR 121.1 (Drawing a Card)',
    'CR 101.4 (APNAP Order)',
  ],
  examples: [
    'each player shuffles their hand and graveyard into their library, then draws seven cards',
    'each player shuffles their hand and graveyard into their library, then draws 3 cards',
  ],
  rejects: [
    'each player shuffles their graveyard and hand into their library, then draws seven cards',
    'each player shuffles their hand into their library, then draws seven cards',
    'each opponent shuffles their hand and graveyard into their library, then draws seven cards',
    'target player shuffles their hand and graveyard into their library, then draws seven cards',
    'each player shuffles their hand and graveyard into their library',
    'each player shuffles their hand and graveyard into their library, then draws a card',
    'each player shuffles their hand and graveyard into their library, then draws seven cards and loses 1 life',
    'each player shuffles their hand and graveyard into their library, then discards a card',
  ],
  parse: single(
    SHUFFLE_ID,
    sequence(
      literal('each player shuffles their hand and graveyard into their library, then draws '),
      spanned(quantity),
      pattern(new RegExp(` cards${BOUNDARY}(?=\\.|$)`, 'iu')),
    ),
    ([, count]) => ({
      verb: 'eachPlayerShufflesHandGraveyardDraws',
      args: {
        count: { kind: 'number', value: count.value, span: count.span },
      },
    }),
  ),
});

const THAT_MANY_ID = 'effect.each-player-shuffles-hand-draws-that-many';

/**
 * `effect.each-player-shuffles-hand-draws-that-many`: "each player shuffles the cards from their hand into their library, then draws that many cards" (Winds of Change; CR 701.24,
 * 402.1, 121.1, 608.2c): every player puts the cards of their hand into their library and shuffles it; then each draws as many cards as they shuffled away. Not read: another group
 * of players, the graveyard, a fixed number of cards, "minus one", a second instruction after it.
 */
export const EFFECT_EACH_PLAYER_SHUFFLES_HAND_DRAWS_THAT_MANY = defineRule<Clauses>({
  id: THAT_MANY_ID,
  family: 'effect',
  leading: ['each'],
  cites: [
    'CR 701.24 (Shuffle)',
    'CR 402.1 (Hand)',
    'CR 121.1 (Drawing a Card)',
    'CR 608.2c (Resolving Spells and Abilities)',
  ],
  examples: [
    'each player shuffles the cards from their hand into their library, then draws that many cards',
    'each player shuffles their hand into their library, then draws that many cards',
  ],
  rejects: [
    'each player shuffles their hand and graveyard into their library, then draws that many cards',
    'each opponent shuffles the cards from their hand into their library, then draws that many cards',
    'each player shuffles the cards from their hand into their library, then draws that many cards minus one',
    'each player shuffles the cards from their hand into their library',
    'each player shuffles the cards from their graveyard into their library, then draws that many cards',
    'each player shuffles the cards from their hand into their library, then draws seven cards',
    'each player shuffles the cards from their hand into their library, then draws that many cards and loses 1 life',
  ],
  parse: single(
    THAT_MANY_ID,
    pattern(
      new RegExp(
        `each player shuffles (?:the cards from )?their hand into their library, then draws that many cards${BOUNDARY}(?!,| and\\b| minus\\b| plus\\b)(?=\\.|$)`,
        'iu',
      ),
    ),
    () => ({ verb: 'eachPlayerShufflesHandDrawsThatMany', args: {} }),
  ),
});

const MAY_SHUFFLE_ID = 'effect.each-player-may-shuffle-hand-graveyard-draws';

/**
 * `effect.each-player-may-shuffle-hand-graveyard-draws`: "each player may shuffle their hand and graveyard into their library. Each player who does draws seven cards" (Step Between Worlds;
 * CR 101.4: every player answers in turn order, knowing the earlier answers, before anything is done; CR 608.2d; CR 701.24, 402.1, 404.1, 121.1). The two sentences are one instruction
 * (`segment-peace-offering.ts`). The engine's `playersMay` of every player, then a `draw` of the players who accepted (`actedThisWay` `accepted`). Not read: another group of players, a
 * different order of the zones, one card, a second sentence that does something else, an instruction after it.
 */
export const EFFECT_EACH_PLAYER_MAY_SHUFFLE_HAND_GRAVEYARD_DRAWS = defineRule<Clauses>({
  id: MAY_SHUFFLE_ID,
  family: 'effect',
  leading: ['each'],
  cites: [
    'CR 101.4 (APNAP Order)',
    'CR 608.2d (Resolving Spells and Abilities)',
    'CR 701.24 (Shuffle)',
    'CR 121.1 (Drawing a Card)',
  ],
  examples: [
    'each player may shuffle their hand and graveyard into their library. Each player who does draws seven cards',
    'each player may shuffle their hand and graveyard into their library. each player who does draws 3 cards',
  ],
  rejects: [
    'each player may shuffle their hand and graveyard into their library',
    'each opponent may shuffle their hand and graveyard into their library. Each opponent who does draws seven cards',
    'each player may shuffle their graveyard and hand into their library. Each player who does draws seven cards',
    'each player may shuffle their hand into their library. Each player who does draws seven cards',
    'each player may shuffle their hand and graveyard into their library. Each player who does draws a card',
    'each player may shuffle their hand and graveyard into their library. Each player draws seven cards',
    'each player may shuffle their hand and graveyard into their library. Each player who does draws seven cards and loses 1 life',
  ],
  parse: single(
    MAY_SHUFFLE_ID,
    sequence(
      pattern(
        /each player may shuffle their hand and graveyard into their library\.\s+each player who does draws /iu,
      ),
      spanned(quantity),
      pattern(new RegExp(` cards${BOUNDARY}(?=\\.|$)`, 'iu')),
    ),
    ([, count]) => ({
      verb: 'eachPlayerMayShuffleHandGraveyardDraws',
      args: {
        count: { kind: 'number', value: count.value, span: count.span },
      },
    }),
  ),
});

const GRAVEYARDS_ID = 'effect.each-player-shuffles-graveyard-into-library';

/**
 * `effect.each-player-shuffles-graveyard-into-library`: "each player shuffles their graveyard into their library" (Struggle // Survive; CR 701.24, 404.1, 101.4): every player in turn
 * order puts the cards of their graveyard into their library and shuffles it. Not read: a player but "each player", another zone, "you", a draw or any second instruction after it.
 */
export const EFFECT_EACH_PLAYER_SHUFFLES_GRAVEYARD_INTO_LIBRARY = defineRule<Clauses>({
  id: GRAVEYARDS_ID,
  family: 'effect',
  leading: ['each'],
  cites: ['CR 701.24 (Shuffle)', 'CR 404.1 (Graveyard)', 'CR 101.4 (APNAP Order)'],
  examples: ['each player shuffles their graveyard into their library'],
  rejects: [
    'each player shuffles their hand into their library',
    'each player shuffles their hand and graveyard into their library',
    'each opponent shuffles their graveyard into their library',
    'target player shuffles their graveyard into their library',
    'each player shuffles their graveyard into their library, then draws a card',
    'each player shuffles their graveyard into their library and loses 1 life',
    'each player shuffles their graveyard into their library, then discards a card',
  ],
  parse: single(
    GRAVEYARDS_ID,
    pattern(
      /each player shuffles their graveyard into their library(?![\p{L}\p{N}])(?!\s+and\b|,)/iu,
    ),
    () => ({ verb: 'eachPlayerShufflesGraveyardIntoLibrary', args: {} }),
  ),
});

export const STACK_SPELLS_D_EFFECT_RULES = [
  quietly(EFFECT_COPY_THIS_SPELL_TWICE),
  quietly(EFFECT_EACH_PLAYER_SHUFFLES_HAND_GRAVEYARD_DRAWS),
  quietly(EFFECT_EACH_PLAYER_MAY_SHUFFLE_HAND_GRAVEYARD_DRAWS),
  quietly(EFFECT_EACH_PLAYER_SHUFFLES_HAND_DRAWS_THAT_MANY),
  quietly(EFFECT_EACH_PLAYER_SHUFFLES_GRAVEYARD_INTO_LIBRARY),
];
