/**
 * Effect rules of the Legends' Legacy deck (issue 165, group 2): the look at the top X cards of Heroes' Podium. What the engine can run is the lowering's business
 * (`lower/effects.ts`).
 */
import { literal, map, type Parser, pattern, satisfy, sequence } from '../../combinators';
import type { IrArg, IrDuration } from '../../ir/types';
import { NO_PARTS, toFilter } from '../noun/phrases';
import { defineRule, family, spanned } from '../registry';
import { gainParser, leadParser } from './gain';
import { lookTakeParse } from './library';
import { type Clauses, single } from './operands';

const ID = 'effect.look-take-x';

/**
 * `effect.look-take-x`: "look at the top X cards of your library. You may reveal a legendary creature card from among them and put it into your hand. Put the rest on the bottom of
 * your library in a random order" (Heroes' Podium; CR 401.2, 701.20a, 107.3b, 107.3k: X is the value announced for the ability or spell, as the other X of an effect is). The same three
 * sentences as `effect.look-take` (the engine's `lookAtTop`), with the plain X for the count where `effect.look-take` reads a number or "X, where X is ...". Not read: no X
 * (`effect.look-take`), a number, another library, one card looked at, a taking that is not one card of a kind into the hand or onto the battlefield, the rest anywhere but the
 * bottom or the graveyard.
 */
export const EFFECT_LOOK_TAKE_X = defineRule<Clauses>({
  id: ID,
  family: 'effect',
  leading: ['look'],
  cites: [
    'CR 401.2 (Library)',
    'CR 701.20a (Reveal)',
    'CR 401.4 (Library)',
    'CR 107.3b (Numbers and Symbols)',
  ],
  examples: [
    'look at the top X cards of your library. You may reveal a legendary creature card from among them and put it into your hand. Put the rest on the bottom of your library in a random order',
    'look at the top X cards of your library. You may reveal an artifact card from among them and put it into your hand. Put the rest into your graveyard',
  ],
  rejects: [
    'look at the top six cards of your library. You may reveal a legendary creature card from among them and put it into your hand. Put the rest on the bottom of your library in a random order',
    'look at the top X cards of your library, where X is the number of lands you control. You may reveal a creature card from among them and put it into your hand. Put the rest on the bottom of your library in a random order',
    'look at the top X cards of target player’s library. You may reveal a legendary creature card from among them and put it into your hand. Put the rest on the bottom of your library in a random order',
    'look at the top X cards of your library. You may reveal a legendary creature card from among them and put it into your hand',
    'look at the top X cards of your library. You may reveal a legendary creature card from among them and put it into your library. Put the rest on the bottom of your library in a random order',
    'look at the top X cards of your library. You may reveal a legendary creature card from among them and put it into your hand. Put the rest on top of your library in a random order',
    'look at the top Y cards of your library. You may reveal a legendary creature card from among them and put it into your hand. Put the rest on the bottom of your library in a random order',
  ],
  parse: lookTakeParse(
    ID,
    map(
      (ctx, pos) => {
        const x = family<IrArg>('amount', { only: ['amount.x'] })(ctx, pos);
        if (!x.ok) return x;
        const rest = literal(' cards of your library. you may reveal ')(ctx, x.pos);
        return rest.ok ? { ok: true as const, value: x.value, pos: rest.pos } : rest;
      },
      (x): IrArg => x,
    ),
  ),
});

const GAIN_ID = 'effect.gain-keyword-up-to-one';
const IT_GAIN_ID = 'effect.gain-keyword-it-until-next-turn';

/** "until your next turn" (CR 500.1, 611.2a): the duration family reads only "until end of turn". */
const untilYourNextTurn = (rule: string): Parser<IrDuration> =>
  map(
    spanned(pattern(/until your next turn(?![\p{L}\p{N}])/iu)),
    ({ span }): IrDuration => ({ kind: 'duration', scope: 'untilYourNextTurn', span, rule }),
  );

