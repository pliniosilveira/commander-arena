/**
 * Effect rule of the Quandrix Unlimited deck, group F: "You may cast spells this turn as though they had flash." (Alchemist's Refuge), and the same kind of timing permission
 * for loyalty abilities (Jace's Machinations).
 */
import { PLANESWALKER_TYPES } from '@commander-arena/engine';
import { fail, pattern } from '../../combinators';
import type { IrDuration, IrNoun } from '../../ir/types';
import { spellPhrase } from '../noun/phrases';
import { defineRule, spanned } from '../registry';
import { type Clauses, makeClause } from './operands';

/**
 * `effect.cast-as-though-flash`: "cast spells this turn as though they had flash" (CR 601.3b, 702.8a, 611.2, 514.2), the instruction of "You may cast spells this turn as
 * though they had flash.": the controller may cast any spell at the timing of an instant until end of turn, and the spells get no
 * flash keyword. The engine's `grantCastAsThoughFlash` of "you". Not read: a kind of spell ("creature spells"), another player, a longer duration, "it", "a spell".
 */
export const EFFECT_CAST_AS_THOUGH_FLASH = defineRule<Clauses>({
  id: 'effect.cast-as-though-flash',
  family: 'effect',
  leading: ['cast', 'you'],
  cites: [
    'CR 601.3b (Casting Spells)',
    'CR 702.8a (Flash)',
    'CR 611.2 (Continuous Effects)',
    'CR 514.2 (Cleanup Step)',
  ],
  examples: [
    'cast spells this turn as though they had flash',
    'you may cast spells this turn as though they had flash',
  ],
  rejects: [
    'cast spells this turn as though they had flash.',
    'you cast spells this turn as though they had flash',
    'you may cast creature spells this turn as though they had flash',
    'cast creature spells this turn as though they had flash',
    'cast spells as though they had flash',
    'cast spells until end of turn as though they had flash',
    'cast spells this turn as though they have flash',
    'cast a spell this turn as though it had flash',
    'cast spells this turn as though they had flash and draw a card',
    'cast spells this turn as though they had haste',
    'cast spells from your graveyard this turn as though they had flash',
    'cast spells this turn as though they had flash if you control a creature',
  ],
  parse: (ctx, pos) => {
    const r = pattern(/(?:you may )?cast spells this turn as though they had flash(?=\.|$)/iu)(
      ctx,
      pos,
    );
    if (!r.ok) return r;
    return {
      ok: true,
      value: [
        makeClause(
          'effect.cast-as-though-flash',
          'castAsThoughFlash',
          {},
          {
            start: pos,
            end: r.pos,
          },
        ),
      ],
      pos: r.pos,
    };
  },
});

const TIMED_FLASH_ID = 'effect.timed-cast-as-though-flash';

/**
 * `effect.timed-cast-as-though-flash`: "Until your next turn, you may cast sorcery spells as though they had flash." (Teferi, Time Raveler; CR 601.3b, 702.8a, 611.2a): for the
 * duration, the controller casts the spells the words name at the timing of an instant. The engine's `grantCastAsThoughFlash` of "you" with a spell filter. Not read: all
 * spells, another player, a trailing instruction.
 */
