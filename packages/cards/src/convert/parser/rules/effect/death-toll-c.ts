/**
 * Effect rules of the Death Toll deck, group C (Mulch, Wrenn and Seven, Professor Onyx, Ob Nixilis Reignited, Grist the Hunger Tide): reveal the top cards and put the lands into the
 * hand, look and put one into the hand and the rest into the graveyard.
 */
import {
  choice,
  fail,
  literal,
  map,
  optional,
  type Parser,
  pattern,
  satisfy,
  sequence,
} from '../../combinators';
import type { IrArg, IrClause, IrNoun } from '../../ir/types';
import { BOUNDARY } from '../noun/phrases';
import { SUBTYPE_WORD_NUMBERED } from '../noun/subtypes';
import { defineRule, family, spanned } from '../registry';
import { type Clauses, single } from './operands';
import { EMBLEM_ABILITY } from './planeswalker';
import { KIND, kindOfCards, nonlandPermanentCards, subtypeOfCards } from './reveal-x-cards';

/** A number of cards: digits or a word from one to ten (X is not read). */
const NUMBER = family<IrArg>('amount', { only: ['amount.number'] });

/**
 * `effect.reveal-put-all-hand`: "reveal the top four cards of your library. Put all land cards revealed this way into your hand and the rest into your graveyard" (Mulch; CR 701.20a
 * Reveal: every one of the cards is shown, 608.2c: the cards of the kind all go, no choice). The engine's `lookAtTop` of a reveal with `take.all` into the hand, the rest into the
 * graveyard. Two sentences that `splitSentences` keeps together. Not read: a count of fewer than two cards or X, another library, "from among them" (the Animist's Awakening wording is
 * `effect.reveal-put-all`), another place for either group, a kind the rule does not list.
 */
