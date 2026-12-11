/**
 * "Reveal the top five cards of your library. You may put a creature or enchantment card from among them into your hand. Put the rest into your graveyard." (Commune with the
 * Gods, Satyr Wayfinder, Vessel of Nascency, Malevolent Rumble; D-396, CR 701.20a): the engine's `lookAtTop` with `revealAll`. The three sentences are one instruction (the
 * second and third only make sense with the cards the first reveals), so `splitSentences` keeps them together (`segment.ts`) and one rule reads the whole.
 */

import { KEYWORD_COUNTERS } from '@commander-arena/engine';
import { choice, literal, map, pattern, satisfy, sequence } from '../../combinators';
import type { IrArg } from '../../ir/types';
import { defineRule, family } from '../registry';
import { TAKEN_CARD, UP_TO_ONE_TAKEN_CARD } from './library';
import { type Clauses, single } from './operands';

/** A number of cards: digits or a word from one to ten (X is not read). */
const NUMBER = family<IrArg>('amount', { only: ['amount.number'] });

/**
 * `effect.reveal-take`: "reveal the top five cards of your library. You may put a creature or enchantment card from among them into your hand. Put the rest into your
 * graveyard" (CR 701.20a: every one of the cards is shown to all players, 701.20b: they stay in the library until they move). The player may take one card of the kind
 * into their hand, or none; the others go into their graveyard. The kind is what `effect.look-take` reads ("a land card", "a creature or enchantment card", "an artifact,
 * creature, enchantment, land, or planeswalker card", "a permanent card"). Not read: a count of fewer than two cards (the card taken would be the whole top), X, another library,
 * "reveal it" after "you may" (that is `effect.look-take`, where the cards are only looked at), more than one card taken, another place for the card taken or for the rest.
 */
export const EFFECT_REVEAL_TAKE = defineRule<Clauses>({
  id: 'effect.reveal-take',
  family: 'effect',
  leading: ['reveal'],
  cites: [
    'CR 701.20a (Reveal)',
    'CR 701.20b (Reveal)',
    'CR 404.1 (Graveyard)',
    'CR 110.4a (Permanents)',
  ],
  examples: [
    'Reveal the top five cards of your library. You may put a creature or enchantment card from among them into your hand. Put the rest into your graveyard',
    'reveal the top four cards of your library. you may put a land card from among them into your hand. put the rest into your graveyard',
    'reveal the top four cards of your library. you may put a permanent card from among them into your hand. put the rest into your graveyard',
    'reveal the top four cards of your library. you may put an artifact, creature, enchantment, land, or planeswalker card from among them into your hand. put the rest into your graveyard',
    'reveal the top three cards of your library. you may put an instant or sorcery card from among them into your hand. put the rest into your graveyard',
    'reveal the top three cards of your library. you may put a card from among them into your hand. put the rest into your graveyard',
    // Issue 102 (Shigeki, Jukai Visionary): the card taken enters the battlefield tapped.
    'reveal the top four cards of your library. you may put a land card from among them onto the battlefield tapped. put the rest into your graveyard',
  ],
  rejects: [
    'reveal the top five cards of your library. you may put a creature card from among them into your hand',
    'reveal the top five cards of your library. put the rest into your graveyard',
    'reveal the top five cards of your library. you may put a creature card from among them into your hand. put the rest on the bottom of your library in a random order',
    'reveal the top five cards of your library. you may put a creature card from among them onto the battlefield. put the rest into your graveyard',
    'reveal the top four cards of your library. you may put a land card from among them onto the battlefield. put the rest into your graveyard',
    'reveal the top four cards of your library. you may put a land card from among them onto the battlefield tapped. put the rest into your hand',
    'reveal the top five cards of your library. you may reveal a creature card from among them and put it into your hand. put the rest into your graveyard',
    'reveal the top five cards of your library. you may put two creature cards from among them into your hand. put the rest into your graveyard',
    'reveal the top five cards of your library. you may put a creature card from among them into your hand. put the rest into your hand',
    'reveal the top one card of your library. you may put a creature card from among them into your hand. put the rest into your graveyard',
    'reveal the top x cards of your library. you may put a creature card from among them into your hand. put the rest into your graveyard',
    'reveal the top five cards of target player’s library. you may put a creature card from among them into your hand. put the rest into your graveyard',
    'reveal the top five cards of your library. you may put a creature card from among them into your hand. put the rest into exile',
  ],
  parse: single(
    'effect.reveal-take',
    sequence(
      literal('reveal the top '),
      satisfy(NUMBER, (a) => a.kind === 'number' && a.value >= 2),
      literal(' cards of your library. you may put '),
      TAKEN_CARD,
      choice(
        map(literal(' from among them into your hand'), () => false),
        map(literal(' from among them onto the battlefield tapped'), () => true),
      ),
      literal('. put the rest into your graveyard'),
    ),
    ([, count, , take, tapped]) => ({
      verb: 'revealTake',
      args: {
        count,
        take,
        ...(tapped
          ? {
              tapped: {
                kind: 'flag' as const,
                value: true,
                span: take.span,
                rule: 'effect.reveal-take',
              },
            }
          : {}),
      },
    }),
  ),
});