export const EFFECT_TIMED_CAST_AS_THOUGH_FLASH = defineRule<Clauses>({
  id: TIMED_FLASH_ID,
  family: 'effect',
  leading: ['until'],
  cites: ['CR 601.3b (Casting Spells)', 'CR 702.8a (Flash)', 'CR 611.2a (Continuous Effects)'],
  examples: [
    'Until your next turn, you may cast sorcery spells as though they had flash',
    'Until end of turn, you may cast creature spells as though they had flash',
  ],
  rejects: [
    'Until your next turn, you may cast sorcery spells as though they had haste',
    'Until your next turn, you may cast sorcery spells as though they had flash and draw a card',
    'Until your next turn, an opponent may cast sorcery spells as though they had flash',
    'you may cast sorcery spells as though they had flash',
  ],
  parse: (ctx, pos) => {
    const lead = spanned(pattern(/until (end of|your next) turn, you may cast /iu))(ctx, pos);
    if (!lead.ok) return lead;
    const duration: IrDuration = {
      kind: 'duration',
      scope: /^until end/iu.test(lead.value.value[0]) ? 'untilEndOfTurn' : 'untilYourNextTurn',
      span: lead.value.span,
      rule: TIMED_FLASH_ID,
    };
    const spells = spanned(spellPhrase(true))(ctx, lead.pos);
    if (!spells.ok) return spells;
    const tail = pattern(/ as though they had flash(?=\.|$)/iu)(ctx, spells.pos);
    if (!tail.ok) return tail;
    const noun: IrNoun = {
      kind: 'noun',
      det: 'a',
      filter: spells.value.value,
      upTo: false,
      plural: true,
      other: false,
      span: spells.value.span,
      rule: TIMED_FLASH_ID,
    };
    return {
      ok: true,
      value: [
        {
          ...makeClause(
            TIMED_FLASH_ID,
            'castAsThoughFlash',
            { spells: noun },
            { start: pos, end: tail.pos },
          ),
          duration,
        },
      ],
      pos: tail.pos,
    };
  },
});

const INSTANT_LOYALTY_ID = 'effect.activate-loyalty-at-instant-speed';

/**
 * `effect.activate-loyalty-at-instant-speed`: "Until end of turn, you may activate loyalty abilities of Jace planeswalkers you control on any player's turn any time you could
 * cast an instant" (Jace's Machinations; CR 606.3, 611.2a): until end of turn the controller may activate the loyalty abilities of their planeswalkers (of the one planeswalker
 * type it names, when it names one) whenever they have priority, still once a turn for each permanent. The engine's `grantInstantSpeedLoyalty` of "you"; the duration said
 * first is read here (the duration family reads a trailing one). Not read: no duration or another one, a word that is not a planeswalker type, another controller, a trailing
 * word.
 */