export const EFFECT_REVEAL_PUT_ALL_HAND = defineRule<Clauses>({
  id: 'effect.reveal-put-all-hand',
  family: 'effect',
  leading: ['reveal'],
  cites: [
    'CR 701.20a (Reveal)',
    'CR 608.2c (Resolving Spells and Abilities)',
    'CR 404.1 (Graveyard)',
  ],
  examples: [
    'Reveal the top four cards of your library. Put all land cards revealed this way into your hand and the rest into your graveyard',
    'reveal the top five cards of your library. put all creature cards revealed this way into your hand and the rest into your graveyard',
    // Ajani Unyielding (CR 110.1, 205.2a): the cards of a permanent type that are no land.
    'Reveal the top three cards of your library. Put all nonland permanent cards revealed this way into your hand and the rest on the bottom of your library in any order',
    // Sylvan Messenger (CR 701.20a, 401.4): a creature type, and the rest on the bottom in the order the player chooses.
    'Reveal the top four cards of your library. Put all Elf cards revealed this way into your hand and the rest on the bottom of your library in any order',
    'reveal the top four cards of your library. put all land cards revealed this way into your hand and the rest on the bottom of your library in any order',
  ],
  rejects: [
    'reveal the top four cards of your library',
    'reveal the top four cards of your library. put all land cards revealed this way into your hand',
    'reveal the top four cards of your library. put all land cards revealed this way onto the battlefield and the rest into your graveyard',
    'reveal the top four cards of your library. put all land cards revealed this way into your hand and the rest on the bottom of your library in a random order',
    'reveal the top four cards of your library. put all land cards from among them into your hand and the rest into your graveyard',
    'reveal the top four cards of your library. put a land card revealed this way into your hand and the rest into your graveyard',
    'reveal the top one card of your library. put all land cards revealed this way into your hand and the rest into your graveyard',
    'reveal the top x cards of your library. put all land cards revealed this way into your hand and the rest into your graveyard',
    'reveal the top four cards of target player’s library. put all land cards revealed this way into your hand and the rest into your graveyard',
    'reveal the top four cards of your library. put all instant cards revealed this way into your hand and the rest into your graveyard',
    'reveal the top four cards of your library. put all nonland cards revealed this way into your hand and the rest into your graveyard',
    'reveal the top four cards of your library. put all permanent cards revealed this way into your hand and the rest into your graveyard',
    'reveal the top four cards of your library. put all instant cards revealed this way into your hand and the rest on the bottom of your library in any order',
    'reveal the top four cards of your library. put all elf cards revealed this way into your hand and the rest on the bottom of your library in any order',
    'reveal the top four cards of your library. put all Elf cards revealed this way into your hand and the rest on top of your library in any order',
    'reveal the top four cards of your library. put all Elf cards revealed this way into your hand and the rest on the bottom of your library in a random order',
  ],
  parse: single(
    'effect.reveal-put-all-hand',
    sequence(
      literal('reveal the top '),
      satisfy(NUMBER, (a) => a.kind === 'number' && a.value >= 2),
      literal(' cards of your library. put all '),
      choice(
        // Ajani Unyielding (CR 110.1, 205.2a): "nonland permanent cards", the cards of the permanent types that are no land.
        map(spanned(literal('nonland permanent')), (kind) =>
          nonlandPermanentCards('effect.reveal-put-all-hand', kind.span),
        ),
        map(spanned(pattern(new RegExp(`${KIND}(?= cards revealed this way)`, 'u'))), (kind) =>
          kindOfCards('effect.reveal-put-all-hand', kind.value[1] ?? '', kind.span),
        ),
        // Sylvan Messenger (CR 205.3): "Elf cards", a subtype.
        map(spanned(satisfy(SUBTYPE_WORD_NUMBERED, (w) => w.plural !== true)), (word) =>
          subtypeOfCards('effect.reveal-put-all-hand', word.value.subtype, word.span),
        ),
      ),
      literal(' cards revealed this way into your hand and the rest '),
      choice(
        map(literal('into your graveyard'), () => false),
        // CR 401.4: "on the bottom of your library in any order": the controller chooses the order.
        map(literal('on the bottom of your library in any order'), () => true),
      ),
    ),
    ([, count, , card, , bottom]) => ({
      verb: 'revealPutAllHand',
      args: {
        count,
        card,
        ...(bottom
          ? {
              bottomAnyOrder: {
                kind: 'flag' as const,
                value: true,
                span: card.span,
                rule: 'effect.reveal-put-all-hand',
              },
            }
          : {}),
      },
    }),
  ),
});

/**
 * `effect.look-take-one-graveyard`: "look at the top three cards of your library. Put one of them into your hand and the rest into your graveyard" (Professor Onyx; CR 401.2
 * Library, 701.20a Reveal: nothing says reveal, so the card taken stays hidden). Two sentences that `splitSentences` keeps together. The engine's `lookAtTop`: exactly one card of any
 * kind into the hand, the rest into the graveyard. Not read: a count under two or X, another library, another number taken, another place for either group.
 */