/**
 * `effect.gain-keyword-up-to-one`: "up to one target legendary creature gains vigilance, lifelink, and indestructible until your next turn" (Dihada, Binder of Wills; CR 611.2a, 613.1f,
 * 500.1, 115.1b: a continuous effect of a resolving ability lasts as long as it states, a layer 6 effect, and "up to one target" may choose none). One target of the controller's choice,
 * or none, or one target (not "up to"), gains keywords until the controller's next turn. Not read: a group, another duration (`effect.gain-keyword` reads "until end of turn"), no
 * duration, a plural verb, a keyword with a parameter.
 */
export const EFFECT_GAIN_KEYWORD_UP_TO_ONE = defineRule<Clauses>({
  id: GAIN_ID,
  family: 'effect',
  leading: ['up', 'target'],
  cites: [
    'CR 611.2a (Continuous Effects)',
    'CR 613.1f (Interaction of Continuous Effects)',
    'CR 500.1 (Beginning of Turn)',
    'CR 115.1b (Targets)',
  ],
  examples: [
    'up to one target legendary creature gains vigilance, lifelink, and indestructible until your next turn',
    'up to one target creature gains reach until your next turn',
    'target creature gains indestructible until your next turn',
  ],
  rejects: [
    'up to one target creature gains reach',
    'up to one target creature gains reach until the end of your next turn',
    'up to one target creature gain reach until your next turn',
    'up to one target creatures gain reach until your next turn',
    'up to two target creatures gain reach until your next turn',
    'up to one target creature gains flash until your next turn',
    'up to one target creature gains reach until your next turn and draw a card',
    'up to one target creature gains reach until end of turn',
    'target creature gains flying until end of turn',
    'target creature gains indestructible',
  ],
  parse: gainParser(
    GAIN_ID,
    ['noun.up-to-one-permanent', 'noun.target-permanent'],
    false,
    undefined,
    untilYourNextTurn(GAIN_ID),
  ),
});

/**
 * `effect.gain-keyword-it-until-next-turn`: "it gains trample until your next turn", "that creature gains trample until your next turn" (Kros, Defense Contractor; CR 611.2a, 613.1f,
 * 500.1): the creature an earlier instruction or the trigger named gains keywords until the controller's next turn. Not read: a target (`effect.gain-keyword-up-to-one`), another
 * duration, no duration, a plural verb, a keyword with a parameter.
 */
export const EFFECT_GAIN_KEYWORD_IT_UNTIL_NEXT_TURN = defineRule<Clauses>({
  id: 'effect.gain-keyword-it-until-next-turn',
  family: 'effect',
  leading: ['it', 'that'],
  cites: [
    'CR 611.2a (Continuous Effects)',
    'CR 613.1f (Interaction of Continuous Effects)',
    'CR 500.1 (Beginning of Turn)',
  ],
  examples: [
    'it gains trample until your next turn',
    'that creature gains reach and vigilance until your next turn',
  ],
  rejects: [
    'it gains trample',
    'it gains trample until end of turn',
    'it gain trample until your next turn',
    'it gains flash until your next turn',
    'it gains trample until the end of your next turn',
    'target creature gains trample until your next turn',
    'it gains trample until your next turn and draw a card',
  ],
  parse: gainParser(
    'effect.gain-keyword-it-until-next-turn',
    ['noun.that-object', 'noun.it'],
    false,
    undefined,
    untilYourNextTurn(IT_GAIN_ID),
  ),
});

const LEAD_IT_GAIN_ID = 'effect.lead-gain-it-until-next-turn';

/**
 * `effect.lead-gain-it-until-next-turn`: "Until your next turn, it gains indestructible." (Hydaelyn, the Mothercrystal; CR 611.2a, 613.1f, 500.1): `effect.gain-keyword-it-until-next-turn`
 * with the duration first. Not read: a target (the duration of a target is read elsewhere), another duration, a plural verb.
 */
export const EFFECT_LEAD_GAIN_IT_UNTIL_NEXT_TURN = defineRule<Clauses>({
  id: LEAD_IT_GAIN_ID,
  family: 'effect',
  leading: ['until'],
  cites: [
    'CR 611.2a (Continuous Effects)',
    'CR 613.1f (Interaction of Continuous Effects)',
    'CR 500.1 (Beginning of Turn)',
  ],
  examples: [
    'Until your next turn, it gains indestructible',
    'Until your next turn, that creature gains reach and vigilance',
  ],
  rejects: [
    'Until your next turn, it gains',
    'Until your next turn, it gain indestructible',
    'Until your next turn it gains indestructible',
    'Until your next turn, it gains flash',
    'Until end of turn, it gains indestructible',
    'Until your next turn, target creature gains indestructible',
    'it gains indestructible',
  ],
  parse: leadParser(
    LEAD_IT_GAIN_ID,
    ['noun.that-object', 'noun.it'],
    false,
    untilYourNextTurn(LEAD_IT_GAIN_ID),
  ),
});