/**
 * `effect.reveal-take-two`: "reveal the top six cards of your library. You may put up to one land card from among them onto the battlefield tapped and up to one Elf card from among them into
 * your hand. Put the rest on the bottom of your library in a random order" (Bounty of Skemfar; CR 701.20a Reveal, 608.2d, 401.4, 110.2a). The three sentences are one instruction that
 * `splitSentences` keeps together. The engine's `lookAtTop` with `revealAll`: up to one card of the first kind onto the battlefield tapped and, from the cards still there, up to one card of
 * the second kind into the hand (`take.alsoHand`). Not read: a count of fewer than two cards or X, another library, "up to one" left out, the cards taken the other way round or put
 * elsewhere, another place for the rest.
 */
export const EFFECT_REVEAL_TAKE_TWO = defineRule<Clauses>({
  id: 'effect.reveal-take-two',
  family: 'effect',
  leading: ['reveal'],
  cites: [
    'CR 701.20a (Reveal)',
    'CR 608.2d (Resolving Spells and Abilities)',
    'CR 401.4 (Library)',
    'CR 110.2a (Permanents)',
  ],
  examples: [
    'Reveal the top six cards of your library. You may put up to one land card from among them onto the battlefield tapped and up to one Elf card from among them into your hand. Put the rest on the bottom of your library in a random order',
    'reveal the top four cards of your library. you may put up to one land card from among them onto the battlefield tapped and up to one creature card from among them into your hand. put the rest on the bottom of your library in a random order',
  ],
  rejects: [
    'reveal the top six cards of your library. you may put up to one land card from among them onto the battlefield tapped and up to one Elf card from among them into your hand',
    'reveal the top six cards of your library. you may put up to one land card from among them onto the battlefield tapped and up to one Elf card from among them into your hand. put the rest into your graveyard',
    'reveal the top six cards of your library. you may put up to one land card from among them onto the battlefield and up to one Elf card from among them into your hand. put the rest on the bottom of your library in a random order',
    'reveal the top six cards of your library. you may put up to one land card from among them into your hand and up to one Elf card from among them onto the battlefield tapped. put the rest on the bottom of your library in a random order',
    'reveal the top six cards of your library. you may put a land card from among them onto the battlefield tapped and up to one Elf card from among them into your hand. put the rest on the bottom of your library in a random order',
    'reveal the top six cards of your library. you may put up to one land card from among them onto the battlefield tapped and an Elf card from among them into your hand. put the rest on the bottom of your library in a random order',
    'reveal the top six cards of your library. you may put up to one land card from among them onto the battlefield tapped and up to one Elf card from among them into your hand. put the rest on the bottom of your library in any order',
    'reveal the top one card of your library. you may put up to one land card from among them onto the battlefield tapped and up to one Elf card from among them into your hand. put the rest on the bottom of your library in a random order',
    'reveal the top x cards of your library. you may put up to one land card from among them onto the battlefield tapped and up to one Elf card from among them into your hand. put the rest on the bottom of your library in a random order',
    'reveal the top six cards of target player’s library. you may put up to one land card from among them onto the battlefield tapped and up to one Elf card from among them into your hand. put the rest on the bottom of your library in a random order',
  ],
  parse: single(
    'effect.reveal-take-two',
    sequence(
      literal('reveal the top '),
      satisfy(NUMBER, (a) => a.kind === 'number' && a.value >= 2),
      literal(' cards of your library. you may put '),
      UP_TO_ONE_TAKEN_CARD,
      literal(' from among them onto the battlefield tapped and '),
      UP_TO_ONE_TAKEN_CARD,
      literal(
        ' from among them into your hand. put the rest on the bottom of your library in a random order',
      ),
    ),
    ([, count, , land, , hand]) => ({
      verb: 'revealTakeTwo',
      args: { count, take: land, alsoHand: hand },
    }),
  ),
});

/** The keyword counters of CR 122.1b, by the word that names them ("indestructible", "first strike"), as one alternative of a pattern. */
const KEYWORD_COUNTER_WORDS = Object.keys(KEYWORD_COUNTERS).join('|');

/**
 * `effect.reveal-take-counter-hand`: "reveal the top six cards of your library. You may put a permanent card from among them onto the battlefield with an indestructible counter on it.
 * You may put a permanent card from among them into your hand. Put the rest into your graveyard" (Wakanda Forever!; CR 701.20a Reveal, 608.2d, 122.1b: a keyword counter makes the
 * permanent have the keyword, 122.6: it enters with the counter). The four sentences are one instruction that `splitSentences` keeps together. The engine's `lookAtTop` with `revealAll`: up to
 * one card of the first kind onto the battlefield with the counter and, from the cards still there, up to one card of the second kind into the hand (`take.alsoHand`), the rest into the
 * graveyard. Not read: a count of fewer than two cards or X, another library, a counter that is not a keyword counter, a counter said twice, a card put untapped without the counter, the
 * cards taken the other way round or put elsewhere, another place for the rest.
 */