export const EFFECT_LOOK_TAKE_ONE_GRAVEYARD = defineRule<Clauses>({
  id: 'effect.look-take-one-graveyard',
  family: 'effect',
  leading: ['look'],
  cites: ['CR 401.2 (Library)', 'CR 701.20a (Reveal)', 'CR 404.1 (Graveyard)'],
  examples: [
    'Look at the top three cards of your library. Put one of them into your hand and the rest into your graveyard',
    'look at the top five cards of your library. put one of them into your hand and the rest into your graveyard',
    // Nymris, Oona's Trickster (issue 138): two cards, one taken and "the other" into the graveyard.
    'look at the top two cards of your library. put one of those cards into your hand and the other into your graveyard',
    // Maestros Charm (CR 401.2, 701.20a): "those cards" and "the rest".
    'look at the top five cards of your library. put one of those cards into your hand and the rest into your graveyard',
    // Commune with Evil, Rakshasa's Bargain, Dark Bargain: more than one card taken, and "the other" when one is left.
    'look at the top four cards of your library. put two of them into your hand and the rest into your graveyard',
    'look at the top three cards of your library. put two of those cards into your hand and the other into your graveyard',
    'look at the top two cards of your library. put one of them into your hand and the other into your graveyard',
  ],
  rejects: [
    'look at the top three cards of your library. put one of them into your hand',
    'look at the top three cards of your library. put one of them into your hand and the rest on the bottom of your library in any order',
    'look at the top three cards of your library. put one of them into your hand and the rest into exile',
    'look at the top one card of your library. put one of them into your hand and the rest into your graveyard',
    'look at the top x cards of your library. put one of them into your hand and the rest into your graveyard',
    // the number taken must be smaller than the number looked at
    'look at the top three cards of your library. put three of them into your hand and the rest into your graveyard',
    'look at the top two cards of your library. put three of them into your hand and the rest into your graveyard',
    'look at the top three cards of your library. put zero of them into your hand and the rest into your graveyard',
    // "the other" says one card is left
    'look at the top three cards of your library. put one of those cards into your hand and the other into your graveyard',
    'look at the top five cards of your library. put two of them into your hand and the other into your graveyard',
    'look at the top three cards of target player’s library. put one of them into your hand and the rest into your graveyard',
    'look at the top three cards of your library. put one of them into your hand and the rest into your graveyards',
  ],
  parse: single(
    'effect.look-take-one-graveyard',
    satisfy(
      sequence(
        literal('look at the top '),
        satisfy(NUMBER, (a) => a.kind === 'number' && a.value >= 2),
        literal(' cards of your library. put '),
        satisfy(NUMBER, (a) => a.kind === 'number' && a.value >= 1),
        pattern(
          /\s+of\s+(?:them|those cards)\s+into your hand and the (rest|other) into your graveyard(?![\p{L}\p{N}])/iu,
        ),
      ),
      ([, count, , taken, tail]) => {
        if (count.kind !== 'number' || taken.kind !== 'number' || taken.value >= count.value) {
          return false;
        }
        // "the other" says one card is left (Nymris, Oona's Trickster).
        return (tail[1] ?? '').toLowerCase() === 'rest' || count.value - taken.value === 1;
      },
    ),
    ([, count, , taken]) => ({ verb: 'lookTakeOneGraveyard', args: { count, taken } }),
  ),
});

/**
 * `effect.reveal-take-one-graveyard`: "reveal the top two cards of your library. Put one of them into your hand and the other into your graveyard" (Chrome Courier; CR 701.20a Reveal:
 * both cards are shown, 608.2c: one card goes to the hand, the other to the graveyard). Two sentences that `splitSentences` keeps together (the first may follow the comma of a
 * trigger). The engine's `lookAtTop` of a reveal: exactly one card of any kind into the hand, the other into the graveyard. "The other" says two cards: only a count of two reads it.
 * Not read: another count, another library, another number taken, another place for either card, "you may".
 */
export const EFFECT_REVEAL_TAKE_ONE_GRAVEYARD = defineRule<Clauses>({
  id: 'effect.reveal-take-one-graveyard',
  family: 'effect',
  leading: ['reveal'],
  cites: [
    'CR 701.20a (Reveal)',
    'CR 608.2c (Resolving Spells and Abilities)',
    'CR 404.1 (Graveyard)',
  ],
  examples: [
    'reveal the top two cards of your library. put one of them into your hand and the other into your graveyard',
    'Reveal the top two cards of your library. Put one of them into your hand and the other into your graveyard',
  ],
  rejects: [
    'reveal the top two cards of your library',
    'reveal the top three cards of your library. put one of them into your hand and the other into your graveyard',
    'reveal the top two cards of your library. put one of them into your hand and the rest into your graveyard',
    'reveal the top two cards of your library. put one of them into your hand and the other on the bottom of your library',
    'reveal the top two cards of your library. put one of them into your graveyard and the other into your hand',
    'reveal the top two cards of your library. put both of them into your hand',
    'reveal the top two cards of target player’s library. put one of them into your hand and the other into your graveyard',
    'reveal the top two cards of your library. you may put one of them into your hand and the other into your graveyard',
    'reveal the top x cards of your library. put one of them into your hand and the other into your graveyard',
  ],
  parse: single(
    'effect.reveal-take-one-graveyard',
    literal(
      'reveal the top two cards of your library. put one of them into your hand and the other into your graveyard',
    ),
    () => ({ verb: 'revealTakeOneGraveyard', args: {} }),
  ),
});