const REVEAL_ID = 'effect.reveal-put-any-hand-rest-graveyard';

/**
 * `effect.reveal-put-any-hand-rest-graveyard`: "reveal the top four cards of your library. Put any number of legendary cards from among them into your hand and the rest into your
 * graveyard" (Dihada, Binder of Wills; CR 701.20a Reveal: every card is shown, 608.2d: the player chooses how many of the cards of the kind, 404.1). Two sentences that
 * `splitSentences` keeps together. The engine's `lookAtTop` of a reveal with `take.any` into the hand, the rest into the graveyard. Not read: a count of fewer than two cards or X,
 * another library, a number or "all" in place of "any number", another place for either group, a card kind other than "legendary".
 */
export const EFFECT_REVEAL_PUT_ANY_HAND_REST_GRAVEYARD = defineRule<Clauses>({
  id: REVEAL_ID,
  family: 'effect',
  leading: ['reveal'],
  cites: [
    'CR 701.20a (Reveal)',
    'CR 608.2d (Resolving Spells and Abilities)',
    'CR 404.1 (Graveyard)',
  ],
  examples: [
    'Reveal the top four cards of your library. Put any number of legendary cards from among them into your hand and the rest into your graveyard',
    'reveal the top three cards of your library. put any number of legendary cards from among them into your hand and the rest into your graveyard',
  ],
  rejects: [
    'reveal the top four cards of your library',
    'reveal the top four cards of your library. put any number of legendary cards from among them into your hand',
    'reveal the top four cards of your library. put all legendary cards from among them into your hand and the rest into your graveyard',
    'reveal the top four cards of your library. put a legendary card from among them into your hand and the rest into your graveyard',
    'reveal the top four cards of your library. put any number of legendary cards from among them onto the battlefield and the rest into your graveyard',
    'reveal the top four cards of your library. put any number of legendary cards from among them into your hand and the rest on the bottom of your library in a random order',
    'reveal the top four cards of your library. put any number of land cards from among them into your hand and the rest into your graveyard',
    'reveal the top one card of your library. put any number of legendary cards from among them into your hand and the rest into your graveyard',
    'reveal the top x cards of your library. put any number of legendary cards from among them into your hand and the rest into your graveyard',
    'reveal the top four cards of target player’s library. put any number of legendary cards from among them into your hand and the rest into your graveyard',
  ],
  parse: single(
    REVEAL_ID,
    sequence(
      literal('reveal the top '),
      satisfy(
        family<IrArg>('amount', { only: ['amount.number'] }),
        (a) => a.kind === 'number' && a.value >= 2,
      ),
      literal(' cards of your library. put any number of '),
      map(spanned(literal('legendary')), (word) => ({
        kind: 'noun' as const,
        det: 'a' as const,
        filter: {
          ...toFilter('library', NO_PARTS, 'legendary cards'),
          supertypes: ['legendary'],
          card: true,
        },
        upTo: false,
        plural: true,
        other: false,
        span: word.span,
        rule: REVEAL_ID,
      })),
      literal(' cards from among them into your hand and the rest into your graveyard'),
    ),
    ([, count, , card]) => ({
      verb: 'revealPutAnyHandRestGraveyard',
      args: { count, card },
    }),
  ),
});

const UP_TO_ID = 'effect.reveal-put-up-to-hand-rest-graveyard';

