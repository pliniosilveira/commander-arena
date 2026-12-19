/**
 * Effect rule of the Quandrix Unlimited deck, group F: "You may cast spells this turn as though they had flash." (Alchemist's Refuge), and the same kind of timing permission
 * for loyalty abilities (Jace's Machinations).
 */
import { PLANESWALKER_TYPES } from '@commander-arena/engine';
import { fail, pattern } from '../../combinators';
import type { IrDuration } from '../../ir/types';
import { defineRule } from '../registry';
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

export const FLASH_PERMISSION_EFFECT_RULES = [
  EFFECT_CAST_AS_THOUGH_FLASH,
  EFFECT_ACTIVATE_LOYALTY_AT_INSTANT_SPEED,
];