/**
 * `effect.repeat-process-times`: "repeat this process six more times" (Professor Onyx; CR 608.2c: the instructions of the ability before it are carried out again, that many more times).
 * A whole number of two to ten and the words "more times"; "once" is `effect.repeat-process`. What the process is, the lowering decides (the one step before it).
 */
export const EFFECT_REPEAT_PROCESS_TIMES = defineRule<Clauses>({
  id: 'effect.repeat-process-times',
  family: 'effect',
  leading: ['repeat'],
  cites: ['CR 608.2c (Resolving Spells and Abilities)'],
  examples: ['repeat this process six more times', 'Repeat this process two more times'],
  rejects: [
    'repeat this process more times',
    'repeat this process six times',
    'repeat this process six more time',
    'repeat this process one more times',
    'repeat this process x more times',
    'repeat this process once more',
    'repeat this process six more times and draw a card',
    'repeat the process six more times',
    'repeat this six more times',
  ],
  parse: single(
    'effect.repeat-process-times',
    sequence(
      literal('repeat this process '),
      satisfy(NUMBER, (a) => a.kind === 'number' && a.value >= 2),
      literal(' more times'),
    ),
    ([, times]) => ({ verb: 'repeatProcess', args: { times } }),
  ),
});

/**
 * `effect.repeat-process-again`: "repeat this process" with nothing after it (Grist, the Hunger Tide: "If an Insect card was milled this way, put a loyalty counter on ~ and repeat this
 * process"; CR 608.2c): the instructions of the ability before it are carried out again, as long as the test of the sentence holds. The lowering reads the test and the instructions, and
 * refuses the sentence with no test (that would never stop). Not read: "repeat this process once" and "N more times" (`effect.repeat-process`, `effect.repeat-process-times`),
 * "repeat this process for each", "repeat this process twice".
 */
export const EFFECT_REPEAT_PROCESS_AGAIN = defineRule<Clauses>({
  id: 'effect.repeat-process-again',
  family: 'effect',
  leading: ['repeat'],
  cites: ['CR 608.2c (Resolving Spells and Abilities)'],
  examples: ['repeat this process', 'Repeat this process'],
  rejects: [
    'repeat this process once',
    'repeat this process twice',
    'repeat this process six more times',
    'repeat this process for each creature',
    'repeat this process again',
    'repeat the process',
    'repeat this',
    'repeats this process',
  ],
  parse: single('effect.repeat-process-again', pattern(/repeat this process(?=\.|$)/iu), () => ({
    verb: 'repeatProcessAgain',
    args: {},
  })),
});

/** A player a spell or ability targets: "target opponent", "target player" (the chosen player gets the emblem). */
const TARGET_PLAYER: Parser<IrNoun> = satisfy(
  family<IrNoun>('noun', { only: ['noun.player'] }),
  (noun) => noun.det === 'target' && noun.filter.player !== undefined,
);

/**
 * `effect.player-gets-emblem`: `Target opponent gets an emblem with "Whenever a player draws a card, you lose 2 life."` (Ob Nixilis Reignited; CR 114.1, 114.2: the player gets an object
 * in the command zone, CR 114.3: with the abilities in the quotes and nothing else; the player owns and controls it, so "you" in the quotes is them). A chosen player, "target player" or
 * "target opponent", and one quoted ability as `effect.get-emblem` reads it. Not read: "you get" (`effect.get-emblem`), "each opponent gets", "target player gets two emblems", an emblem with
 * no quote.
 */