export const EFFECT_ACTIVATE_LOYALTY_AT_INSTANT_SPEED = defineRule<Clauses>({
  id: INSTANT_LOYALTY_ID,
  family: 'effect',
  leading: ['until'],
  cites: ['CR 606.3 (Loyalty Abilities)', 'CR 611.2a (Continuous Effects)'],
  examples: [
    "until end of turn, you may activate loyalty abilities of Jace planeswalkers you control on any player's turn any time you could cast an instant",
    "Until end of turn, you may activate loyalty abilities of planeswalkers you control on any player's turn any time you could cast an instant",
  ],
  rejects: [
    "you may activate loyalty abilities of Jace planeswalkers you control on any player's turn any time you could cast an instant",
    "until your next turn, you may activate loyalty abilities of Jace planeswalkers you control on any player's turn any time you could cast an instant",
    "you may activate loyalty abilities of Grizzly planeswalkers you control on any player's turn any time you could cast an instant",
    "you may activate loyalty abilities of Jace planeswalkers on any player's turn any time you could cast an instant",
    "you may activate loyalty abilities of Jace planeswalkers your opponents control on any player's turn any time you could cast an instant",
    'you may activate loyalty abilities of Jace planeswalkers you control any time you could cast an instant',
    "you may activate loyalty abilities of Jace planeswalkers you control on any player's turn any time you could cast an instant and draw a card",
  ],
  parse: (ctx, pos) => {
    const r = pattern(
      /until end of turn, you may activate loyalty abilities of (?:(\p{Lu}[\p{L}'-]*) )?planeswalkers you control on any player['’]s turn any time you could cast an instant(?=\.|$)/iu,
    )(ctx, pos);
    if (!r.ok) return r;
    const subtype = r.value[1];
    if (subtype !== undefined && !PLANESWALKER_TYPES.includes(subtype)) return fail(ctx, pos);
    const span = { start: pos, end: r.pos };
    const duration: IrDuration = {
      kind: 'duration',
      scope: 'untilEndOfTurn',
      span: { start: pos, end: pos + 'until end of turn'.length },
      rule: INSTANT_LOYALTY_ID,
    };
    return {
      ok: true,
      value: [
        {
          ...makeClause(
            INSTANT_LOYALTY_ID,
            'activateLoyaltyAtInstantSpeed',
            subtype === undefined
              ? {}
              : { subtype: { kind: 'keywordName', name: subtype, span, rule: INSTANT_LOYALTY_ID } },
            span,
          ),
          duration,
        },
      ],
      pos: r.pos,
    };
  },
});

const LOOK_AND_PLAY_TOP_ID = 'effect.may-look-and-play-top-pay-life';

/**
 * `effect.may-look-and-play-top-pay-life`: "until end of turn, you may look at the top card of your library any time and you may play cards from the top of your library. If you cast a
 * spell this way, pay life equal to its mana value rather than pay its mana cost" (Gwenom, Remorseless; CR 401.5, 305.1, 601.3, 118.9, 107.3b, 611.2a): until end of turn the controller
 * may look at the top card of their library and play it, a land as one of their land plays and a spell for life equal to its mana value only. The two sentences are one instruction that
 * `splitSentences` keeps together. The engine's `grantPlayFromLibraryTop` of "you" with `look`. Not read: another duration, "cast spells" or a kind of card, no life rider or another cost,
 * another player, a trailing instruction.
 */
export const EFFECT_MAY_LOOK_AND_PLAY_TOP_PAY_LIFE = defineRule<Clauses>({
  id: LOOK_AND_PLAY_TOP_ID,
  family: 'effect',
  leading: ['until'],
  cites: [
    'CR 401.5 (Library)',
    'CR 305.1 (Lands)',
    'CR 601.3 (Casting Spells)',
    'CR 118.9 (Costs)',
    'CR 611.2a (Continuous Effects)',
  ],
  examples: [
    'until end of turn, you may look at the top card of your library any time and you may play cards from the top of your library. if you cast a spell this way, pay life equal to its mana value rather than pay its mana cost',
    'Until end of turn, you may look at the top card of your library any time and you may play cards from the top of your library. If you cast a spell this way, pay life equal to its mana value rather than pay its mana cost',
  ],
  rejects: [
    'until end of turn, you may look at the top card of your library any time and you may play cards from the top of your library',
    'you may look at the top card of your library any time and you may play cards from the top of your library. if you cast a spell this way, pay life equal to its mana value rather than pay its mana cost',
    'until your next turn, you may look at the top card of your library any time and you may play cards from the top of your library. if you cast a spell this way, pay life equal to its mana value rather than pay its mana cost',
    'until end of turn, you may look at the top card of your library any time and you may cast spells from the top of your library. if you cast a spell this way, pay life equal to its mana value rather than pay its mana cost',
    'until end of turn, you may look at the top card of your library any time and you may play cards from the top of your library. if you cast a spell this way, pay life equal to its power rather than pay its mana cost',
    'until end of turn, you may look at the top card of your library any time and you may play cards from the top of your library. if you cast a spell this way, pay life equal to its mana value rather than pay its mana cost and draw a card',
    "until end of turn, you may look at the top card of target player's library any time and you may play cards from the top of their library. if you cast a spell this way, pay life equal to its mana value rather than pay its mana cost",
  ],
  parse: (ctx, pos) => {
    const r = pattern(
      /until end of turn, you may look at the top card of your library any time and you may play cards from the top of your library\. if you cast a spell this way, pay life equal to its mana value rather than pay its mana cost(?=\.|$)/iu,
    )(ctx, pos);
    if (!r.ok) return r;
    const span = { start: pos, end: r.pos };
    const duration: IrDuration = {
      kind: 'duration',
      scope: 'untilEndOfTurn',
      span: { start: pos, end: pos + 'until end of turn'.length },
      rule: LOOK_AND_PLAY_TOP_ID,
    };
    return {
      ok: true,
      value: [
        {
          ...makeClause(LOOK_AND_PLAY_TOP_ID, 'mayLookAndPlayLibraryTopForLife', {}, span),
          duration,
        },
      ],
      pos: r.pos,
    };
  },
});

export const FLASH_PERMISSION_EFFECT_RULES = [
  EFFECT_CAST_AS_THOUGH_FLASH,
  EFFECT_TIMED_CAST_AS_THOUGH_FLASH,
  EFFECT_ACTIVATE_LOYALTY_AT_INSTANT_SPEED,
  EFFECT_MAY_LOOK_AND_PLAY_TOP_PAY_LIFE,
];