/**
 * `effect.reveal-put-up-to-hand-rest-graveyard`: "reveal the top six cards of your library. Put up to three enchantment cards from among them into your hand and the rest of the revealed cards
 * into your graveyard" (Kruphix's Insight; CR 701.20a Reveal: every card is shown, 608.2d: the player chooses how many, up to the number, 404.1). Two sentences that `splitSentences` keeps
 * together. The engine's `lookAtTop` of a reveal whose take is at most that many cards of one card type into the hand, the rest into the graveyard. Not read: a count of fewer than two cards
 * or X, another library, a number of fewer than two or none, "any number" or "all", another place for either group, a kind that is not one card type, "the rest" without "of the revealed
 * cards".
 */
export const EFFECT_REVEAL_PUT_UP_TO_HAND_REST_GRAVEYARD = defineRule<Clauses>({
  id: UP_TO_ID,
  family: 'effect',
  leading: ['reveal'],
  cites: [
    'CR 701.20a (Reveal)',
    'CR 608.2d (Resolving Spells and Abilities)',
    'CR 404.1 (Graveyard)',
  ],
  examples: [
    'Reveal the top six cards of your library. Put up to three enchantment cards from among them into your hand and the rest of the revealed cards into your graveyard',
    'reveal the top five cards of your library. put up to two creature cards from among them into your hand and the rest of the revealed cards into your graveyard',
  ],
  rejects: [
    'reveal the top six cards of your library',
    'reveal the top six cards of your library. put up to three enchantment cards from among them into your hand',
    'reveal the top six cards of your library. put any number of enchantment cards from among them into your hand and the rest of the revealed cards into your graveyard',
    'reveal the top six cards of your library. put all enchantment cards from among them into your hand and the rest of the revealed cards into your graveyard',
    'reveal the top six cards of your library. put up to three enchantment cards from among them onto the battlefield and the rest of the revealed cards into your graveyard',
    'reveal the top six cards of your library. put up to three enchantment cards from among them into your hand and the rest of the revealed cards on the bottom of your library',
    'reveal the top six cards of your library. put up to one enchantment card from among them into your hand and the rest of the revealed cards into your graveyard',
    'reveal the top six cards of your library. put up to three legendary cards from among them into your hand and the rest of the revealed cards into your graveyard',
    'reveal the top six cards of your library. put up to three enchantment cards from among them into your hand and the rest into your graveyard',
    'reveal the top x cards of your library. put up to three enchantment cards from among them into your hand and the rest of the revealed cards into your graveyard',
    'reveal the top six cards of target player’s library. put up to three enchantment cards from among them into your hand and the rest of the revealed cards into your graveyard',
  ],
  parse: single(
    UP_TO_ID,
    sequence(
      literal('reveal the top '),
      satisfy(
        family<IrArg>('amount', { only: ['amount.number'] }),
        (a) => a.kind === 'number' && a.value >= 2,
      ),
      literal(' cards of your library. put up to '),
      satisfy(
        family<IrArg>('amount', { only: ['amount.number'] }),
        (a) => a.kind === 'number' && a.value >= 2,
      ),
      literal(' '),
      map(
        spanned(pattern(/(artifact|creature|enchantment|land|planeswalker)(?= cards )/iu)),
        (word) => ({
          kind: 'noun' as const,
          det: 'a' as const,
          filter: {
            ...toFilter(
              'library',
              { ...NO_PARTS, types: [word.value[0].toLowerCase()] },
              `${word.value[0].toLowerCase()} cards`,
            ),
            card: true,
          },
          upTo: false,
          plural: true,
          other: false,
          span: word.span,
          rule: UP_TO_ID,
        }),
      ),
      literal(
        ' cards from among them into your hand and the rest of the revealed cards into your graveyard',
      ),
    ),
    ([, count, , taken, , card]) => ({
      verb: 'revealPutUpToHandRestGraveyard',
      args: { count, taken, card },
    }),
  ),
});

export const LEGENDS_LEGACY_EFFECT_RULES = [
  EFFECT_LOOK_TAKE_X,
  EFFECT_GAIN_KEYWORD_UP_TO_ONE,
  EFFECT_GAIN_KEYWORD_IT_UNTIL_NEXT_TURN,
  EFFECT_LEAD_GAIN_IT_UNTIL_NEXT_TURN,
  EFFECT_REVEAL_PUT_ANY_HAND_REST_GRAVEYARD,
  EFFECT_REVEAL_PUT_UP_TO_HAND_REST_GRAVEYARD,
];