export const EFFECT_PLAYER_GETS_EMBLEM = defineRule<Clauses>({
  id: 'effect.player-gets-emblem',
  family: 'effect',
  leading: ['target'],
  cites: ['CR 114.1 (Emblems)', 'CR 114.2 (Emblems)', 'CR 114.3 (Emblems)', 'CR 114.4 (Emblems)'],
  examples: [
    'target opponent gets an emblem with "Whenever a player draws a card, you lose 2 life."',
    'Target player gets an emblem with "Creatures you control get +1/+1."',
  ],
  rejects: [
    'target opponent gets an emblem',
    'target opponent gets an emblem with',
    'target opponent gets an emblem with Creatures you control get +1/+1.',
    'target opponent gets two emblems with "Creatures you control get +1/+1."',
    'each opponent gets an emblem with "Creatures you control get +1/+1."',
    'you get an emblem with "Creatures you control get +1/+1."',
    'target creature gets an emblem with "Creatures you control get +1/+1."',
    'target opponent gets an emblem with "Draw a card."',
  ],
  parse: single(
    'effect.player-gets-emblem',
    sequence(TARGET_PLAYER, literal(' gets an emblem with '), EMBLEM_ABILITY),
    ([who, , quoted]) => ({ verb: 'getEmblem', args: { emblem: quoted, who } }),
  ),
});

/** "each opponent": every opponent of the controller gets the emblem (CR 114.1), one each. */
const EACH_OPPONENT: Parser<IrNoun> = satisfy(
  family<IrNoun>('noun', { only: ['noun.player'] }),
  (noun) => noun.det === 'eachOpponent' && !noun.other,
);

/**
 * `effect.each-opponent-gets-emblem`: `Each opponent gets an emblem with "At the beginning of your upkeep, this emblem deals 1 damage to you."` (Chandra, Awakened Inferno; CR 114.1,
 * 114.2, 114.3: each player the words name gets an emblem of their own, which they own and control, so "you" in the quotes is that player). The engine's `createEmblem` for the players
 * `eachOpponent` names. Not read: "target opponent gets" (`effect.player-gets-emblem`), "each player gets", "each opponent gets two emblems", an emblem with no quote.
 */
export const EFFECT_EACH_OPPONENT_GETS_EMBLEM = defineRule<Clauses>({
  id: 'effect.each-opponent-gets-emblem',
  family: 'effect',
  leading: ['each'],
  cites: ['CR 114.1 (Emblems)', 'CR 114.2 (Emblems)', 'CR 114.3 (Emblems)', 'CR 114.4 (Emblems)'],
  examples: [
    'each opponent gets an emblem with "Creatures you control get +1/+1."',
    'Each opponent gets an emblem with "Whenever a player draws a card, you lose 2 life."',
  ],
  rejects: [
    'each opponent gets an emblem',
    'each opponent gets an emblem with',
    'each opponent gets an emblem with Creatures you control get +1/+1.',
    'each opponent gets two emblems with "Creatures you control get +1/+1."',
    'each player gets an emblem with "Creatures you control get +1/+1."',
    'target opponent gets an emblem with "Creatures you control get +1/+1."',
    'each opponent gets an emblem with "Draw a card."',
  ],
  parse: single(
    'effect.each-opponent-gets-emblem',
    sequence(EACH_OPPONENT, literal(' gets an emblem with '), EMBLEM_ABILITY),
    ([who, , quoted]) => ({ verb: 'getEmblem', args: { emblem: quoted, who } }),
  ),
});

/** "each player dealt damage this way": the players the damage before it was dealt to (Chandra, Fire of Kaladesh). */
const EACH_DAMAGED: Parser<IrNoun> = satisfy(
  family<IrNoun>('noun', { only: ['noun.each-player-dealt-damage'] }),
  (noun) => noun.det === 'damagedThisWay',
);

