/**
 * Effect rules of Xander's Pact (issue 173): "Each opponent exiles the top card of their library. You may cast spells from among those cards this turn. If you cast a spell this way, pay life
 * equal to that spell's mana value rather than pay its mana cost." The engine's `exileTop` of `eachOpponent` and `mayPlay` with `castOnly` and `lifeForMana`; the lowerings are in
 * `lower/dragons.ts` (`exileTop`, `mayPlay`). The two last sentences are one instruction, kept together by the segmenter (`segment-peace-offering.ts`).
 */
import { fail, literal, pattern, satisfy, sequence } from '../../combinators';
import type { IrDuration, IrNoun } from '../../ir/types';
import { BOUNDARY } from '../noun/phrases';
import { defineRule, family, quietly, spanned } from '../registry';
import { flag } from './dragons';
import { type Clauses, makeClause } from './operands';

/** Only the end of the sentence may follow: nothing that adds an instruction the rule would not run. */
const MORE_AFTER = /^(?:,| and\b| then\b)/iu;

const EXILES_ID = 'effect.each-opponent-exiles-top-card';

/**
 * `effect.each-opponent-exiles-top-card`: "each opponent exiles the top card of their library" (Xander's Pact; CR 701.13, 401.1, 101.4): every opponent still in the game exiles the top card of
 * their own library, face up; those cards are what "those cards" names afterwards. The engine's `exileTop` of `eachOpponent`. Not read: "each player", a number of cards other than one,
 * your own library, "face down", "until", a trailing instruction in the same clause ("and ...").
 */
export const EFFECT_EACH_OPPONENT_EXILES_TOP_CARD = defineRule<Clauses>({
  id: EXILES_ID,
  family: 'effect',
  leading: ['each'],
  cites: ['CR 701.13 (Exile)', 'CR 401.1 (Library)', 'CR 101.4 (Handling Simultaneous Decisions)'],
  examples: [
    'each opponent exiles the top card of their library',
    'Each opponent exiles the top card of their library',
  ],
  rejects: [
    'each player exiles the top card of their library',
    'each opponent exiles the top two cards of their library',
    'each opponent exiles the top card of your library',
    'each opponent exiles the top card of their library face down',
    'each opponent exiles the top card of their library and draws a card',
    'each opponent exiles cards from the top of their library until they exile a nonland card',
    'each opponent who has three or more poison counters exiles the top card of their library',
    'target opponent exiles the top card of their library',
  ],
  parse: (ctx, pos) => {
    const who = satisfy(
      family<IrNoun>('noun', { only: ['noun.player'] }),
      (noun) => noun.det === 'eachOpponent',
    )(ctx, pos);
    if (!who.ok) return who;
    const tail = sequence(
      literal(' exiles the top card of their library'),
      pattern(new RegExp(BOUNDARY, 'u')),
    )(ctx, who.pos);
    if (!tail.ok) return tail;
    if (MORE_AFTER.test(ctx.text.slice(tail.pos)) || /^ face\b/iu.test(ctx.text.slice(tail.pos))) {
      return fail(ctx, pos);
    }
    const span = { start: pos, end: tail.pos };
    const one = { kind: 'number' as const, value: 1, span };
    return {
      ok: true,
      value: [makeClause(EXILES_ID, 'exileTop', { count: one, from: who.value }, span)],
      pos: tail.pos,
    };
  },
});

const CAST_ID = 'effect.may-cast-spells-among-pay-life';

/**
 * `effect.may-cast-spells-among-pay-life`: "You may cast spells from among those cards this turn. If you cast a spell this way, pay life equal to that spell's mana value rather than pay its mana
 * cost." (Xander's Pact; CR 118.9, 119.4, 601.2, 611.2a): until end of turn the controller may cast any of the cards the instruction before it exiled (no land is played), and a spell cast that
 * way is cast by paying life equal to its mana value and no mana cost. The two sentences are one instruction that the segmenter keeps together. The engine's `mayPlay` with `castOnly` and
 * `lifeForMana`. Not read: "play", "one of", another length, another cost, more than the spells, a trailing instruction.
 */
export const EFFECT_MAY_CAST_SPELLS_AMONG_PAY_LIFE = defineRule<Clauses>({
  id: CAST_ID,
  family: 'effect',
  leading: ['you'],
  cites: [
    'CR 118.9 (Alternative Costs)',
    'CR 119.4 (Life)',
    'CR 601.2 (Casting Spells)',
    'CR 611.2a (Continuous Effects)',
  ],
  examples: [
    "you may cast spells from among those cards this turn. if you cast a spell this way, pay life equal to that spell's mana value rather than pay its mana cost",
    'You may cast spells from among those cards this turn. If you cast a spell this way, pay life equal to that spell’s mana value rather than pay its mana cost',
  ],
  rejects: [
    'you may cast spells from among those cards this turn',
    'you may play spells from among those cards this turn. if you cast a spell this way, pay life equal to that spell’s mana value rather than pay its mana cost',
    'you may cast spells from among those cards until your next turn. if you cast a spell this way, pay life equal to that spell’s mana value rather than pay its mana cost',
    'you may cast spells from among those cards this turn. if you cast a spell this way, pay life equal to that spell’s power rather than pay its mana cost',
    'you may cast spells from among those cards this turn. if you cast a spell this way, pay life equal to that spell’s mana value',
    'you may cast one of those cards this turn. if you cast a spell this way, pay life equal to that spell’s mana value rather than pay its mana cost',
    'you may cast spells from among those cards this turn. if you cast a spell this way, pay life equal to that spell’s mana value rather than pay its mana cost and draw a card',
  ],
  parse: (ctx, pos) => {
    const r = spanned(
      pattern(
        new RegExp(
          `you may cast spells from among those cards this turn\\. if you cast a spell this way, pay life equal to that spell['’]s mana value rather than pay its mana cost${BOUNDARY}`,
          'iu',
        ),
      ),
    )(ctx, pos);
    if (!r.ok) return r;
    if (MORE_AFTER.test(ctx.text.slice(r.pos))) return fail(ctx, pos);
    const { span } = r.value;
    const duration: IrDuration = { kind: 'duration', scope: 'thisTurn', span, rule: CAST_ID };
    return {
      ok: true,
      value: [
        {
          ...makeClause(
            CAST_ID,
            'mayPlay',
            { castOnly: flag(CAST_ID, true, span), lifeForMana: flag(CAST_ID, true, span) },
            span,
          ),
          duration,
        },
      ],
      pos: r.pos,
    };
  },
});

/** Quiet: they start like rules that read other lines ("each ...", "you may ...") and must leave those where they were. */
export const XANDERS_PACT_EFFECT_RULES = [
  quietly(EFFECT_EACH_OPPONENT_EXILES_TOP_CARD),
  quietly(EFFECT_MAY_CAST_SPELLS_AMONG_PAY_LIFE),
];