export const EFFECT_REVEAL_TAKE_COUNTER_HAND = defineRule<Clauses>({
  id: 'effect.reveal-take-counter-hand',
  family: 'effect',
  leading: ['reveal'],
  cites: [
    'CR 701.20a (Reveal)',
    'CR 608.2d (Resolving Spells and Abilities)',
    'CR 122.1b (Counters)',
    'CR 122.6 (Counters)',
    'CR 404.1 (Graveyard)',
  ],
  examples: [
    'Reveal the top six cards of your library. You may put a permanent card from among them onto the battlefield with an indestructible counter on it. You may put a permanent card from among them into your hand. Put the rest into your graveyard',
    'reveal the top four cards of your library. you may put a creature card from among them onto the battlefield with a flying counter on it. you may put a land card from among them into your hand. put the rest into your graveyard',
    'reveal the top four cards of your library. you may put a creature card from among them onto the battlefield with a first strike counter on it. you may put a land card from among them into your hand. put the rest into your graveyard',
  ],
  rejects: [
    'reveal the top six cards of your library. you may put a permanent card from among them onto the battlefield with an indestructible counter on it. you may put a permanent card from among them into your hand',
    'reveal the top six cards of your library. you may put a permanent card from among them onto the battlefield with an indestructible counter on it. put the rest into your graveyard',
    'reveal the top six cards of your library. you may put a permanent card from among them onto the battlefield with a +1/+1 counter on it. you may put a permanent card from among them into your hand. put the rest into your graveyard',
    'reveal the top six cards of your library. you may put a permanent card from among them onto the battlefield with a finality counter on it. you may put a permanent card from among them into your hand. put the rest into your graveyard',
    'reveal the top six cards of your library. you may put a permanent card from among them onto the battlefield with an indestructible counter and a flying counter on it. you may put a permanent card from among them into your hand. put the rest into your graveyard',
    'reveal the top six cards of your library. you may put a permanent card from among them onto the battlefield with two indestructible counters on it. you may put a permanent card from among them into your hand. put the rest into your graveyard',
    'reveal the top six cards of your library. you may put a permanent card from among them onto the battlefield. you may put a permanent card from among them into your hand. put the rest into your graveyard',
    'reveal the top six cards of your library. you may put a permanent card from among them into your hand. you may put a permanent card from among them onto the battlefield with an indestructible counter on it. put the rest into your graveyard',
    'reveal the top six cards of your library. you may put a permanent card from among them onto the battlefield with an indestructible counter on it. you may put a permanent card from among them into your hand. put the rest on the bottom of your library in a random order',
    'reveal the top six cards of your library. you may put a permanent card from among them onto the battlefield with an indestructible counter on it. you may put a permanent card from among them onto the battlefield. put the rest into your graveyard',
    'reveal the top one card of your library. you may put a permanent card from among them onto the battlefield with an indestructible counter on it. you may put a permanent card from among them into your hand. put the rest into your graveyard',
    'reveal the top x cards of your library. you may put a permanent card from among them onto the battlefield with an indestructible counter on it. you may put a permanent card from among them into your hand. put the rest into your graveyard',
    'reveal the top six cards of target player’s library. you may put a permanent card from among them onto the battlefield with an indestructible counter on it. you may put a permanent card from among them into your hand. put the rest into your graveyard',
  ],
  parse: single(
    'effect.reveal-take-counter-hand',
    sequence(
      literal('reveal the top '),
      satisfy(NUMBER, (a) => a.kind === 'number' && a.value >= 2),
      literal(' cards of your library. you may put '),
      TAKEN_CARD,
      pattern(
        new RegExp(
          ` from among them onto the battlefield with an? (${KEYWORD_COUNTER_WORDS}) counter on it\\. you may put `,
          'iu',
        ),
      ),
      TAKEN_CARD,
      literal(' from among them into your hand. put the rest into your graveyard'),
    ),
    ([, count, , take, counter, hand]) => ({
      verb: 'revealTakeCounterHand',
      args: {
        count,
        take,
        alsoHand: hand,
        counter: {
          kind: 'name' as const,
          name: (counter[1] ?? '').toLowerCase(),
          span: take.span,
          rule: 'effect.reveal-take-counter-hand',
        },
      },
    }),
  ),
});

export const REVEAL_TAKE_EFFECT_RULES = [
  EFFECT_REVEAL_TAKE,
  EFFECT_REVEAL_TAKE_TWO,
  EFFECT_REVEAL_TAKE_COUNTER_HAND,
];