/**
 * `effect.each-damaged-gets-emblem`: `Each player dealt damage this way gets an emblem with "At the beginning of your upkeep, this emblem deals 3 damage to you."` (Chandra, Fire of
 * Kaladesh; CR 114.1, 114.2, 120.3, 608.2c, unchecked): each player the damage of the instruction before it was dealt to gets an emblem of their own, which they own and control, so
 * "you" in the quotes is that player. The engine's `createEmblem` for the players `damagedThisWay` names. Not read: "each opponent gets" (`effect.each-opponent-gets-emblem`), "each
 * player gets", "gets two emblems", an emblem with no quote.
 */
export const EFFECT_EACH_DAMAGED_GETS_EMBLEM = defineRule<Clauses>({
  id: 'effect.each-damaged-gets-emblem',
  family: 'effect',
  leading: ['each'],
  cites: [
    'CR 114.1 (Emblems)',
    'CR 114.2 (Emblems)',
    'CR 114.3 (Emblems)',
    'CR 120.3 (Damage)',
    'CR 608.2c (Resolving Spells and Abilities)',
  ],
  examples: [
    'each player dealt damage this way gets an emblem with "Creatures you control get +1/+1."',
    'Each player dealt damage this way gets an emblem with "At the beginning of your upkeep, this emblem deals 3 damage to you."',
  ],
  rejects: [
    'each player dealt damage this way gets an emblem',
    'each player dealt damage this way gets an emblem with',
    'each player dealt damage this way gets an emblem with Creatures you control get +1/+1.',
    'each player dealt damage this way gets two emblems with "Creatures you control get +1/+1."',
    'each player gets an emblem with "Creatures you control get +1/+1."',
    'each opponent dealt damage this way gets an emblem with "Creatures you control get +1/+1."',
    'each player dealt damage this way gets an emblem with "Draw a card."',
  ],
  parse: single(
    'effect.each-damaged-gets-emblem',
    sequence(EACH_DAMAGED, literal(' gets an emblem with '), EMBLEM_ABILITY),
    ([who, , quoted]) => ({ verb: 'getEmblem', args: { emblem: quoted, who } }),
  ),
});

/**
 * `effect.put-any-number-from-hand`: "put any number of land cards from your hand onto the battlefield tapped" (Wrenn and Seven; CR 608.2d: the player chooses, none up to every card of
 * the kind in their hand; CR 110.2a: the cards enter under their control; CR 614.1 is not needed, tapped is part of the instruction). The engine's `moveToZone` of a `choose` selector
 * of the hand, optional, up to the number of cards of the kind in the hand. Not read: a number, "up to", another zone, "attacking", a count of cards that is not "any number", a kind the
 * rule does not list.
 */
export const EFFECT_PUT_ANY_NUMBER_FROM_HAND = defineRule<Clauses>({
  id: 'effect.put-any-number-from-hand',
  family: 'effect',
  leading: ['put'],
  cites: ['CR 608.2d (Resolving Spells and Abilities)', 'CR 110.2a (Permanents)'],
  examples: [
    'put any number of land cards from your hand onto the battlefield tapped',
    'Put any number of land cards from your hand onto the battlefield',
    'put any number of creature cards from your hand onto the battlefield',
  ],
  rejects: [
    'put any number of land cards from your hand onto the battlefield tapped and attacking',
    'put any number of land cards from your graveyard onto the battlefield tapped',
    'put any number of land cards from your hand into your graveyard',
    'put any number of land cards from your hand onto the battlefield under your control',
    'put up to two land cards from your hand onto the battlefield',
    'put two land cards from your hand onto the battlefield',
    'put any number of land from your hand onto the battlefield',
    'put any number of instant cards from your hand onto the battlefield',
    'you may put any number of land cards from your hand onto the battlefield',
    "put any number of land cards from an opponent's hand onto the battlefield",
  ],
  parse: single(
    'effect.put-any-number-from-hand',
    sequence(
      literal('put any number of '),
      spanned(pattern(new RegExp(`${KIND}(?= cards from your hand onto the battlefield)`, 'u'))),
      literal(' cards from your hand onto the battlefield'),
      optional(pattern(/ tapped(?![\p{L}\p{N}])/iu), null),
    ),
    ([, kind, , tapped]) => ({
      verb: 'putAnyNumberFromHand',
      args: {
        card: {
          ...kindOfCards('effect.put-any-number-from-hand', kind.value[1] ?? '', kind.span),
          filter: {
            ...kindOfCards('effect.put-any-number-from-hand', kind.value[1] ?? '', kind.span)
              .filter,
            zone: 'hand' as const,
            controller: 'you' as const,
          },
        },
        tapped: {
          kind: 'flag' as const,
          value: tapped !== null,
          span: kind.span,
          rule: 'effect.put-any-number-from-hand',
        },
      },
    }),
  ),
});

/**
 * `effect.put-up-to-from-hand`: "you may put up to three land cards from your hand onto the battlefield tapped" (Lt. Arex, Ever-Adapting; CR 608.2d: the player chooses none up to the
 * number, CR 110.2a: the cards enter under their control). The engine's `moveToZone` of an optional `choose` selector of the hand with that number as the most. Not read: "any number", a
 * number below two, X, another zone, "attacking", a kind the rule does not list, another player's hand.
 */
export const EFFECT_PUT_UP_TO_FROM_HAND = defineRule<Clauses>({
  id: 'effect.put-up-to-from-hand',
  family: 'effect',
  leading: ['put', 'you'],
  cites: ['CR 608.2d (Resolving Spells and Abilities)', 'CR 110.2a (Permanents)'],
  examples: [
    'you may put up to three land cards from your hand onto the battlefield tapped',
    'put up to two land cards from your hand onto the battlefield',
    'You may put up to three land cards from your hand onto the battlefield tapped',
    'you may put up to two creature cards from your hand onto the battlefield',
    'put up to seven permanent cards from your hand onto the battlefield',
  ],
  rejects: [
    'you may put up to one land card from your hand onto the battlefield',
    'you may put up to X land cards from your hand onto the battlefield',
    'you may put any number of land cards from your hand onto the battlefield tapped',
    'you may put up to three land cards from your graveyard onto the battlefield tapped',
    'you may put up to three land cards from your hand onto the battlefield tapped and attacking',
    'you may put up to three land cards from your hand into your graveyard',
    "you may put up to three land cards from an opponent's hand onto the battlefield",
    'you may put up to three instant cards from your hand onto the battlefield',
    'you may put up to three land from your hand onto the battlefield',
    'put three land cards from your hand onto the battlefield',
  ],
  parse: (ctx, pos) => {
    const id = 'effect.put-up-to-from-hand';
    // "you may" alone is no sign of this rule: it stays out of the way of the other rules' diagnostics.
    if (!pattern(/(?:you may )?put up to /iu)(ctx, pos).ok) return fail(ctx, pos);
    const r = sequence(
      optional(literal('you may '), null),
      literal('put up to '),
      satisfy(NUMBER, (n) => n.kind === 'number' && n.value >= 2),
      literal(' '),
      // "permanent cards" (Ugin, the Spirit Dragon; CR 110.4a): every card but an instant or a sorcery.
      spanned(
        pattern(
          new RegExp(`(?:${KIND}|permanent)(?= cards from your hand onto the battlefield)`, 'u'),
        ),
      ),
      literal(' cards from your hand onto the battlefield'),
      optional(pattern(/ tapped(?![\p{L}\p{N}])/iu), null),
    )(ctx, pos);
    if (!r.ok) return r;
    const [may, , limit, , kind, , tapped] = r.value;
    const base =
      kind.value[0] === 'permanent'
        ? {
            kind: 'noun' as const,
            det: 'a' as const,
            filter: { notTypes: ['instant', 'sorcery'], card: true, raw: 'permanent cards' },
            upTo: false,
            plural: true,
            other: false,
            span: kind.span,
            rule: id,
          }
        : kindOfCards(id, kind.value[1] ?? '', kind.span);
    const clause: IrClause = {
      kind: 'clause',
      // The offer is the engine's choice of none up to the number: "you may" is not a question of its own (`asksItself`).
      optional: may !== null,
      verb: 'putUpToFromHand',
      args: {
        card: {
          ...base,
          filter: { ...base.filter, zone: 'hand' as const, controller: 'you' as const },
        },
        limit,
        tapped: { kind: 'flag' as const, value: tapped !== null, span: kind.span, rule: id },
      },
      span: { start: pos, end: r.pos },
      rule: id,
    };
    return { ok: true, value: [clause], pos: r.pos };
  },
});

/**
 * `effect.put-any-number-permanents-from-hand`: "put any number of permanent cards from your hand onto the battlefield" (issue 345, Redshift, Rocketeer Chief; CR 608.2d, 110.2a,
 * 110.4a: a permanent card is a card that is not an instant or a sorcery; the player chooses none up to every one in their hand and they enter under their control). The same
 * instruction as `effect.put-any-number-from-hand` for the permanent cards of the hand. Not read: "tapped", a number, "up to", another zone, another kind.
 */
export const EFFECT_PUT_ANY_NUMBER_PERMANENTS_FROM_HAND = defineRule<Clauses>({
  id: 'effect.put-any-number-permanents-from-hand',
  family: 'effect',
  leading: ['put'],
  cites: [
    'CR 608.2d (Resolving Spells and Abilities)',
    'CR 110.2a (Permanents)',
    'CR 110.4a (Permanents)',
  ],
  examples: ['put any number of permanent cards from your hand onto the battlefield'],
  rejects: [
    'put any number of permanent cards from your hand onto the battlefield tapped',
    'put any number of permanent cards from your graveyard onto the battlefield',
    'put any number of permanent from your hand onto the battlefield',
    'put up to two permanent cards from your hand onto the battlefield',
    'put any number of permanent cards from your hand into your graveyard',
    'put any number of permanents from your hand onto the battlefield',
  ],
  parse: single(
    'effect.put-any-number-permanents-from-hand',
    spanned(
      pattern(
        new RegExp(
          `put any number of permanent cards from your hand onto the battlefield${BOUNDARY}`,
          'iu',
        ),
      ),
    ),
    ({ span }) => {
      const id = 'effect.put-any-number-permanents-from-hand';
      return {
        verb: 'putAnyNumberFromHand',
        args: {
          card: {
            kind: 'noun' as const,
            det: 'a' as const,
            filter: {
              notTypes: ['instant', 'sorcery'],
              card: true,
              zone: 'hand' as const,
              controller: 'you' as const,
              raw: 'permanent cards',
            },
            upTo: false,
            plural: true,
            other: false,
            span,
            rule: id,
          },
          tapped: { kind: 'flag' as const, value: false, span, rule: id },
        },
      };
    },
  ),
});

export const DEATH_TOLL_C_EFFECT_RULES = [
  EFFECT_PUT_UP_TO_FROM_HAND,
  EFFECT_PUT_ANY_NUMBER_PERMANENTS_FROM_HAND,
  EFFECT_PUT_ANY_NUMBER_FROM_HAND,
  EFFECT_PLAYER_GETS_EMBLEM,
  EFFECT_EACH_OPPONENT_GETS_EMBLEM,
  EFFECT_EACH_DAMAGED_GETS_EMBLEM,
  EFFECT_REPEAT_PROCESS_AGAIN,
  EFFECT_REVEAL_PUT_ALL_HAND,
  EFFECT_LOOK_TAKE_ONE_GRAVEYARD,
  EFFECT_REVEAL_TAKE_ONE_GRAVEYARD,
  EFFECT_REPEAT_PROCESS_TIMES,
];
